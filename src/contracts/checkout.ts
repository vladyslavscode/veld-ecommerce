// Shared by the checkout form and the API. `zod/mini` because the client runs it.
import * as z from "zod/mini";

import { TAX_TABLE, type EuCountry, type Region, type UsState } from "@/domain/tax";

import { cartView } from "./cart";

export const checkoutSource = z.enum(["cart", "buy_now"]);

export type CheckoutSource = z.infer<typeof checkoutSource>;

export const US_STATES = Object.keys(TAX_TABLE.us) as UsState[];
export const EU_COUNTRIES = Object.keys(TAX_TABLE.eu) as EuCountry[];

const required = (ask: string, max = 80) =>
  z.string().check(z.trim(), z.minLength(1, ask), z.maxLength(max, `Use at most ${max} characters.`));

export const email = z.string().check(z.trim(), z.email("Enter an email address like name@example.com."));

const common = {
  name: required("Enter the recipient's name."),
  line1: required("Enter the street address."),
  line2: z.optional(z.string().check(z.trim(), z.maxLength(80, "Use at most 80 characters."))),
  city: required("Enter the city."),
  postcode: required("Enter the postal code.", 12),
};

const ADDRESSES = {
  US: z.object({ ...common, country: z.literal("US"), state: z.enum(US_STATES, "Choose a state.") }),
  UK: z.object({ ...common, country: z.literal("GB") }),
  EU: z.object({ ...common, country: z.enum(EU_COUNTRIES, "Choose a country.") }),
} as const;

/** What an address must hold depends on where the store ships it. */
export const addressFor = (region: Region) => ADDRESSES[region];

export const startRequest = z.object({
  source: checkoutSource,
  /** The cart version the customer was looking at. */
  version: z.int().check(z.nonnegative()),
  email,
  /** Checked against `addressFor` the customer's region. */
  address: z.record(z.string(), z.string()),
  /** The total on screen, only compared with the server's own. Minor units. */
  expectedTotal: z.int().check(z.nonnegative()),
});

export type StartRequest = z.infer<typeof startRequest>;

export const summaryResponse = z.object({ data: cartView });

export const payment = z.discriminatedUnion("provider", [
  z.object({ provider: z.literal("demo") }),
  z.object({ provider: z.literal("stripe"), clientSecret: z.string(), publishableKey: z.string() }),
]);

export type Payment = z.infer<typeof payment>;

const started = z.discriminatedUnion("status", [
  /** Units are held until `expiresAt`; the payment is still to be made. */
  z.object({ status: z.literal("pending"), token: z.string(), expiresAt: z.coerce.date(), payment }),
  z.object({ status: z.literal("paid"), token: z.string() }),
]);

export type Started = z.infer<typeof started>;

export const startResponse = z.object({ data: started });

/** What a refusal sends along: the cart as it is now, and what stood in the way. */
export const checkoutErrorDetails = z.object({
  cart: z.optional(cartView),
  sku: z.optional(z.string()),
  token: z.optional(z.string()),
});

export const demoRequest = z.object({ token: z.string(), outcome: z.enum(["approve", "decline"]) });
