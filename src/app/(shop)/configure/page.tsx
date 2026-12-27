import type { Metadata } from "next";
import Link from "next/link";

import { buttonStyles } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";

export const metadata: Metadata = { title: "Configure", robots: { index: false } };

export default function ConfigurePage() {
  return (
    <EmptyState
      as="h1"
      title="Configure"
      action={
        <Link href="/" className={buttonStyles("secondary")}>
          Go to the home page
        </Link>
      }
    >
      The configurator is not built yet.
    </EmptyState>
  );
}
