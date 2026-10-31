import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { Brand, SidebarUser } from "./Sidebar";
import { SidebarNav } from "./SidebarNav";

interface MobileNavProps {
  open: boolean;
  onClose: () => void;
}

export function MobileNav({ open, onClose }: MobileNavProps) {
  const { user } = useAuth();
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[2px] animate-fade-in lg:hidden" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 left-0 z-50 flex w-[85%] max-w-xs flex-col bg-navy-950 text-ivory-50 shadow-lift animate-fade-in lg:hidden"
        >
          <Dialog.Title className="sr-only">Navigation menu</Dialog.Title>
          <div className="flex items-center justify-between pr-3">
            <Brand />
            <Dialog.Close
              aria-label="Close menu"
              className="rounded-control p-2 text-navy-300 hover:bg-white/5 hover:text-ivory-50"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <SidebarNav role={user?.role} onNavigate={onClose} />
          <SidebarUser />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
