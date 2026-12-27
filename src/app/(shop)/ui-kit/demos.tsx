"use client";

import { catchError, type ErrorInfo } from "next/error";
import { useRef, useState, type FormEvent } from "react";

import { Button } from "@/ui/button";
import { Drawer } from "@/ui/drawer";
import { ErrorState } from "@/ui/error-state";
import { Notice } from "@/ui/notice";
import { TextField } from "@/ui/text-field";

export function DrawerDemo() {
  return (
    <Drawer
      title="Panel title"
      description="Focus stays inside this panel until it is closed."
      trigger={<Button variant="secondary">Open drawer</Button>}
    >
      <TextField className="mt-4" label="Promo code" />
    </Drawer>
  );
}

export function FormDemo() {
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = form.current?.elements.namedItem("email");
    if (!(input instanceof HTMLInputElement)) return;
    const valid = input.value !== "" && input.validity.valid;
    setError(valid ? undefined : "Enter an email address, such as name@example.com.");
    setSaved(valid);
    if (!valid) input.focus();
  }

  return (
    <form ref={form} onSubmit={submit} noValidate className="flex max-w-sm flex-col items-start gap-3">
      <TextField className="w-full" label="Email" name="email" type="email" autoComplete="email" error={error} />
      <Button type="submit">Save</Button>
      <div role="status" className="w-full">
        {saved && <Notice tone="success" title="Saved" />}
      </div>
    </form>
  );
}

function Fragile() {
  const [broken, setBroken] = useState(false);
  if (broken) throw new Error("Simulated failure from the UI kit");
  return (
    <Button variant="secondary" onClick={() => setBroken(true)}>
      Simulate a failure
    </Button>
  );
}

function Fallback(_props: object, { reset }: ErrorInfo) {
  return (
    <ErrorState
      as="h3"
      title="Stock did not load"
      message="The rest of the page still works."
      onRetry={reset}
    />
  );
}

const Boundary = catchError(Fallback);

export function ErrorDemo() {
  return (
    <Boundary>
      <Fragile />
    </Boundary>
  );
}
