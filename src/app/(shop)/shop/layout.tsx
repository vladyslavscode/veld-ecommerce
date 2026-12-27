import type { ReactNode } from "react";

import { CatalogProviders } from "@/features/catalog/providers";

export default function ShopLayout({ children }: { children: ReactNode }) {
  return <CatalogProviders>{children}</CatalogProviders>;
}
