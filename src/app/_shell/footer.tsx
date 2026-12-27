import Link from "next/link";

import { brand } from "@/config/brand";

import { CART_LINK, NAV_LINKS } from "./links";

const linkStyles = "inline-flex min-h-11 min-w-11 items-center text-15 text-link underline underline-offset-4";

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex w-full max-w-page flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-10">
        <div>
          <p className="text-15 font-medium">{brand.tagline}</p>
          <p className="text-13 text-ink-3">{brand.disclaimer}</p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-4">
          {[...NAV_LINKS, { href: "/compare", label: "Compare" }, CART_LINK].map((link) => (
            <Link key={link.href} href={link.href} className={linkStyles}>
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
