"use client";

import Link from "next/link";
import { useRef } from "react";

import { REGION_LABELS } from "@/config/regions";
import type { CartAction, CartView } from "@/contracts/cart";
import { shipments, totalRows } from "@/domain/summary";
import { Button, buttonStyles } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import { ErrorState } from "@/ui/error-state";
import { Notice } from "@/ui/notice";
import { LoadingRegion, Skeleton } from "@/ui/skeleton";
import { Totals } from "@/ui/totals";

import { CartLine } from "./cart-line";
import { errorMessage, newChange, useCart, useCartChange } from "./client";
import { RESERVATION_NOTE } from "./notes";
import { PromoForm } from "./promo-form";

const TAX_NOTE = { USD: REGION_LABELS.US.note, GBP: REGION_LABELS.UK.note, EUR: REGION_LABELS.EU.note };

/** The cart, the same in the drawer and on its page. */
export function CartContents({ onNavigate, initial }: { onNavigate?: () => void; initial?: CartView | undefined }) {
  const { data: cart, isError, isFetching, refetch } = useCart(initial);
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
          {shipments(cart.lines).map((group, groupIndex) => (
            <section key={group.title ?? "all"} aria-label={group.title ?? "Items"}>
              {group.title && <p className="mt-4 text-15 font-medium">{group.title}</p>}
              <ul>
                {group.lines.map((line, index) => (
                  <CartLine
                    // In the drawer the pictures come after a click and are not a page's paint.
                    eager={onNavigate === undefined && groupIndex === 0 && index === 0}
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
            <Totals {...totalRows(cart)} />
          </div>
          <p className="mt-2 text-13 text-ink-3">{TAX_NOTE[cart.currency]}</p>
          {cart.lines.some((line) => line.shipWindow) && (
            <p className="mt-2 text-13 text-ink-2">
              Preorder items are charged in full together with the rest and ship separately.
            </p>
          )}
          {/* The cart page says this under its heading. */}
          {onNavigate && <p className="mt-2 text-13 text-ink-2">{RESERVATION_NOTE}</p>}
          <Link href="/checkout" onClick={() => onNavigate?.()} className={buttonStyles("primary", "mt-4 w-full")}>
            Checkout
          </Link>
        </>
      )}
    </div>
  );
}
