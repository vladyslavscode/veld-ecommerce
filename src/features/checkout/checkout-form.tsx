"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import type { ErrorCode } from "@/contracts/api";
import type { CartView } from "@/contracts/cart";
import {
  addressFor,
  email as emailShape,
  EU_COUNTRIES,
  US_STATES,
  type CheckoutSource,
  type Started,
} from "@/contracts/checkout";
import { formatPrice, money } from "@/domain/money";
import type { Region } from "@/domain/tax";
import { Button, buttonStyles } from "@/ui/button";
import { EmptyState } from "@/ui/empty-state";
import { Notice } from "@/ui/notice";
import { SelectField } from "@/ui/select-field";
import { TextField } from "@/ui/text-field";

import { CheckoutError, fetchSummary, sendDemoPayment, startPayment } from "./api";
import { restoreFields, saveFields } from "./fields";
import { Summary } from "./summary";

const StripePayment = dynamic(() => import("./stripe-payment").then((module) => module.StripePayment), {
  loading: () => <p role="status">Loading the payment form</p>,
});

type Step = "contact" | "delivery" | "payment";
type Errors = Partial<Record<string, string>>;
type Pending = Extract<Started, { status: "pending" }>;

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

const MESSAGES: Partial<Record<ErrorCode, string>> = {
  VERSION_CONFLICT: "The cart changed while you were here. Check the order and continue again.",
  OUT_OF_STOCK: "There are not enough units left.",
  LIMIT_EXCEEDED: "This drop has a limit per customer, counted across your orders.",
  INCOMPATIBLE_BUILD: "Some parts of a build in your cart do not work together.",
  NOT_FOUND: "An item in your cart is no longer sold.",
  VALIDATION: "Check the order and the form, then continue again.",
  RESERVATION_EXPIRED: "This payment attempt is no longer open. Continue to hold your items again.",
  RATE_LIMITED: "Too many attempts from your connection. Wait a few minutes and continue again.",
  PAYMENT_FAILED: "The payment could not be completed. You have not been charged twice.",
};

const message = (error: unknown): string =>
  (error instanceof CheckoutError && MESSAGES[error.code]) ||
  "Something went wrong and nothing was charged. Check your connection and try again.";

/** Field errors by name, from a failed contract check. */
function errorsOf(issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[], only?: string) {
  const errors: Errors = {};
  for (const issue of issues) errors[String(only ?? issue.path[0])] ??= issue.message;
  return errors;
}

function focusFirst(form: HTMLFormElement, errors: Errors) {
  const first = Array.from(form.elements).find((field) => errors[field.getAttribute("name") ?? ""]);
  if (first instanceof HTMLElement) first.focus();
}

const values = (form: HTMLFormElement) =>
  Object.fromEntries(Array.from(new FormData(form), ([name, value]) => [name, String(value)]));

function Section({
  title,
  open,
  done,
  summary,
  onEdit,
  children,
}: {
  title: string;
  open: boolean;
  done: boolean;
  summary?: ReactNode;
  onEdit: () => void;
  children: ReactNode;
}) {
  return (
    <section className="border-t border-line py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 tabIndex={-1} data-open={open || undefined} className="type-display text-28">
          {title}
        </h2>
        {done && !open && (
          <Button variant="quiet" aria-label={`Edit ${title.toLowerCase()}`} onClick={onEdit}>
            Edit
          </Button>
        )}
      </div>
      {done && !open && <p className="text-15 text-ink-2">{summary}</p>}
      {/* Hidden, not removed: what was typed stays. */}
      <div hidden={!open} className="mt-3">
        {children}
      </div>
    </section>
  );
}

