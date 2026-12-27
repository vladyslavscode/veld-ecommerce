import Image from "next/image";

import type { CartView } from "@/contracts/cart";
import { formatPrice, money } from "@/domain/money";
import { shipments, totalRows } from "@/domain/summary";
import { Totals } from "@/ui/totals";

export function Summary({ cart }: { cart: CartView }) {
  return (
    <section aria-labelledby="summary-title">
      <h2 id="summary-title" className="type-display text-28">
        Your order
      </h2>
      {shipments(cart.lines).map((group) => (
        <div key={group.title ?? "all"}>
          {group.title && <p className="mt-4 text-15 font-medium">{group.title}</p>}
          <ul>
            {group.lines.map((line) => (
              <li key={`${line.sku}:${line.buildId ?? ""}`} className="flex gap-3 border-b border-line py-3">
                <div className="relative aspect-[4/3] w-16 shrink-0 self-start bg-sunken">
                  <Image src={line.image} alt="" fill sizes="64px" className="object-cover" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-15 font-medium">{line.name}</p>
                  <p className="text-13 text-ink-3">
                    {line.label} · Quantity {line.qty}
                  </p>
                </div>
                <p className="type-spec text-15">{formatPrice(money(line.net, cart.currency))}</p>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="mt-3">
        <Totals {...totalRows(cart)} />
      </div>
      {cart.promo.status === "applied" && <p className="mt-2 text-13 text-ok">{cart.promo.code} applied</p>}
      {cart.promo.status === "rejected" && (
        <p className="mt-2 text-13 text-warn">{cart.promo.code} is not applied to this order.</p>
      )}
    </section>
  );
}
