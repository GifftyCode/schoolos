import { useRef, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  side?: "right" | "left";
  width?: string;
}

/** Side panel for detail views and filters; same a11y guarantees as Modal. */
export function Drawer({ open, onClose, title, description, children, side = "right", width = "max-w-md" }: DrawerProps) {
  // Radix only restores focus to a <Dialog.Trigger>. We open dialogs from
  // arbitrary buttons, so remember the opener ourselves and return focus to it.
  const openerRef = useRef<HTMLElement | null>(null);

  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[2px] animate-fade-in" />
        <Dialog.Content
          onOpenAutoFocus={() => {
            openerRef.current = document.activeElement as HTMLElement | null;
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            openerRef.current?.focus();
          }}
          {...(description ? {} : { "aria-describedby": undefined })}
          className={cn(
            "fixed inset-y-0 z-50 flex w-full flex-col border-line bg-surface shadow-lift animate-fade-in",
            side === "right" ? "right-0 border-l" : "left-0 border-r",
            width
          )}
        >
          <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
            <div className="min-w-0">
              <Dialog.Title className="font-display text-lg font-medium text-fg">{title}</Dialog.Title>
              {description && (
                <Dialog.Description className="mt-0.5 text-sm text-fg-muted">{description}</Dialog.Description>
              )}
            </div>
            <Dialog.Close
              className="-mr-2 rounded-control p-2 text-fg-subtle transition-colors hover:bg-sunken hover:text-fg"
              aria-label="Close"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
