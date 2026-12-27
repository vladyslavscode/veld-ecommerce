"use client";

import { useEffect, useRef, useState } from "react";

function format(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const days = Math.floor(total / 86_400);
  const hours = Math.floor(total / 3600) % 24;
  const minutes = Math.floor(total / 60) % 60;
  return `${days > 0 ? `${days} d ` : ""}${hours} h ${minutes} min ${total % 60} s`;
}

/**
 * Decoration only: the server decides when a drop opens or closes. `msLeft` is
 * what the server saw, so a wrong clock on this device changes nothing. When it
 * runs out, `onElapsed` asks the server again.
 */
export function Countdown({ label, msLeft, onElapsed }: { label: string; msLeft: number; onElapsed: () => void }) {
  const [left, setLeft] = useState(msLeft);
  const elapsed = useRef(onElapsed);
  // Kept across hide and show, so a restored page does not start over.
  const deadline = useRef<{ from: number; at: number } | null>(null);

  useEffect(() => {
    elapsed.current = onElapsed;
  }, [onElapsed]);

  useEffect(() => {
    if (deadline.current?.from !== msLeft) deadline.current = { from: msLeft, at: performance.now() + msLeft };
    const { at } = deadline.current;
    const tick = () => {
      const next = Math.max(0, at - performance.now());
      setLeft(next);
      if (next === 0) {
        clearInterval(timer);
        elapsed.current();
      }
    };
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [msLeft]);

  return (
    <p role="timer" className="type-spec text-21">
      {label} {format(left)}
    </p>
  );
}
