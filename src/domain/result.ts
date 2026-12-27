export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

/** Expected failures. `code` matches the API error codes. */
export type DomainError =
  | { readonly code: "VALIDATION"; readonly message: string }
  | { readonly code: "NOT_FOUND"; readonly message: string }
  | { readonly code: "VERSION_CONFLICT"; readonly message: string }
  | { readonly code: "OUT_OF_STOCK"; readonly message: string; readonly sku: string }
  | { readonly code: "LIMIT_EXCEEDED"; readonly message: string; readonly limit: number; readonly remaining: number };
