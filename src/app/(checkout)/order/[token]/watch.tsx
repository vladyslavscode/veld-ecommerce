"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { announceCart } from "@/features/cart/channel";
import { clearFields } from "@/features/checkout/fields";

const EVERY_MS = 2000;
const TRIES = 15;

/** Stripe confirms by webhook, which can arrive after the customer does. */
export function AwaitPayment() {
  const router = useRouter();
  useEffect(() => {
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      router.refresh();
      if (tries >= TRIES) clearInterval(timer);
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}

/** The order emptied the cart: tells the header, other tabs and cached pages. */
export function CartSync({ count }: { count: number }) {
  const router = useRouter();
  useEffect(() => {
    clearFields();
    announceCart({ count, stale: true });
    router.refresh();
  }, [count, router]);
  return null;
}
