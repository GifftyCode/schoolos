import { Outlet, Link } from "react-router-dom";
import { GraduationCap } from "lucide-react";

export function AuthLayout() {
  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-2">
      {/* Left: brand panel */}
      <div className="hidden flex-col justify-between bg-navy-950 p-12 text-ivory-50 lg:flex">
        <Link to="/" className="flex items-center gap-2">
          <GraduationCap className="h-7 w-7 text-champagne-400" />
          <span className="font-display text-lg tracking-wide">Ivory Hall International</span>
        </Link>
        <div className="max-w-md">
          <p className="font-display text-3xl leading-snug">
            &ldquo;Where excellence meets possibility.&rdquo;
          </p>
          <p className="mt-4 text-sm text-navy-100">
            One platform for admissions, academics, finance and every family
            connected to our school community.
          </p>
        </div>
        <p className="text-xs text-navy-300">&copy; {new Date().getFullYear()} Ivory Hall International School</p>
      </div>

      {/* Right: form panel */}
      <div className="flex items-center justify-center bg-ivory-50 px-6 py-12">
        <div className="w-full max-w-sm">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
