import { Link, useLocation } from "react-router-dom";
import { ChevronDown, ChevronRight, LogOut, Menu, Moon, Search, Sun } from "lucide-react";
import { titleForPath } from "@/app/routes";
import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/theme/useTheme";
import { DARK_MODE_ENABLED } from "@/theme/config";
import { ROLE_LABELS } from "@/utils/roles";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { LanguageSwitcher } from "@/lib/i18n/LanguageSwitcher";
import { SyncStatus } from "@/features/offline/SyncStatus";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { Tooltip } from "@/components/ui/Tooltip";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu";

interface TopbarProps {
  onMenuClick: () => void;
  onSearchClick: () => void;
}

function Breadcrumbs() {
  const { pathname } = useLocation();
  const isHome = pathname.replace(/\/+$/, "") === "/dashboard";
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex items-center gap-1.5 text-sm">
        <li className={isHome ? undefined : "hidden sm:block"}>
          {isHome ? (
            <span aria-current="page" className="font-medium text-fg">Dashboard</span>
          ) : (
            <Link to="/dashboard" className="text-fg-muted transition-colors hover:text-fg">Dashboard</Link>
          )}
        </li>
        {!isHome && (
          <>
            <li aria-hidden="true" className="hidden sm:block"><ChevronRight className="h-3.5 w-3.5 text-fg-subtle" /></li>
            <li aria-current="page" className="truncate font-medium text-fg">{titleForPath(pathname)}</li>
          </>
        )}
      </ol>
    </nav>
  );
}

export function Topbar({ onMenuClick, onSearchClick }: TopbarProps) {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const name = user ? `${user.firstName} ${user.lastName}` : "";
  const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-canvas/85 px-4 backdrop-blur-md lg:px-8">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenuClick} aria-label="Open menu">
        <Menu className="h-5 w-5" aria-hidden="true" />
      </Button>

      <div className="min-w-0 flex-1"><Breadcrumbs /></div>

      <button
        type="button"
        onClick={onSearchClick}
        className="hidden h-10 w-64 items-center gap-2.5 rounded-control border border-line bg-surface px-3 text-sm text-fg-subtle shadow-soft transition-colors hover:border-line-strong md:flex"
        aria-keyshortcuts="Control+K Meta+K"
      >
        <Search className="h-4 w-4" aria-hidden="true" />
        <span className="flex-1 text-left">Jump to…<span className="sr-only"> (search pages and actions)</span></span>
        <kbd className="rounded-md border border-line px-1.5 py-0.5 text-[0.6875rem]">{isMac ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      <Button variant="ghost" size="icon" className="md:hidden" onClick={onSearchClick} aria-label="Jump to a page (search)">
        <Search className="h-5 w-5" aria-hidden="true" />
      </Button>

      {DARK_MODE_ENABLED && (
        <Tooltip content={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
          <Button variant="ghost" size="icon" onClick={toggle} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
            {theme === "dark" ? <Sun className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
          </Button>
        </Tooltip>
      )}

      <SyncStatus />
      <LanguageSwitcher />
      <NotificationBell />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex items-center gap-2.5 rounded-control py-1 pl-1 pr-2 transition-colors hover:bg-sunken"
          >
            <span aria-hidden="true"><Avatar name={name || "User"} size="sm" textless /></span>
            <span className="sr-only">Account menu</span>
            <span className="hidden text-left sm:block">
              <span className="block text-sm font-medium leading-tight text-fg">{name}</span>
              <span className="block text-xs leading-tight text-fg-subtle">{user && ROLE_LABELS[user.role]}</span>
            </span>
            <ChevronDown className="hidden h-4 w-4 text-fg-subtle sm:block" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <div className="px-3 py-2">
            <p className="truncate text-sm font-medium text-fg">{name}</p>
            <p className="truncate text-xs text-fg-subtle">{user?.email}</p>
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={() => void logout()}>
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  );
}
