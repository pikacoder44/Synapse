import { memo, useEffect, useRef, useState, type ReactNode } from "react";
import { DUR } from "@/motion/tokens";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  className?: string;
  /** Leaves in the same frame, for a dialog in front of something timed. */
  instantExit?: boolean;
  children: ReactNode;
}

/** The content as it was while open: a closing dialog must not change what it shows. */
const Content = memo(
  ({ children }: { open: boolean; children: ReactNode }) => children,
  (_, next) => !next.open,
);

/**
 * Native modal dialog; styles.css fades it and its backdrop in and out. Children are flex column items: give the
 * scrolling one `min-h-0 overflow-y-auto`. Mark the element to focus first with `data-autofocus`.
 */
export function Dialog({ open, onClose, labelledBy, className = "", instantExit = false, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
    // close() hands focus back to whatever had it before showModal()
    return () => dialog.close();
  }, [open]);

  // The page is live again as soon as the dialog closes; only its picture stays until it has faded
  useEffect(() => {
    if (open || !mounted) return;
    const timer = window.setTimeout(() => setMounted(false), DUR.fast);
    return () => clearTimeout(timer);
  }, [open, mounted]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      data-lenis-prevent
      className={`dialog ${instantExit ? "dialog-instant" : ""} ${className}`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // The browser can force a close without a cancelable `cancel` event
      onClose={(e) => {
        if (open && !e.currentTarget.open) onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        pressedBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pressedBackdrop.current && e.target === e.currentTarget) onClose();
      }}
    >
      {(open || (mounted && !instantExit)) && <Content open={open}>{children}</Content>}
    </dialog>
  );
}
