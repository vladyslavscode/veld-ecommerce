import Link from "next/link";

import { buttonStyles } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";

export default function NotFound() {
  return (
    <EmptyState
      as="h1"
      title="Page not found"
      action={
        <Link href="/" className={buttonStyles()}>
          Go to the home page
        </Link>
      }
    >
      The address may be mistyped, or the page has moved.
    </EmptyState>
  );
}
