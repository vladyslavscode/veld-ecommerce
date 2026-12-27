"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type MouseEvent } from "react";

import type { CartDrawer } from "./cart-drawer";
import { knownCount, onOpenCart, subscribeCart } from "./channel";

type DrawerProps = Parameters<typeof CartDrawer>[0];

/**
 * The header's link to the cart. A plain click opens the drawer, whose code is
 * loaded only then; without script, or if it fails to load, the link works.
 */
export function CartButton({ initialCount, className }: { initialCount: number; className: string }) {
  const count = useSyncExternalStore(subscribeCart, knownCount, () => null) ?? initialCount;
  const [Panel, setPanel] = useState<ComponentType<DrawerProps> | null>(null);
  const [open, setOpen] = useState(false);
  const returnTo = useRef<HTMLElement | null>(null);
  const pathname = usePathname();
  const router = useRouter();
  const onCartPage = pathname === "/cart";

  async function show() {
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    try {
      const { CartDrawer } = await import("./cart-drawer");
      setPanel(() => CartDrawer);
      setOpen(true);
    } catch {
      router.push("/cart");
    }
  }

  // The newest `show` without subscribing again on every render.
  const latest = useRef(show);
  useEffect(() => {
    latest.current = show;
  });
  useEffect(() => (onCartPage ? undefined : onOpenCart(() => void latest.current())), [onCartPage]);

  function click(event: MouseEvent<HTMLAnchorElement>) {
    if (onCartPage || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void show();
  }

  return (
    <>
      <Link href="/cart" onClick={click} aria-current={onCartPage ? "page" : undefined} className={className}>
        <span>
          Cart
          {count > 0 && (
            <>
              {" "}
              <span className="type-spec ml-1">{count}</span>
              <span className="sr-only">{count === 1 ? " item" : " items"}</span>
            </>
          )}
        </span>
      </Link>
      {Panel && <Panel open={open} onOpenChange={setOpen} returnFocusRef={returnTo} />}
    </>
  );
}
