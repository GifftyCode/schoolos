import { useState } from "react";
import { Menu, ChevronDown, LogOut, User } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { ROLE_LABELS } from "../../utils/roles";

export function Topbar({ onMenuClick }) {
  const { user, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="flex h-16 items-center justify-between border-b border-navy-100 bg-white px-4 lg:px-6">
      <button
        onClick={onMenuClick}
        className="rounded-md p-2 text-navy-700 hover:bg-navy-50 lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="hidden lg:block" />

      <div className="relative">
        <button
          onClick={() => setMenuOpen((o) => !o)}
          className="flex items-center gap-2 rounded-md py-1.5 pl-1.5 pr-2.5 hover:bg-navy-50"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-navy-900 text-xs font-medium text-ivory-50">
            {user?.firstName?.[0]}
            {user?.lastName?.[0]}
          </div>
          <div className="hidden text-left sm:block">
            <p className="text-sm font-medium leading-tight text-navy-900">
              {user?.firstName} {user?.lastName}
            </p>
            <p className="text-xs leading-tight text-navy-500">{ROLE_LABELS[user?.role]}</p>
          </div>
          <ChevronDown className="h-4 w-4 text-navy-500" />
        </button>

        {menuOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
            <div className="absolute right-0 z-20 mt-2 w-48 rounded-md border border-navy-100 bg-white py-1 shadow-lg">
              <button className="flex w-full items-center gap-2 px-3.5 py-2 text-sm text-navy-700 hover:bg-navy-50">
                <User className="h-4 w-4" /> Profile settings
              </button>
              <button
                onClick={logout}
                className="flex w-full items-center gap-2 px-3.5 py-2 text-sm text-red-600 hover:bg-red-50"
              >
                <LogOut className="h-4 w-4" /> Log out
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  );
}
