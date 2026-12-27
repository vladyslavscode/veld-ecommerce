import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { brand } from "@/config/brand";
import { CATEGORIES, categoryBySlug, categoryPath } from "@/features/catalog/categories";

import { CatalogPage } from "../_catalog/catalog-page";

// The set of categories is closed: the params are read up front to reject the rest.
export const instant = false;

export function generateStaticParams() {
  return CATEGORIES.map(({ slug }) => ({ category: slug }));
}

export async function generateMetadata({ params }: PageProps<"/shop/[category]">): Promise<Metadata> {
  const entry = categoryBySlug((await params).category);
  if (!entry) return {};
  return {
    title: entry.label,
    description: `${entry.label} for the ${brand.name} camera system.`,
    alternates: { canonical: categoryPath(entry.category) },
  };
}

export default async function CategoryPage({ params, searchParams }: PageProps<"/shop/[category]">) {
  const entry = categoryBySlug((await params).category);
  if (!entry) notFound();
  return <CatalogPage title={entry.label} category={entry.category} searchParams={searchParams} />;
}
