"use client";

import { Dialog } from "radix-ui";
import { useLayoutEffect, useState, type ReactNode } from "react";

import { buttonStyles } from "./button";
import { CloseIcon } from "./icons";

/** A side panel that traps focus and gives it back to its trigger. */
export function Drawer({
  trigger,
  title,
  description,
  children,
}: {
  trigger: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // Next keeps hidden routes mounted; a drawer must not be open on the way back.
  useLayoutEffect(() => () => setOpen(false), []);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 bg-ink/40" />
        <Dialog.Content className="drawer-panel fixed inset-y-0 right-0 flex w-full max-w-md flex-col bg-surface shadow-overlay">
          <div className="flex items-center justify-between gap-4 border-b border-line px-4 py-3">
            <Dialog.Title className="type-display text-21">{title}</Dialog.Title>
            <Dialog.Close className={buttonStyles("quiet")} aria-label="Close">
              <CloseIcon />
            </Dialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            <Dialog.Description className="text-ink-2">{description}</Dialog.Description>
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
