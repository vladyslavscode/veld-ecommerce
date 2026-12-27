"use client";

import { QueryClient, queryOptions, useMutation, useQuery } from "@tanstack/react-query";

import { errorBody, type ErrorCode } from "@/contracts/api";
import { cartErrorDetails, cartResponse, type CartAction, type CartView } from "@/contracts/cart";
import { countUnits } from "@/domain/cart";

import { announceCart, previewCount, subscribeCart } from "./channel";

export const cartKey = ["cart"] as const;
const mutationKey = ["cart", "change"] as const;

let shared: QueryClient | undefined;

// One cache for the drawer and the cart page, outside any provider so pages
// without them ship none of this. The server never keeps one between requests.
export function cartClient(): QueryClient {
  if (typeof window === "undefined") return new QueryClient();
  if (!shared) {
    const client = (shared = new QueryClient());
    subscribeCart((signal, fromOtherTab) => {
      if (fromOtherTab || signal.stale) void client.invalidateQueries({ queryKey: cartKey, exact: true });
    });
  }
  return shared;
}

export class CartRequestError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly view?: CartView,
  ) {
    super(code);
  }
}

async function readResponse(response: Response): Promise<CartView> {
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return cartResponse.parse(body).data;
  const failed = errorBody.safeParse(body);
  if (!failed.success) throw new CartRequestError("INTERNAL");
  const details = cartErrorDetails.safeParse(failed.data.error.details);
  throw new CartRequestError(failed.data.error.code, details.success ? details.data.cart : undefined);
}

const cartQuery = queryOptions({
  queryKey: cartKey,
  queryFn: async ({ signal }): Promise<CartView> => {
    const view = await readResponse(await fetch("/api/cart", { signal }));
    // The header was rendered with the page: a change made elsewhere before
    // scripts were listening reaches it only through this read.
    previewCount(view.count);
    return view;
  },
  retry: 1,
});

/** `initial` is the cart the server rendered; what the cache already holds wins over it. */
export const useCart = (initial?: CartView) =>
  useQuery({ ...cartQuery, ...(initial && { initialData: initial }) }, cartClient());

export interface CartChange {
  readonly action: CartAction;
  /** The same for every attempt at this change. */
  readonly key: string;
}

export const newChange = (action: CartAction): CartChange => ({ action, key: crypto.randomUUID() });

async function send({ action, key }: CartChange): Promise<CartView> {
  const client = cartClient();
  const post = async (version: number) =>
    readResponse(
      await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": key },
        body: JSON.stringify({ version, action }),
      }),
    );
  const { version } = client.getQueryData<CartView>(cartKey) ?? (await client.fetchQuery(cartQuery));
  try {
    return await post(version);
  } catch (error) {
    // Adding one more is safe to repeat on the newer cart; other changes were
    // chosen looking at the old one, so the customer decides.
    const stale = error instanceof CartRequestError && error.code === "VERSION_CONFLICT";
    if (!stale || added(action) === 0 || !error.view) throw error;
    return post(error.view.version);
  }
}

/** Units a change adds to the cart. */
const added = (action: CartAction): number =>
  action.type === "add" ? action.qty : action.type === "addBuild" ? action.parts.length : 0;

/** The quantities a change will produce. Amounts wait for the server. */
function expected(view: CartView, action: CartAction): CartView {
  if (action.type !== "setQty" && action.type !== "remove") return view;
  const same = (line: CartView["lines"][number]) => line.sku === action.sku && line.buildId === action.buildId;
  const lines =
    action.type === "remove"
      ? view.lines.filter((line) => !same(line))
      : view.lines.map((line) => (same(line) ? { ...line, qty: action.qty } : line));
  return { ...view, lines, count: countUnits(lines) };
}

export function useCartChange() {
  const client = cartClient();
  return useMutation(
    {
      mutationKey,
      mutationFn: send,
      // One at a time, each on the version the previous one produced.
      scope: { id: "cart" },
      // Offline a change must fail, not wait and look as if it happened.
      networkMode: "always",
      retry: (failures, error) => failures < 1 && !(error instanceof CartRequestError),
      onMutate: async ({ action }: CartChange) => {
        await client.cancelQueries({ queryKey: cartKey, exact: true });
        const before = client.getQueryData<CartView>(cartKey);
        if (!before) return { before };
        const after = expected(before, action);
        client.setQueryData(cartKey, after);
        previewCount(after.count + added(action));
        return { before };
      },
      onSuccess: (view) => {
        const more = client.isMutating({ mutationKey }) > 1;
        // A later change is already on screen: take only the version from this one.
        client.setQueryData<CartView>(cartKey, (shown) => (more && shown ? { ...shown, version: view.version } : view));
        announceCart({ count: view.count });
      },
      onError: (error, _change, context) => {
        const view = error instanceof CartRequestError ? error.view : undefined;
        const restored = view ?? context?.before;
        if (restored) {
          client.setQueryData(cartKey, restored);
          previewCount(restored.count);
        }
        if (!view) void client.invalidateQueries({ queryKey: cartKey, exact: true });
      },
    },
    client,
  );
}

const MESSAGES: Partial<Record<ErrorCode, string>> = {
  OUT_OF_STOCK: "There are not that many left. The cart was not changed.",
  LIMIT_EXCEEDED: "This drop has a limit per customer. The cart was not changed.",
  VERSION_CONFLICT: "The cart changed in another tab. Check it and try again.",
  PROMO_INVALID: "That code does not exist.",
  NOT_FOUND: "This item is no longer available.",
  INCOMPATIBLE_BUILD: "These parts do not work together. The cart was not changed.",
  RATE_LIMITED: "Too many changes from your connection. Wait a minute and try again.",
};

export const errorMessage = (error: Error): string =>
  (error instanceof CartRequestError && MESSAGES[error.code]) ||
  "The cart was not changed. Check your connection and try again.";
