import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";

import { formatDay } from "@/domain/availability";
import { variantLabel } from "@/domain/catalog";
import { formatPrice } from "@/domain/money";
import type { Order, RefundReason } from "@/domain/order";
import { shipments, totalRows } from "@/domain/summary";
import { getDb } from "@/server/db/client";
import { countCartUnits } from "@/server/repositories/cart";
import { findOrderByToken } from "@/server/repositories/order";
import { isDemo } from "@/server/services/payments";
import { buttonStyles } from "@/ui/button";
import { Notice } from "@/ui/notice";
import { LoadingRegion, Skeleton } from "@/ui/skeleton";
import { Totals } from "@/ui/totals";

import { customer } from "../../../api/_lib/request";
import { AwaitPayment, CartSync } from "./watch";

// The address is a secret link, so it is not indexed and not passed on to other sites.
export const metadata: Metadata = { title: "Order", robots: { index: false }, referrer: "no-referrer" };

const TITLES: Record<Order["status"], string> = {
  pending: "Payment not confirmed",
  paid: "Order confirmed",
  failed: "Payment did not complete",
  refunded: "Payment refunded",
};

const REFUNDS: Record<RefundReason, string> = {
  sold_out: "The last units were taken before your payment arrived.",
  limit: "This order was over the per-customer limit of a drop.",
  duplicate: "These items had already been paid for.",
  amount: "The amount paid did not match the order.",
};

async function OrderDetails({ params }: { params: PageProps<"/order/[token]">["params"] }) {
  const { token } = await params;
  await connection();
  const db = await getDb();
  const order = await findOrderByToken(db, token);
  if (!order) notFound();

  const { snapshot, status } = order;
  const { address } = snapshot;
  const { id } = await customer();
  const units = status === "paid" && id ? await countCartUnits(db, id) : 0;
  const totals = totalRows({
    currency: snapshot.currency,
    subtotal: snapshot.subtotal.amount,
    buildDiscount: snapshot.buildDiscount.amount,
    promoDiscount: snapshot.promoDiscount.amount,
    shipping: snapshot.shipping.amount,
    tax: snapshot.tax.amount,
    taxIncluded: snapshot.taxIncluded,
    taxPending: false,
    total: snapshot.total.amount,
  });

  return (
    <>
      <h1 className="type-display text-40">{TITLES[status]}</h1>
      <p className="mt-2 text-ink-2">Order {order.id.slice(0, 8).toUpperCase()}. Keep this link: it is the only way back, and it stops working after 30 days.</p>

      <div className="mt-4" role="status">
        {status === "paid" && (
          <>
            <Notice tone="success" title="Payment received.">
              This is a concept store: no real product will be sent and no email goes out.
            </Notice>
            <CartSync count={units} />
          </>
        )}
        {status === "pending" && (
          <>
            <Notice tone="warn" title="We have not had confirmation of this payment.">
              {isDemo() ? "The demo payment was not completed." : "This page updates by itself for a short while."}
            </Notice>
            {!isDemo() && <AwaitPayment />}
          </>
        )}
        {status === "failed" && <Notice tone="danger" title="Nothing was charged." />}
        {status === "refunded" && (
          <Notice tone="warn" title="Your payment was sent back.">
            {order.refundReason && REFUNDS[order.refundReason]}
          </Notice>
        )}
      </div>

      {shipments(snapshot.lines).map((group) => (
        <section key={group.title ?? "all"} aria-label={group.title ?? "Items"} className="mt-6">
          {group.title && <h2 className="text-17 font-medium">{group.title}</h2>}
          <ul>
            {group.lines.map((line, index) => (
              <li key={`${line.sku}:${index}`} className="flex justify-between gap-4 border-b border-line py-3">
                <div>
                  <p className="text-17 font-medium">{line.name}</p>
                  <p className="text-13 text-ink-3">
                    {variantLabel(line.options)} · Quantity {line.qty}
                    {line.shipWindow && ` · Ships from ${formatDay(line.shipWindow.from)}`}
                  </p>
                </div>
                <p className="type-spec">{formatPrice(line.net)}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div className="mt-4">
        <Totals {...totals} />
      </div>
      {snapshot.taxIncluded && (
        <p className="mt-1 text-13 text-ink-3">Includes {formatPrice(snapshot.tax)} VAT.</p>
      )}

      <h2 className="mt-6 text-17 font-medium">Delivery to</h2>
      <address className="not-italic text-ink-2">
        {[address.name, address.line1, address.line2, address.city, address.state, address.postcode, address.country]
          .filter(Boolean)
          .join(", ")}
        <br />
        {order.email}
      </address>

      <Link
        href={status === "paid" ? "/shop" : "/checkout"}
        className={buttonStyles("secondary", "mt-8")}
      >
        {status === "paid" ? "Back to the shop" : "Return to checkout"}
      </Link>
    </>
  );
}

export default function OrderPage({ params }: PageProps<"/order/[token]">) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense
        fallback={
          <LoadingRegion label="Loading the order">
            <Skeleton className="h-48 w-full" />
          </LoadingRegion>
        }
      >
        <OrderDetails params={params} />
      </Suspense>
    </div>
  );
}
