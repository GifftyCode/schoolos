export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="border-b border-navy-100">
      <nav className="-mb-px flex gap-6">
        {tabs.map((t) => (
          <button
            key={t.value}
            onClick={() => onChange(t.value)}
            className={`border-b-2 px-1 pb-3 text-sm font-medium transition-colors ${
              active === t.value
                ? "border-navy-900 text-navy-900"
                : "border-transparent text-navy-400 hover:text-navy-700"
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
