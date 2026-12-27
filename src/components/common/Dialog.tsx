import { useEffect, useRef, type ReactNode } from "react";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  className?: string;
  children: ReactNode;
}

/**
 * Native modal dialog. Children are flex column items: give the scrolling one
 * `min-h-0 overflow-y-auto`. Mark the element to focus first with `data-autofocus`.
 */
export function Dialog({ open, onClose, labelledBy, className = "", children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
    // close() hands focus back to whatever had it before showModal()
    return () => dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      data-lenis-prevent
      className={`dialog ${className}`}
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
      {open && children}
    </dialog>
  );
}
