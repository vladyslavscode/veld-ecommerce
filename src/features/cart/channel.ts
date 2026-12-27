// What the header, the open cart and other tabs tell each other. No libraries:
// this file is on every page.

export interface CartSignal {
  /** Units in the cart, when the sender knows. */
  readonly count?: number;
  /** The cart shown so far is out of date and has to be read again. */
  readonly stale?: boolean;
}

type Listener = (signal: CartSignal, fromOtherTab: boolean) => void;

const listeners = new Set<Listener>();
const openers = new Set<() => void>();
let count: number | null = null;
let channel: BroadcastChannel | undefined;

function deliver(signal: CartSignal, fromOtherTab: boolean) {
  if (signal.count !== undefined) count = signal.count;
  for (const listener of listeners) listener(signal, fromOtherTab);
}

function connect() {
  if (channel || typeof BroadcastChannel === "undefined") return;
  channel = new BroadcastChannel("veld-cart");
  channel.onmessage = (event: MessageEvent<CartSignal>) => deliver(event.data, true);
}

export function subscribeCart(listener: Listener): () => void {
  connect();
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** `null` until something here or in another tab has changed the cart. */
export const knownCount = (): number | null => count;

/** Shows a count in this tab only, before the server has confirmed it. */
export const previewCount = (value: number): void => deliver({ count: value }, false);

/** Tells this tab and the others that the cart changed. */
export function announceCart(signal: CartSignal): void {
  connect();
  deliver(signal, false);
  channel?.postMessage(signal);
}

export function onOpenCart(open: () => void): () => void {
  openers.add(open);
  return () => void openers.delete(open);
}

export const openCart = (): void => openers.forEach((open) => open());
