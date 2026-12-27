"use client";

import Link from "next/link";
import { useRef } from "react";

import { REGION_LABELS } from "@/config/regions";
import type { CartAction, CartView, CartViewLine } from "@/contracts/cart";
import { formatDay } from "@/domain/availability";
import { formatPrice, money } from "@/domain/money";
import { Button, buttonStyles } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import { ErrorState } from "@/ui/error-state";
import { Notice } from "@/ui/notice";
import { LoadingRegion, Skeleton } from "@/ui/skeleton";

import { CartLine } from "./cart-line";
import { errorMessage, newChange, useCart, useCartChange } from "./client";
import { PromoForm } from "./promo-form";

const TAX_NOTE = { USD: REGION_LABELS.US.note, GBP: REGION_LABELS.UK.note, EUR: REGION_LABELS.EU.note };

function Summary({ cart }: { cart: CartView }) {
  const price = (amount: number) => formatPrice(money(amount, cart.currency));
  const rows = [
    ["Subtotal", price(cart.subtotal)],
    cart.buildDiscount > 0 && ["Complete build, 5% off", `−${price(cart.buildDiscount)}`],
    cart.promoDiscount > 0 && ["Promo code", `−${price(cart.promoDiscount)}`],
    ["Shipping", cart.shipping === 0 ? "Free" : price(cart.shipping)],
    !cart.taxIncluded && ["Sales tax", cart.taxPending ? "Calculated at checkout" : price(cart.tax)],
  ].filter((row) => row !== false);

  return (
    <dl className="type-spec">
      {rows.map(([term, value]) => (
        <div key={term} className="flex justify-between gap-4 py-1">
          <dt className="text-ink-3">{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
      <div className="mt-2 flex justify-between gap-4 border-t border-line pt-2 text-21">
        <dt>{cart.taxPending && !cart.taxIncluded ? "Total before tax" : "Total"}</dt>
        <dd>{price(cart.total)}</dd>
      </div>
    </dl>
  );
}

/** Two parcels when something is on preorder. */
function shipments(lines: readonly CartViewLine[]) {
  const later = lines.filter((line) => line.shipWindow !== null);
  if (later.length === 0) return [{ title: undefined, lines }];
  const now = lines.filter((line) => line.shipWindow === null);
  const from = new Date(Math.max(...later.map((line) => line.shipWindow?.from.getTime() ?? 0)));
  const to = new Date(Math.max(...later.map((line) => line.shipWindow?.to.getTime() ?? 0)));
  return [
    ...(now.length > 0 ? [{ title: "Ships now", lines: now }] : []),
    { title: `Preorder, ships ${formatDay(from)} to ${formatDay(to)}`, lines: later },
  ];
}

/** The cart, the same in the drawer and on its page. */
export function CartContents({ onNavigate }: { onNavigate?: () => void }) {
  const { data: cart, isError, isFetching, refetch } = useCart();
  const change = useCartChange();
  const top = useRef<HTMLDivElement>(null);

  if (!cart) {
    return isError ? (
      <ErrorState
        title="The cart did not load"
        message="Your items are saved. Check your connection and try again."
        onRetry={() => void refetch()}
      />
    ) : (
      <LoadingRegion label="Loading the cart">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="mt-4 h-24 w-full" />
      </LoadingRegion>
    );
  }

  function run(action: CartAction) {
    // The button that was pressed is about to disappear.
    if (action.type === "remove") top.current?.focus();
    change.mutate(newChange(action));
  }

  const failed = change.isError ? errorMessage(change.error) : undefined;
  const promoFailed = change.variables?.action.type === "promo";

  return (
    <div ref={top} tabIndex={-1} aria-busy={change.isPending || isFetching}>
      <p role="status" className="sr-only">
        {change.isSuccess ? `Cart updated. ${cart.count} in the cart.` : ""}
      </p>
      <div role="alert">{failed && !promoFailed && <Notice tone="danger" title={failed} />}</div>
      {isError && (
        <Notice
          tone="warn"
          title="The cart could not be refreshed. This may be out of date."
          action={
            <Button variant="secondary" onClick={() => void refetch()}>
              Try again
            </Button>
          }
        />
      )}

      {cart.lines.length === 0 ? (
        <EmptyState
          title="Your cart is empty"
          action={
            <Link href="/shop" onClick={() => onNavigate?.()} className={buttonStyles("secondary")}>
              Browse the shop
            </Link>
          }
        >
          Bodies, lenses, backs and finders are listed in the shop.
        </EmptyState>
      ) : (
        <>
          {!cart.stockChecked && <Notice tone="warn" title="Stock could not be checked. Checkout will check it again." />}
          {shipments(cart.lines).map((group) => (
            <section key={group.title ?? "all"} aria-label={group.title ?? "Items"}>
              {group.title && <p className="mt-4 text-15 font-medium">{group.title}</p>}
              <ul>
                {group.lines.map((line) => (
                  <CartLine
                    key={`${line.sku}:${line.buildId ?? ""}`}
                    line={line}
                    currency={cart.currency}
                    onChange={run}
                    onNavigate={onNavigate}
                  />
                ))}
              </ul>
            </section>
          ))}

          <div className="py-4">
            <PromoForm
              promo={cart.promo}
              error={promoFailed ? failed : undefined}
              onApply={(code) => run({ type: "promo", code })}
              onRemove={() => run({ type: "promo", code: null })}
            />
          </div>

          {/* Totals stand for the last saved cart while a change is on its way. */}
          <div className={change.isPending ? "opacity-50" : undefined}>
            <Summary cart={cart} />
          </div>
          <p className="mt-2 text-13 text-ink-3">{TAX_NOTE[cart.currency]}</p>
          {cart.lines.some((line) => line.shipWindow) && (
            <p className="mt-2 text-13 text-ink-2">
              Preorder items are charged in full together with the rest and ship separately.
            </p>
          )}
          <p className="mt-2 text-13 text-ink-2">
            Items in the cart are not reserved. Stock is held for 15 minutes once you start payment.
          </p>
          {/* Checkout arrives in a later build step. */}
          <Button aria-disabled="true" aria-describedby="checkout-note" className="mt-4 w-full">
            Checkout
          </Button>
          <p id="checkout-note" className="mt-1 text-13 text-ink-3">
            Checkout is not built yet.
          </p>
        </>
      )}
    </div>
  );
}
