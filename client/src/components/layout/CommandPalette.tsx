import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import { LogOut, Search } from "lucide-react";
import { getNavForRole } from "@/app/routes";
import { useAuth } from "@/context/AuthContext";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const itemClass =
  "flex cursor-pointer items-center gap-3 rounded-control px-3 py-2.5 text-sm text-fg " +
  "data-[selected=true]:bg-sunken data-[selected=true]:text-fg";

/** ⌘K / Ctrl+K: jump to any page the signed-in role can open. */
export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const sections = useMemo(() => getNavForRole(user?.role), [user?.role]);

  const go = (to: string) => {
    onOpenChange(false);
    navigate(to);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay backdrop-blur-[2px] animate-fade-in" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-[14vh] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-card border border-line bg-surface shadow-lift animate-rise"
        >
          <Dialog.Title className="sr-only">Search and jump to a page</Dialog.Title>
          <Command label="Jump to a page" loop>
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden="true" />
              <Command.Input
                autoFocus
                placeholder="Jump to a page…"
                className="h-14 w-full bg-transparent text-sm text-fg outline-hidden placeholder:text-fg-subtle"
              />
              <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 text-[0.6875rem] text-fg-subtle sm:block">Esc</kbd>
            </div>
            <Command.List className="max-h-80 overflow-y-auto p-2">
              <Command.Empty className="px-3 py-8 text-center text-sm text-fg-muted">No matching pages.</Command.Empty>
              {sections.map((section) => (
                <Command.Group
                  key={section.id}
                  heading={section.label}
                  className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-fg-subtle"
                >
                  {section.items.map(({ label, to, Icon }) => (
                    <Command.Item key={to} value={`${section.label} ${label}`} onSelect={() => go(to)} className={itemClass}>
                      <Icon className="h-4 w-4 text-fg-subtle" aria-hidden="true" />
                      {label}
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
              <Command.Group
                heading="Account"
                className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-fg-subtle"
              >
                <Command.Item
                  value="Account sign out log out"
                  onSelect={() => {
                    onOpenChange(false);
                    void logout();
                  }}
                  className={itemClass}
                >
                  <LogOut className="h-4 w-4 text-fg-subtle" aria-hidden="true" />
                  Sign out
                </Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
