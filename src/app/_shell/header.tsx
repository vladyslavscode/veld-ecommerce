import Link from "next/link";
import { Suspense } from "react";

import { brand } from "@/config/brand";
import { buttonStyles } from "@/ui/button";
import { Skeleton } from "@/ui/skeleton";

import { CartSlot } from "./cart-slot";
import { CART_LINK, NAV_LINKS } from "./links";
import { NavLink } from "./nav-link";
import { RegionSlot } from "./region-slot";

const navStyles = buttonStyles(
  "quiet",
  "aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8",
);

function HeaderLink({ href, label }: { href: string; label: string }) {
  return (
    <Suspense
      fallback={
        <Link href={href} className={navStyles}>
          {label}
        </Link>
      }
    >
      <NavLink href={href} className={navStyles}>
        {label}
      </NavLink>
    </Suspense>
  );
}

export function Header() {
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex w-full max-w-page flex-wrap items-center gap-x-4 px-4 py-2 sm:px-6 lg:px-10">
        <Link href="/" className="type-display inline-flex min-h-11 items-center text-21">
          {brand.name}
        </Link>
        {/* A second row below 640 px, so nothing hides behind a menu button. */}
        <nav aria-label="Main" className="order-last -ml-4 flex w-full sm:order-none sm:ml-4 sm:w-auto">
          {NAV_LINKS.map((link) => (
            <HeaderLink key={link.href} {...link} />
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <Suspense fallback={<Skeleton className="h-11 w-28" />}>
            <RegionSlot />
          </Suspense>
          <Suspense
            fallback={
              <Link href={CART_LINK.href} className={navStyles}>
                {CART_LINK.label}
              </Link>
            }
          >
            <CartSlot className={navStyles} />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
