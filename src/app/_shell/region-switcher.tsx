"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

import { announceCart } from "@/features/cart/channel";
import { buttonStyles } from "@/ui/button";
import { CheckIcon, ChevronDownIcon } from "@/ui/icons";
import { Popover } from "@/ui/popover";

import { setRegion } from "./region-action";

export interface RegionOption {
  readonly value: string;
  readonly name: string;
  readonly currency: string;
  readonly note: string;
}

const ID = "region-menu";

function Option({ option, current }: { option: RegionOption; current: boolean }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      name="region"
      value={option.value}
      aria-current={current ? "true" : undefined}
      aria-disabled={pending || undefined}
      className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-control px-3 py-2 text-left text-15 font-medium hover:bg-sunken aria-disabled:cursor-default aria-disabled:opacity-50"
    >
      <span>
        <span className="block">
          {option.name} · {option.currency}
        </span>
        <span className="block text-13 font-normal text-ink-3">{option.note}</span>
      </span>
      <span className="w-5 shrink-0">{current && <CheckIcon />}</span>
    </button>
  );
}

export function RegionSwitcher({ current, options }: { current: string; options: readonly RegionOption[] }) {
  const [failed, setFailed] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const selected = options.find((option) => option.value === current);

  async function change(formData: FormData) {
    setFailed(false);
    try {
      await setRegion(formData);
    } catch {
      setFailed(true);
      return;
    }
    // The cart is priced for the region.
    announceCart({ stale: true });
    const next = options.find((option) => option.value === formData.get("region"));
    if (next) setAnnouncement(`Region set to ${next.name}, prices in ${next.currency}.`);
    document.getElementById(ID)?.hidePopover();
  }

  return (
    <>
      <Popover
        id={ID}
        label="Choose a region"
        triggerClassName={buttonStyles("quiet", "type-spec min-w-28")}
        trigger={
          <>
            <span className="sr-only">Region: </span>
            {selected?.value} · {selected?.currency}
            <ChevronDownIcon />
          </>
        }
      >
        <form action={change} className="flex flex-col gap-1">
          {options.map((option) => (
            <Option key={option.value} option={option} current={option.value === current} />
          ))}
        </form>
        {failed && (
          <p role="alert" className="mt-2 text-15 text-danger">
            The region was not changed. Check your connection and choose again.
          </p>
        )}
      </Popover>
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </>
  );
}
