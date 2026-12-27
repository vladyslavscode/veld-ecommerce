export const REGION_COOKIE = "veld_region";

export const REGION_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const REGION_LABELS = {
  US: { name: "United States", note: "Sales tax is added at checkout." },
  UK: { name: "United Kingdom", note: "Prices include 20% VAT." },
  EU: { name: "European Union", note: "Prices include VAT." },
} as const;
