import { useAuth } from "../../context/AuthContext";
import { ROLE_LABELS } from "../../utils/roles";

export default function DashboardHome() {
  const { user } = useAuth();

  return (
    <div className="max-w-3xl">
      <h1 className="font-display text-2xl text-navy-900">
        Welcome, {user?.firstName}
      </h1>
      <p className="mt-1 text-sm text-navy-500">
        Signed in as {ROLE_LABELS[user?.role]} · {user?.email}
      </p>

      <div className="mt-8 rounded-lg border border-navy-100 bg-white p-6">
        <h2 className="font-display text-lg text-navy-900">Your account</h2>
        <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-wide text-navy-500">Full name</dt>
            <dd className="mt-0.5 text-sm text-charcoal">{user?.firstName} {user?.lastName}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-navy-500">Role</dt>
            <dd className="mt-0.5 text-sm text-charcoal">{ROLE_LABELS[user?.role]}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-navy-500">Email</dt>
            <dd className="mt-0.5 text-sm text-charcoal">{user?.email}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-navy-500">Phone</dt>
            <dd className="mt-0.5 text-sm text-charcoal">{user?.phone || "—"}</dd>
          </div>
        </dl>
      </div>

      <div className="mt-6 rounded-lg border border-dashed border-navy-200 bg-white/60 p-6">
        <h2 className="font-display text-base text-navy-900">What's next</h2>
        <p className="mt-1.5 text-sm text-navy-500">
          This dashboard will populate with real, live data (attendance, results,
          fees, announcements) as each module is built in upcoming phases — see{" "}
          <code className="rounded-sm bg-navy-50 px-1 py-0.5 text-xs">PROJECT_STATE.md</code>{" "}
          for the roadmap. Nothing here is a placeholder number; cards only ever
          show data once the underlying feature is real.
        </p>
      </div>
    </div>
  );
}