export function CheckoutForm({ source, region, initial }: { source: CheckoutSource; region: Region; initial: CartView }) {
  const [view, setView] = useState(initial);
  const [step, setStep] = useState<Step>("contact");
  const [errors, setErrors] = useState<Errors>({});
  const [contact, setContact] = useState("");
  const [address, setAddress] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ text: string; token?: string | undefined }>();
  const [changed, setChanged] = useState<{ from: number; to: number }>();
  const [pending, setPending] = useState<Pending>();
  const root = useRef<HTMLDivElement>(null);
  /** One key per intent to pay, kept until the server has answered it. */
  const key = useRef<string>(null);
  const moved = useRef(false);
  const router = useRouter();

  const price = (amount: number) => formatPrice(money(amount, view.currency));

  useEffect(() => {
    if (root.current) restoreFields(root.current);
  }, []);

  useEffect(() => {
    if (!moved.current) return;
    root.current?.querySelector<HTMLElement>("h2[data-open]")?.focus();
  }, [step]);

  function go(next: Step) {
    moved.current = true;
    setErrors({});
    setFailed(undefined);
    setStep(next);
  }

  /** Editing an earlier step drops the payment: the order will be made again. */
  function edit(next: Step) {
    key.current = null;
    setPending(undefined);
    setChanged(undefined);
    go(next);
  }

  function submitContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const checked = emailShape.safeParse(values(form).email ?? "");
    if (!checked.success) {
      const found = errorsOf(checked.error.issues, "email");
      setErrors(found);
      return focusFirst(form, found);
    }
    setContact(checked.data);
    go("delivery");
  }

  async function submitDelivery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (busy) return;
    const checked = addressFor(region).safeParse({ ...values(form), ...(region === "UK" && { country: "GB" }) });
    if (!checked.success) {
      const found = errorsOf(checked.error.issues);
      setErrors(found);
      return focusFirst(form, found);
    }
    const entered = Object.fromEntries(
      Object.entries(checked.data).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
    );
    setBusy(true);
    setFailed(undefined);
    try {
      // Tax depends on where it goes, so the total is read again here.
      setView(await fetchSummary(source, { state: entered.state, country: entered.country }));
      setAddress(entered);
      go("payment");
    } catch (error) {
      setFailed({ text: message(error) });
    } finally {
      setBusy(false);
    }
  }

  async function start(shown: CartView) {
    if (busy) return;
    setBusy(true);
    setFailed(undefined);
    setChanged(undefined);
    key.current ??= crypto.randomUUID();
    try {
      const started = await startPayment(
        { source, version: shown.version, email: contact, address, expectedTotal: shown.total },
        key.current,
      );
      if (started.status === "paid") router.push(`/order/${started.token}`);
      else setPending(started);
    } catch (error) {
      // An answer, even a refusal, closes this attempt. Silence does not.
      if (error instanceof CheckoutError) key.current = null;
      const details = error instanceof CheckoutError ? error.details : {};
      if (details.cart) setView(details.cart);
      if (error instanceof CheckoutError && error.code === "PRICE_CHANGED" && details.cart) {
        setChanged({ from: shown.total, to: details.cart.total });
      } else {
        const item = details.cart?.lines.find((line) => line.sku === details.sku);
        setFailed({ text: item ? `${item.name}: ${message(error)}` : message(error), token: details.token });
      }
    } finally {
      setBusy(false);
    }
  }

  async function demo(outcome: "approve" | "decline") {
    if (busy || !pending) return;
    setBusy(true);
    setFailed(undefined);
    try {
      await sendDemoPayment(pending.token, outcome);
      router.push(`/order/${pending.token}`);
    } catch (error) {
      const declined = error instanceof CheckoutError && error.code === "PAYMENT_FAILED";
      // A closed attempt cannot be paid: offer to start a new one.
      if (error instanceof CheckoutError && error.code === "RESERVATION_EXPIRED") {
        key.current = null;
        setPending(undefined);
      }
      setFailed({
        text: declined
          ? `The payment was declined and nothing was charged. Your items are held until ${time.format(pending.expiresAt)}; try again.`
          : message(error),
      });
      setBusy(false);
    }
  }

  if (view.lines.length === 0) {
    return (
      <EmptyState
        title="Your cart is empty"
        action={
          <Link href="/shop" className={buttonStyles("secondary")}>
            Browse the shop
          </Link>
        }
      >
        There is nothing to check out.
      </EmptyState>
    );
  }

  const preorder = view.lines.some((line) => line.shipWindow);
  const text = (name: string, label: string, autoComplete: string) => (
    <TextField name={name} label={label} autoComplete={autoComplete} error={errors[name]} maxLength={80} />
  );

  return (
    <div ref={root} className="grid gap-12 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <Section
          title="Contact"
          open={step === "contact"}
          done={step !== "contact"}
          summary={contact}
          onEdit={() => edit("contact")}
        >
          <form noValidate onSubmit={submitContact} onInput={(event) => saveFields(event.currentTarget)}>
            <TextField
              name="email"
              type="email"
              label="Email"
              hint="Shown on your order. No email is sent: this is a concept store."
              autoComplete="email"
              error={errors.email}
              maxLength={120}
            />
            <Button type="submit" className="mt-4">
              Continue to delivery
            </Button>
          </form>
        </Section>

        <Section
          title="Delivery"
          open={step === "delivery"}
          done={step === "payment"}
          summary={[address.name, address.line1, address.city, address.postcode].filter(Boolean).join(", ")}
          onEdit={() => edit("delivery")}
        >
          <form
            noValidate
            onSubmit={(event) => void submitDelivery(event)}
            onInput={(event) => saveFields(event.currentTarget)}
            className="grid gap-3 sm:grid-cols-2"
          >
            <div className="sm:col-span-2">{text("name", "Full name", "name")}</div>
            <div className="sm:col-span-2">{text("line1", "Street address", "address-line1")}</div>
            <div className="sm:col-span-2">{text("line2", "Apartment, suite (optional)", "address-line2")}</div>
            {text("city", "City", "address-level2")}
            {text("postcode", region === "US" ? "ZIP code" : "Postal code", "postal-code")}
            {region === "US" && (
              <>
                <input type="hidden" name="country" value="US" />
                <SelectField name="state" label="State" autoComplete="address-level1" error={errors.state}>
                  <option value="">Choose a state</option>
                  {US_STATES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </SelectField>
              </>
            )}
            {region === "EU" && (
              <SelectField name="country" label="Country" autoComplete="country" error={errors.country}>
                <option value="">Choose a country</option>
                {EU_COUNTRIES.map((code) => (
                  <option key={code} value={code}>
                    {countryNames.of(code)}
                  </option>
                ))}
              </SelectField>
            )}
            <div className="sm:col-span-2">
              <Button type="submit" aria-disabled={busy || undefined}>
                Continue to payment
              </Button>
            </div>
          </form>
        </Section>

        <Section title="Payment" open={step === "payment"} done={false} onEdit={() => edit("payment")}>
          {preorder && (
            <p className="mb-3 text-15">
              Preorder items are charged now, in full, together with the rest. They ship separately, in the window shown
              in your order.
            </p>
          )}
          {!pending && changed && (
            <div role="alert" className="mb-3">
              <Notice tone="warn" title={`The total changed from ${price(changed.from)} to ${price(changed.to)}.`}>
                Nothing was charged. Check the order before you accept it.
              </Notice>
            </div>
          )}
          {!pending && (
            <>
              <p className="mb-3 text-15 text-ink-2">
                Continuing holds your items for 15 minutes. You are not charged yet.
              </p>
              <Button className="w-full" aria-disabled={busy || undefined} onClick={() => void start(view)}>
                {changed ? `Accept ${price(changed.to)} and continue` : "Continue to payment"}
              </Button>
            </>
          )}
          {pending && (
            <>
              <p role="status" className="mb-3 text-15">
                Your items are held until {time.format(pending.expiresAt)}.
              </p>
              {pending.payment.provider === "demo" ? (
                <>
                  <p className="mb-3 text-15 text-ink-2">Demo payment: no card is asked for and no money moves.</p>
                  <div className="flex flex-wrap gap-3">
                    <Button aria-disabled={busy || undefined} onClick={() => void demo("approve")}>
                      Pay {price(view.total)}
                    </Button>
                    <Button variant="secondary" aria-disabled={busy || undefined} onClick={() => void demo("decline")}>
                      Simulate a declined card
                    </Button>
                  </div>
                </>
              ) : (
                <StripePayment
                  clientSecret={pending.payment.clientSecret}
                  publishableKey={pending.payment.publishableKey}
                  token={pending.token}
                  total={price(view.total)}
                />
              )}
            </>
          )}
        </Section>

        <div role="alert">
          {failed && (
            <Notice
              tone="danger"
              title={failed.text}
              action={
                <Link
                  href={failed.token ? `/order/${failed.token}` : source === "cart" ? "/cart" : "/shop"}
                  className={buttonStyles("secondary")}
                >
                  {failed.token ? "See that order" : source === "cart" ? "Open the cart" : "Back to the shop"}
                </Link>
              }
            />
          )}
        </div>
      </div>

      <div className="lg:col-span-5">
        <Summary cart={view} />
      </div>
    </div>
  );
}
