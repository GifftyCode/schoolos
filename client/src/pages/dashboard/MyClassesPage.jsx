import ClassesPanel from "./ClassesPanel";

export default function MyClassesPage() {
  return (
    <div>
      <h1 className="font-display text-2xl text-navy-900">My Classes</h1>
      <p className="mt-1 text-sm text-navy-500">Classes you teach or serve as form tutor for.</p>
      <div className="mt-6">
        {/* Teachers can't create classes, but can view/click into their own to see roster/subjects */}
        <ClassesPanel canManage={false} mineOnly />
      </div>
    </div>
  );
}
