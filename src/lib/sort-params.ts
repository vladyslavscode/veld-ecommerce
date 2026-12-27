/** Writes query parameters in one fixed order, whatever order they were chosen in. */
export function sortParams(order: readonly string[]): (params: URLSearchParams) => URLSearchParams {
  const rank = (key: string) => order.indexOf(key) + 1 || order.length + 1;
  return (params) => new URLSearchParams([...params].sort(([a], [b]) => rank(a) - rank(b)));
}
