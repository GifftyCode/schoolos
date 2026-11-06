import { Outlet, Link } from "react-router-dom";
import { GraduationCap, ShieldCheck, LineChart, Users } from "lucide-react";
import { brand } from "@/lib/brand";
import { useT } from "@/lib/i18n";
import { LanguageSwitcher } from "@/lib/i18n/LanguageSwitcher";

const POINTS = [
  { icon: Users, text: "Admissions, academics and fees in one place" },
  { icon: LineChart, text: "Live attendance and results for every family" },
  { icon: ShieldCheck, text: "Private by design — role-based access throughout" },
];

export function AuthLayout() {
  const t = useT();
  return (
    <div className="grid min-h-dvh grid-cols-1 lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-navy-950 p-14 text-ivory-50 lg:flex">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-champagne-500/10 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-40 -left-24 h-[24rem] w-[24rem] rounded-full bg-navy-500/30 blur-3xl"
        />
        <Link to="/" className="relative flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-control bg-gradient-to-br from-champagne-400 to-champagne-600 text-navy-950">
            <GraduationCap className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="font-display text-xl tracking-wide">{brand.fullName}</span>
        </Link>

        <div className="relative max-w-lg">
          <p className="font-display text-4xl font-medium leading-tight tracking-tight">{brand.tagline}</p>
          <ul className="mt-10 space-y-4">
            {POINTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm text-navy-100">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5 text-champagne-400">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                {t(text)}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-navy-300">
          &copy; {new Date().getFullYear()} {brand.fullName}
        </p>
      </div>

      <main className="flex items-center justify-center bg-canvas px-6 py-12">
        <div className="w-full max-w-sm animate-rise">
          <div className="mb-6 flex justify-end"><LanguageSwitcher /></div>
          <Link to="/" className="mb-10 flex items-center gap-2.5 lg:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-control bg-primary text-primary-fg">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="font-display text-lg text-fg">{brand.fullName}</span>
          </Link>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
