"use client";

import type { ComponentProps } from "react";

import { AddToCart } from "@/features/cart/add-to-cart";
import { BuyNow } from "@/features/checkout/buy-now";
import { Purchase } from "@/features/product/purchase";

/** Joins the product's live stock to the cart and checkout; no feature knows another. */
export function Buy(props: Omit<ComponentProps<typeof Purchase>, "action">) {
  return (
    <Purchase
      {...props}
      action={(value) => (
        <>
          <AddToCart key={props.selected} sku={props.selected} availability={value} />
          <BuyNow sku={props.selected} availability={value} />
        </>
      )}
    />
  );
}
