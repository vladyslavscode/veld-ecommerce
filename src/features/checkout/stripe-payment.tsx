"use client";

// Loaded only once a Stripe payment exists, and it brings Stripe.js with it.
import { useEffect, useRef, useState, type FormEvent } from "react";

import { Button } from "@/ui/button";
import { Notice } from "@/ui/notice";

const SCRIPT = "https://js.stripe.com/v3";

interface Elements {
  create(type: "payment"): { mount(target: HTMLElement): void; destroy(): void };
}

interface StripeJs {
  elements(options: { clientSecret: string }): Elements;
  confirmPayment(options: {
    elements: Elements;
    confirmParams: { return_url: string };
  }): Promise<{ error?: { message?: string } }>;
}

declare global {
  interface Window {
    Stripe?: (publishableKey: string) => StripeJs;
  }
}

function loadStripe(): Promise<NonNullable<Window["Stripe"]>> {
  return new Promise((resolve, reject) => {
    if (window.Stripe) return resolve(window.Stripe);
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.onload = () => (window.Stripe ? resolve(window.Stripe) : reject(new Error("Stripe.js did not start")));
    script.onerror = () => {
      script.remove();
      reject(new Error("Stripe.js did not load"));
    };
    document.head.append(script);
  });
}

export function StripePayment({
  clientSecret,
  publishableKey,
  token,
  total,
}: {
  clientSecret: string;
  publishableKey: string;
  token: string;
  total: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const stripe = useRef<{ api: StripeJs; elements: Elements } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "paying" | "unavailable">("loading");
  const [problem, setProblem] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let element: ReturnType<Elements["create"]> | undefined;
    let gone = false;
    loadStripe().then(
      (create) => {
        if (gone || !box.current) return;
        const api = create(publishableKey);
        const elements = api.elements({ clientSecret });
        element = elements.create("payment");
        element.mount(box.current);
        stripe.current = { api, elements };
        setState("ready");
      },
      () => {
        if (!gone) setState("unavailable");
      },
    );
    return () => {
      gone = true;
      element?.destroy();
    };
  }, [clientSecret, publishableKey, attempt]);

  async function pay(event: FormEvent) {
    event.preventDefault();
    if (state !== "ready" || !stripe.current) return;
    setState("paying");
    setProblem(undefined);
    const { api, elements } = stripe.current;
    // Leaves for the order page on success; only a failure comes back.
    const { error } = await api.confirmPayment({
      elements,
      confirmParams: { return_url: new URL(`/order/${token}`, window.location.origin).href },
    });
    setProblem(error?.message ?? "The payment did not complete. You have not been charged.");
    setState("ready");
  }

  if (state === "unavailable") {
    return (
      <Notice
        tone="danger"
        title="The payment form did not load. You have not been charged."
        action={
          <Button
            variant="secondary"
            onClick={() => {
              setState("loading");
              setAttempt(attempt + 1);
            }}
          >
            Try again
          </Button>
        }
      />
    );
  }

  return (
    <form onSubmit={(event) => void pay(event)}>
      <p className="mb-3 text-15 text-ink-2">Stripe test mode. Pay with a Stripe test card; no money moves.</p>
      {state === "loading" && <p role="status">Loading the payment form</p>}
      <div ref={box} />
      <div role="alert">{problem && <p className="mt-2 text-15 text-danger">{problem}</p>}</div>
      <Button type="submit" className="mt-4 w-full" aria-disabled={state !== "ready" || undefined}>
        {state === "paying" ? "Paying" : `Pay ${total}`}
      </Button>
    </form>
  );
}
