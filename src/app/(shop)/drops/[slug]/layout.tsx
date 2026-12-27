import type { ReactNode } from "react";

import { QueryProvider } from "@/features/product/query-provider";

export default function DropLayout({ children }: { children: ReactNode }) {
  return <QueryProvider>{children}</QueryProvider>;
}
