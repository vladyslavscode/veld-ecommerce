import { cx } from "@/lib/cx";

export type StatusTone = "ok" | "warn" | "danger" | "neutral";

const tones: Record<StatusTone, { text: string; mark: string }> = {
  ok: { text: "text-ok", mark: "rounded-full bg-ok" },
  warn: { text: "text-warn", mark: "rotate-45 bg-warn" },
  danger: { text: "text-danger", mark: "bg-danger" },
  neutral: { text: "text-ink-2", mark: "rounded-full border-2 border-ink-2" },
};

/** The label carries the meaning; colour and mark shape only repeat it. */
export function Status({ tone, label }: { tone: StatusTone; label: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 text-15 font-medium", tones[tone].text)}>
      <span aria-hidden="true" className={cx("size-2 shrink-0", tones[tone].mark)} />
      {label}
    </span>
  );
}
