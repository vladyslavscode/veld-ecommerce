"use client";

import type { RefObject } from "react";

import { Drawer } from "@/ui/drawer";

import { CartContents } from "./cart-view";

export function CartDrawer({
  open,
  onOpenChange,
  returnFocusRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusRef: RefObject<HTMLElement | null>;
}) {
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      returnFocusRef={returnFocusRef}
      title="Cart"
      description="Prices and stock are checked each time the cart opens."
    >
      <CartContents onNavigate={() => onOpenChange(false)} />
    </Drawer>
  );
}
