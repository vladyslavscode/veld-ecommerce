"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { Countdown } from "@/features/drops/countdown";

/** At zero, both the scene and the live stock are read again. */
export function DropClock({ label, msLeft }: { label: string; msLeft: number }) {
  const router = useRouter();
  const queries = useQueryClient();
  return (
    <Countdown
      label={label}
      msLeft={msLeft}
      onElapsed={() => {
        void queries.invalidateQueries({ queryKey: ["availability"] });
        router.refresh();
      }}
    />
  );
}
