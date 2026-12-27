"use client";

import { useQueryStates } from "nuqs";

import { RadioGroup, type RadioOption } from "@/ui/radio-group";

import { useConfigurator } from "./providers";
import { buildParsers } from "./url-state";

export type Slot = "body" | "lens" | "back" | "finder" | "extra";

/**
 * One radio group writing one part of the URL. For `extra` the group owns the
 * SKUs among its own options; an empty value means none of them.
 */
export function Picker({
  slot,
  legend,
  name,
  options,
  selected,
}: {
  slot: Slot;
  legend: string;
  name: string;
  options: readonly RadioOption[];
  selected: string;
}) {
  const { startTransition } = useConfigurator();
  const [state, setState] = useQueryStates(buildParsers, {
    shallow: false,
    scroll: false,
    history: "replace",
    startTransition,
  });
  const values = options.map((option) => option.value).filter(Boolean);
  // The URL answers at once; the server's choice covers defaults and junk.
  const inUrl = slot === "extra" ? state.extra.find((id) => values.includes(id)) : state[slot];
  const value = inUrl && values.includes(inUrl) ? inUrl : selected;

  const choose = (next: string) => {
    if (slot !== "extra") return void setState({ [slot]: next || null });
    void setState(({ extra }) => {
      const rest = extra.filter((id) => !values.includes(id));
      const chosen = next ? [...rest, next] : rest;
      return { extra: chosen.length > 0 ? chosen : null };
    });
  };

  return <RadioGroup legend={legend} name={name} options={options} value={value} onValueChange={choose} />;
}
