import type { Category } from "@/domain/catalog";

export const CATEGORIES: readonly { readonly category: Category; readonly slug: string; readonly label: string }[] = [
  { category: "body", slug: "bodies", label: "Bodies" },
  { category: "lens", slug: "lenses", label: "Lenses" },
  { category: "back", slug: "backs", label: "Film backs" },
  { category: "viewfinder", slug: "viewfinders", label: "Viewfinders" },
  { category: "accessory", slug: "accessories", label: "Accessories" },
];

export const categoryBySlug = (slug: string) => CATEGORIES.find((entry) => entry.slug === slug);

export const categoryPath = (category?: Category): string => {
  const entry = CATEGORIES.find((item) => item.category === category);
  return entry ? `/shop/${entry.slug}` : "/shop";
};
