import ClassesPanel from "./ClassesPanel";

export default function MyClassesPage() {
  return (
    <div>
      <h1 className="font-display text-3xl font-medium tracking-tight text-fg">My Classes</h1>
      <p className="mt-1 text-sm text-fg-muted">Classes you teach or serve as form tutor for.</p>
      <div className="mt-6">
        {/* Teachers can't create classes, but can view/click into their own to see roster/subjects */}
        <ClassesPanel canManage={false} mineOnly />
      </div>
    </div>
  );
}
