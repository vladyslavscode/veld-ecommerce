import type { Metadata } from "next";

import { brand } from "@/config/brand";

import { CatalogPage } from "./_catalog/catalog-page";

export const metadata: Metadata = {
  title: "Shop",
  description: `${brand.tagline}: bodies, lenses, film backs, viewfinders and accessories.`,
  // Filtered and searched views are the same page to a search engine.
  alternates: { canonical: "/shop" },
};

export default function ShopPage({ searchParams }: PageProps<"/shop">) {
  return <CatalogPage title="Shop" searchParams={searchParams} />;
}
