import { useT } from "@/lib/i18n";
import { useRef, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  /** A Tailwind max-width class, e.g. "max-w-2xl". */
  maxWidth?: string;
  footer?: ReactNode;
}

/**
 * Accessible dialog (Radix): focus is trapped and restored, Escape closes,
 * the page behind is inert, and it is announced with its title.
 * On phones it becomes a bottom sheet.
 */
export function Modal({ open, onClose, title, description, children, maxWidth = "max-w-lg", footer }: ModalProps) {
  const t = useT();
  // Radix only restores focus to a <Dialog.Trigger>. We open dialogs from
  // arbitrary buttons, so remember the opener ourselves and return focus to it.
  const openerRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[2px] animate-fade-in" />
        <Dialog.Content
          onOpenAutoFocus={(e) => {
            openerRef.current = document.activeElement as HTMLElement | null;
            // Land on the first field (not the close button) so forms are ready to type into.
            const first = bodyRef.current?.querySelector<HTMLElement>(
              "input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled])"
            );
            if (first) {
              e.preventDefault();
              first.focus();
            }
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            openerRef.current?.focus();
          }}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "fixed z-50 flex w-full flex-col bg-surface shadow-lift animate-rise",
            "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-sheet",
            "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-[8vh] sm:max-h-[84vh] sm:-translate-x-1/2 sm:rounded-card",
            "border border-line",
            maxWidth
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
            <div className="min-w-0">
              <Dialog.Title className="font-display text-lg font-medium text-fg">{t(title)}</Dialog.Title>
              {description && (
                <Dialog.Description className="mt-0.5 text-sm text-fg-muted">{t(description)}</Dialog.Description>
              )}
            </div>
            <Dialog.Close
              className="-mr-2 rounded-control p-2 text-fg-subtle transition-colors hover:bg-sunken hover:text-fg"
              aria-label="Close"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
          {footer && <div className="flex justify-end gap-3 border-t border-line px-6 py-4">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
