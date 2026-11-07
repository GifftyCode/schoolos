import { useT } from "@/lib/i18n";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Cake, Home, School, Siren } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { Tabs } from "@/components/ui/Tabs";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatDay } from "@/lib/format";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { BehaviourTab } from "./BehaviourTab";
import { DocumentsTab } from "./DocumentsTab";
import { FamilyTab } from "./FamilyTab";
import { HealthTab } from "./HealthTab";
import { OverviewTab } from "./OverviewTab";
import { useProfile } from "./hooks";

interface Props {
  studentId?: string;
  /** A student viewing their own profile. */
  mine?: boolean;
  backTo?: { to: string; label: string };
}

/** The whole student on one page, showing each person only what their role allows. */
export function StudentProfileView({ studentId, mine = false, backTo }: Props) {
  const t = useT();
  const { data: profile, isLoading, isError, error } = useProfile(studentId, mine);
  const [tab, setTab] = useState("overview");

  if (isLoading) return <div className="space-y-5"><Skeleton className="h-36 rounded-card" /><Skeleton className="h-96 rounded-card" /></div>;
  if (isError || !profile) return <Alert type="error" title={t("We couldn't open this profile")}>{getErrorMessage(error)}</Alert>;

  const { student: s, access, alerts } = profile;
  const tabs = [
    { value: "overview", label: "Overview" },
    ...(access.health ? [{ value: "health", label: "Health & contacts" }] : []),
    ...(access.behaviour ? [{ value: "behaviour", label: "Behaviour" }] : []),
    ...(access.documents ? [{ value: "documents", label: "Documents" }] : []),
    ...(access.family ? [{ value: "family", label: "Family" }] : []),
  ];
  const activeTab = tabs.some((x) => x.value === tab) ? tab : "overview";

  return (
    <div className="space-y-6">
      {backTo && (
        <Link to={backTo.to} className="inline-flex items-center gap-1.5 text-sm text-fg-muted transition-colors hover:text-fg">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {backTo.label}
        </Link>
      )}

      <header className="rounded-card border border-line bg-surface p-5 shadow-soft sm:p-6">
        <div className="flex flex-wrap items-start gap-5">
          <Avatar name={s.name} src={s.avatarUrl ?? undefined} size="lg" className="h-20 w-20 text-2xl" />
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-3xl font-medium tracking-tight text-fg">{s.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge tone="neutral">{s.studentId}</Badge>
              {s.class && <Badge tone="accent">{s.class.name}</Badge>}
              <StatusBadge status={s.status} />
              {s.boardingStatus === "boarding" && <Badge tone="info">{t("Boarder")}</Badge>}
            </div>
            <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm text-fg-muted">
              <div className="flex items-center gap-2"><Cake className="h-4 w-4" aria-hidden="true" /><dt className="sr-only">{t("Age")}</dt><dd>{t("{age} years · born {date}", { age: s.age, date: formatDay(s.dateOfBirth) })}</dd></div>
              {s.class?.teacher && <div className="flex items-center gap-2"><School className="h-4 w-4" aria-hidden="true" /><dt className="sr-only">{t("Class teacher")}</dt><dd>{t("Class teacher")}: {s.class.teacher}</dd></div>}
              <div className="flex items-center gap-2"><Home className="h-4 w-4" aria-hidden="true" /><dt className="sr-only">{t("Year group")}</dt><dd>{s.yearGroup || t("No year group")}{s.nationality ? ` · ${s.nationality}` : ""}</dd></div>
            </dl>
          </div>
        </div>

        {alerts.length > 0 && (
          <div className="mt-5 rounded-control border border-danger/30 bg-danger-soft p-3.5" role="note" aria-label={t("Medical alerts")}>
            <p className="flex items-center gap-2 text-sm font-semibold text-danger"><Siren className="h-4 w-4" aria-hidden="true" /> {t("Medical alerts")}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {alerts.map((a, i) => (
                <li key={i} className="rounded-full bg-surface px-3 py-1 text-sm text-fg shadow-soft">
                  <span className="font-medium capitalize">{t(a.kind)}:</span> {a.text}
                </li>
              ))}
            </ul>
          </div>
        )}
      </header>

      <Tabs tabs={tabs} active={activeTab} onChange={setTab} />

      <div>
        {activeTab === "overview" && <OverviewTab profile={profile} />}
        {activeTab === "health" && profile.health && <HealthTab studentId={s._id} health={profile.health} canEdit={access.canEditHealth} />}
        {activeTab === "behaviour" && <BehaviourTab studentId={s._id} />}
        {activeTab === "documents" && <DocumentsTab studentId={s._id} />}
        {activeTab === "family" && <FamilyTab profile={profile} />}
      </div>
    </div>
  );
}
