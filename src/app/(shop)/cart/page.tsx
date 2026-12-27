import type { Metadata } from "next";
import Link from "next/link";

import { buttonStyles } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";

export const metadata: Metadata = { title: "Cart", robots: { index: false } };

export default function CartPage() {
  return (
    <EmptyState
      as="h1"
      title="Cart"
      action={
        <Link href="/" className={buttonStyles("secondary")}>
          Go to the home page
        </Link>
      }
    >
      Your cart is empty. Adding products is not built yet.
    </EmptyState>
  );
}
