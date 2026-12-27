"use client";

import type { ComponentProps } from "react";

import { AddToCart } from "@/features/cart/add-to-cart";
import { Purchase } from "@/features/product/purchase";

/** Joins the product's live stock to the cart; neither feature knows the other. */
export function Buy(props: Omit<ComponentProps<typeof Purchase>, "action">) {
  return <Purchase {...props} action={(value) => <AddToCart key={props.selected} sku={props.selected} availability={value} />} />;
}
