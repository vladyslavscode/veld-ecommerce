// The form's values between steps and reloads, for this tab's session only.
// Payment details never pass through here: they are typed into Stripe's own frame.
const KEY = "veld-checkout";

export function saveFields(form: HTMLFormElement): void {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
    const values = Object.fromEntries(new FormData(form));
    sessionStorage.setItem(KEY, JSON.stringify({ ...(stored as object), ...values }));
  } catch {
    // Storage can be switched off; the form still works.
  }
}

export function restoreFields(root: HTMLElement): void {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
    if (typeof stored !== "object" || stored === null) return;
    for (const [name, value] of Object.entries(stored)) {
      const field = root.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${CSS.escape(name)}"]`);
      if (field && typeof value === "string" && !field.value) field.value = value;
    }
  } catch {
    // A broken entry is ignored.
  }
}

/** After payment the address has no reason to stay in the tab. */
export function clearFields(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Storage can be switched off.
  }
}
