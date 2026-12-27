import "server-only";

import { sku } from "@/domain/catalog";
import type { OrderId } from "@/domain/order";

import type { Db } from "../db/client";
import { errorText, log } from "../observability/log";
import { getStock, releaseOrder } from "../repositories/inventory";
import {
  deleteCartsBefore,
  deleteKeysBefore,
  deleteOrders,
  ordersBefore,
  pendingOrdersBefore,
  skusHeld,
  undoSale,
} from "../repositories/maintenance";
import { setOrderStatus } from "../repositories/order";
import { deleteHitsBefore } from "../repositories/rate-limit";
import { handlePaymentEvent, type PaymentProvider } from "./payments";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** How long things are kept. The order page says when its link stops working. */
export const RETENTION = {
  /** A webhook this late is taken as lost and the provider is asked instead. */
  reconcileAfterMs: 30 * MINUTE,
  unpaidMs: DAY,
  /** A demo sale takes no money, so its units come back. */
  demoSaleMs: DAY,
  ordersMs: 30 * DAY,
  cartsMs: 30 * DAY,
} as const;

export interface MaintenanceReport {
  reconciled: number;
  unpaidDeleted: number;
  ordersDeleted: number;
  demoSalesReturned: number;
  cartsDeleted: number;
}

/** Safe to run at any time and as often as wanted. */
export async function runMaintenance(db: Db, provider: PaymentProvider, now: Date): Promise<MaintenanceReport> {
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const report: MaintenanceReport = {
    reconciled: 0,
    unpaidDeleted: 0,
    ordersDeleted: 0,
    demoSalesReturned: 0,
    cartsDeleted: 0,
  };

  // Reading stock frees the reservations that have run out.
  await getStock(db, (await skusHeld(db)).map(sku), now);

  for (const { id, paymentId } of await pendingOrdersBefore(db, ago(RETENTION.reconcileAfterMs))) {
    if (!paymentId || !provider.lookup) continue;
    try {
      const event = await provider.lookup(paymentId);
      if (event && (await handlePaymentEvent(db, provider, event, now)) === "handled") report.reconciled += 1;
    } catch (error) {
      log("error", "maintenance.reconcile_failed", { orderId: id, error: errorText(error) });
    }
  }

  // An order is only deleted once the provider has confirmed that no money can
  // still arrive for it. That includes orders a checkout closed, whose payment it
  // may have failed to cancel: a late success has to find its order to be
  // fulfilled or refunded.
  const dead: OrderId[] = [];
  const stale = [
    ...(await pendingOrdersBefore(db, ago(RETENTION.unpaidMs))),
    ...(await ordersBefore(db, "failed", ago(RETENTION.unpaidMs))),
  ];
  for (const { id, paymentId } of stale) {
    try {
      if (paymentId && !(await provider.cancel(paymentId))) {
        // Too late to cancel: the money is taken or on its way.
        const event = await provider.lookup?.(paymentId);
        if (event && (await handlePaymentEvent(db, provider, event, now)) === "handled") report.reconciled += 1;
        continue;
      }
    } catch (error) {
      log("error", "maintenance.cancel_failed", { orderId: id, error: errorText(error) });
      continue;
    }
    await releaseOrder(db, id);
    await setOrderStatus(db, id, "pending", "failed");
    dead.push(id);
  }
  await deleteOrders(db, dead);
  report.unpaidDeleted = dead.length;

  for (const { id, paymentId } of await ordersBefore(db, "paid", ago(RETENTION.demoSaleMs))) {
    if (!paymentId?.startsWith("demo_")) continue;
    await undoSale(db, id);
    report.demoSalesReturned += 1;
  }

  const old = [
    ...(await ordersBefore(db, "paid", ago(RETENTION.ordersMs))),
    ...(await ordersBefore(db, "refunded", ago(RETENTION.ordersMs))),
  ].map((order) => order.id);
  await deleteOrders(db, old);
  report.ordersDeleted = old.length;

  report.cartsDeleted = await deleteCartsBefore(db, ago(RETENTION.cartsMs));
  await deleteKeysBefore(db, ago(DAY), ago(RETENTION.ordersMs));
  await deleteHitsBefore(db, ago(DAY));

  log("info", "maintenance.done", { ...report });
  return report;
}
