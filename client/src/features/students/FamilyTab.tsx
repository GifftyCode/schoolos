import { useT } from "@/lib/i18n";
import { Link } from "react-router-dom";
import { Mail, Phone, Star } from "lucide-react";
import { Avatar } from "@/components/ui/Avatar";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import type { StudentProfile } from "./api";

export function FamilyTab({ profile }: { profile: StudentProfile }) {
  const t = useT();
  const { guardians, siblings, access } = profile;
  return (
    <div className="space-y-6">
      <section aria-labelledby="guardians-h">
        <h2 id="guardians-h" className="mb-3 font-display text-lg font-medium text-fg">{t("Parents & guardians")}</h2>
        {guardians.length === 0 ? (
          <p className="text-sm text-fg-muted">{t("No guardians on file.")}</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {guardians.map((g) => (
              <Card key={g._id}>
                <CardContent className="flex items-start gap-4">
                  <Avatar name={g.name} size="lg" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-fg">{g.name} {g.isPrimary && <Badge tone="accent"><Star className="h-3 w-3" aria-hidden="true" /> {t("Primary")}</Badge>}</p>
                    <p className="text-sm text-fg-muted">{g.relationship}</p>
                    <ul className="mt-2 space-y-1 text-sm">
                      {g.phone && <li><a href={`tel:${g.phone}`} className="inline-flex items-center gap-2 text-fg hover:text-accent-strong"><Phone className="h-4 w-4 text-fg-subtle" aria-hidden="true" /> {g.phone}</a></li>}
                      <li className="min-w-0"><a href={`mailto:${g.email}`} className="inline-flex max-w-full items-center gap-2 truncate text-fg hover:text-accent-strong"><Mail className="h-4 w-4 shrink-0 text-fg-subtle" aria-hidden="true" /> <span className="truncate">{g.email}</span></a></li>
                    </ul>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {siblings.length > 0 && (
        <section aria-labelledby="siblings-h">
          <h2 id="siblings-h" className="mb-3 font-display text-lg font-medium text-fg">{t("Brothers & sisters at the school")}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {siblings.map((s) => (
              <li key={s._id}>
                <Link to={`/dashboard/students/${s._id}`} className="flex items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-soft transition-shadow hover:shadow-lift">
                  <Avatar name={s.name} />
                  <span className="min-w-0"><span className="block truncate font-medium text-fg">{s.name}</span><span className="block truncate text-xs text-fg-muted">{s.className ?? t("No class")} · {s.studentId}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!access.family && null}
    </div>
  );
}
