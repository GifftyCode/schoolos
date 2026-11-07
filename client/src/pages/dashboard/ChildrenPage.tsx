import { useT } from "@/lib/i18n";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { studentProfileApi } from "@/features/students/api";
import { getErrorMessage } from "@/utils/getErrorMessage";
import { Baby } from "lucide-react";

/** A parent's children, each linking to their full profile. */
export default function ChildrenPage() {
  const t = useT();
  const { data, isLoading, isError, error } = useQuery({ queryKey: ["student", "mine", "children"], queryFn: studentProfileApi.myChildren });
  return (
    <>
      <PageHeader title="My children" description="Health details, behaviour, documents and more for each child." />
      {isError && <Alert type="error">{getErrorMessage(error)}</Alert>}
      {isLoading && <div className="grid gap-4 sm:grid-cols-2"><Skeleton className="h-28 rounded-card" /><Skeleton className="h-28 rounded-card" /></div>}
      {data && data.length === 0 && (
        <Card><EmptyState icon={Baby} title="No children linked yet" description="Once a child is enrolled, they appear here."
          action={<Button asChild><Link to="/dashboard/admissions">{t("Start an application")}</Link></Button>} /></Card>
      )}
      <ul className="grid gap-4 sm:grid-cols-2">
        {data?.map((c) => {
          const name = `${c.user.firstName} ${c.user.lastName}`;
          return (
            <li key={c._id}>
              <Link to={`/dashboard/students/${c._id}`} className="flex items-center gap-4 rounded-card border border-line bg-surface p-5 shadow-soft transition-shadow hover:shadow-lift">
                <Avatar name={name} size="lg" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-lg font-medium text-fg">{name}</span>
                  <span className="block text-sm text-fg-muted">{c.studentId}{c.yearGroup ? ` · ${c.yearGroup}` : ""}</span>
                  <span className="mt-1.5 inline-block"><StatusBadge status={c.status} /></span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-fg-subtle" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
