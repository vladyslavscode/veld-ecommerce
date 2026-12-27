import Link from "next/link";

import type { Category } from "@/domain/catalog";
import { buttonStyles } from "@/ui/button";

import { CATEGORIES } from "./categories";
import { catalogHref, type CatalogState } from "./url-state";

const style = buttonStyles(
  "quiet",
  "aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8",
);

/** Search, sort and the filters that still apply travel to the next category. */
export function CategoryNav({ current, state }: { current?: Category | undefined; state: CatalogState }) {
  const links = [{ category: undefined, label: "All" }, ...CATEGORIES];

  return (
    <nav aria-label="Categories" className="-ml-4 flex flex-wrap">
      {links.map(({ category, label }) => (
        <Link
          key={label}
          href={catalogHref(state, category)}
          aria-current={category === current ? "page" : undefined}
          className={style}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
