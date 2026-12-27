import Image from "next/image";
import Link from "next/link";

import type { CartAction, CartViewLine } from "@/contracts/cart";
import { formatPrice, money, type Currency } from "@/domain/money";
import { Button } from "@/ui/button";

export function CartLine({
  line,
  currency,
  onChange,
  onNavigate,
  eager = false,
}: {
  line: CartViewLine;
  currency: Currency;
  onChange: (action: CartAction) => void;
  onNavigate: (() => void) | undefined;
  /** The first picture on the cart page is on screen at once. */
  eager?: boolean;
}) {
  const price = (amount: number) => formatPrice(money(amount, currency));
  const target = { sku: line.sku, ...(line.buildId !== undefined && { buildId: line.buildId }) };
  const what = `${line.name}, ${line.label}`;
  const short = line.max !== null && line.qty > line.max;
  const full = line.max !== null && line.qty >= line.max;

  return (
    <li className="flex gap-3 border-b border-line py-4">
      <div className="relative aspect-[4/3] w-24 shrink-0 self-start bg-sunken">
        <Image
          src={line.image}
          alt=""
          fill
          sizes="96px"
          className="object-cover"
          {...(eager && { loading: "eager" as const })}
        />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="text-17 font-medium">
            <Link href={`/product/${line.slug}?sku=${line.sku}`} onClick={() => onNavigate?.()} className="hover:underline">
              {line.name}
            </Link>
          </p>
          <p className="type-spec text-17">
            {line.net !== line.subtotal && <s className="mr-2 text-13 text-ink-3">{price(line.subtotal)}</s>}
            {price(line.net)}
          </p>
        </div>
        <p className="text-13 text-ink-3">
          {line.label} · {price(line.unitPrice)} each{line.buildId !== undefined && " · In a build"}
        </p>
        {line.was !== null && (
          <p className="mt-1 text-13 text-warn">
            The price changed from {price(line.was)} to {price(line.unitPrice)} since you added it.
          </p>
        )}
        {short && (
          <p className="mt-1 text-13 text-warn">
            {line.max === 0 ? "Not available right now. Remove it to check out." : `Only ${line.max} can be bought now.`}
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            aria-label={`Decrease quantity of ${what}`}
            aria-disabled={line.qty <= 1 || undefined}
            onClick={() => line.qty > 1 && onChange({ type: "setQty", ...target, qty: line.qty - 1 })}
          >
            −
          </Button>
          <span className="type-spec min-w-6 text-center">
            <span className="sr-only">Quantity: </span>
            {line.qty}
          </span>
          <Button
            variant="secondary"
            aria-label={`Increase quantity of ${what}`}
            aria-disabled={full || undefined}
            onClick={() => !full && onChange({ type: "setQty", ...target, qty: line.qty + 1 })}
          >
            +
          </Button>
          <Button
            variant="quiet"
            className="ml-auto"
            aria-label={`Remove ${what}`}
            onClick={() => onChange({ type: "remove", ...target })}
          >
            Remove
          </Button>
        </div>
      </div>
    </li>
  );
}
