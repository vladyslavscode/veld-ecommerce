"use client";

import { Dialog } from "radix-ui";
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { buttonStyles } from "./button";
import { CloseIcon } from "./icons";

/**
 * A side panel that traps focus and gives it back to its trigger. Without a
 * trigger the caller holds `open` and says where focus returns.
 */
export function Drawer({
  trigger,
  title,
  description,
  children,
  open: held,
  onOpenChange,
  returnFocusRef,
}: {
  trigger?: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const [own, setOwn] = useState(false);
  const open = held ?? own;
  const setOpen = onOpenChange ?? setOwn;
  // Next keeps hidden routes mounted; a drawer must not be open on the way back.
  const close = useRef(setOpen);
  useLayoutEffect(() => {
    close.current = setOpen;
  });
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Strict Mode runs this and then the effect again at once; only a drawer
      // that is still gone a moment later was really hidden.
      queueMicrotask(() => {
        if (!mounted.current) close.current(false);
      });
    };
  }, []);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay fixed inset-0 z-20 bg-ink/40" />
        <Dialog.Content
          className="drawer-panel fixed inset-y-0 right-0 z-20 flex w-full max-w-md flex-col bg-surface shadow-overlay"
          onCloseAutoFocus={(event) => {
            const target = returnFocusRef?.current;
            if (!target?.isConnected) return;
            event.preventDefault();
            target.focus();
          }}
        >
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
