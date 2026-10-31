import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { settingsApi } from "@/api/settingsApi";
import { classApi } from "@/api/classApi";
import { timetableApi } from "@/api/timetableApi";
import type { WeekScope } from "@/types/timetable";

export interface TermOption {
  id: string;
  label: string;
  yearId: string;
  start: string;
  end: string;
}

interface RawYear {
  _id: string;
  label: string;
  isCurrent: boolean;
  terms: { _id: string; name: string; startDate: string; endDate: string }[];
}

/** All terms (flattened) and the one to show by default: in session, else last of the current year. */
export function useTerms() {
  return useQuery({
    queryKey: ["settings", "terms"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await settingsApi.get();
      const years: RawYear[] = data.settings.academicYears ?? [];
      const terms: TermOption[] = years.flatMap((y) =>
        y.terms.map((t) => ({
          id: t._id, label: `${y.label} · ${t.name}`, yearId: y._id, start: t.startDate, end: t.endDate,
        }))
      );
      const now = Date.now();
      const inSession = terms.find((t) => now >= new Date(t.start).getTime() && now <= new Date(t.end).getTime() + 86_400_000);
      const currentYear = years.find((y) => y.isCurrent);
      const fallback = currentYear?.terms.at(-1)?._id;
      return { terms, defaultTermId: inSession?.id ?? fallback ?? terms[0]?.id ?? "" };
    },
  });
}

export interface ClassOption {
  _id: string;
  name: string;
  yearGroup: string;
  academicYearId: string;
  subjects: { subject: { _id: string; name: string }; teacher: { _id: string; user?: { firstName: string; lastName: string } } | null }[];
}

export function useClasses() {
  return useQuery({
    queryKey: ["classes", "all"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await classApi.list({ limit: 200 });
      return data.items as ClassOption[];
    },
  });
}

export const useSlots = () => useQuery({ queryKey: ["timetable", "slots"], queryFn: timetableApi.slots, staleTime: 5 * 60_000 });
export const useRooms = (includeArchived = false) =>
  useQuery({ queryKey: ["timetable", "rooms", includeArchived], queryFn: () => timetableApi.rooms(includeArchived), staleTime: 5 * 60_000 });

export const useWeek = (scope: WeekScope, weekOf: string | undefined, enabled = true) =>
  useQuery({
    queryKey: ["timetable", "week", scope, weekOf],
    queryFn: () => timetableApi.week(scope, weekOf),
    enabled,
  });

export const useEntries = (termId: string, classId: string) =>
  useQuery({
    queryKey: ["timetable", "entries", termId, classId],
    queryFn: () => timetableApi.entries({ termId, classId }),
    enabled: Boolean(termId && classId),
  });

export const useClashes = (termId: string) =>
  useQuery({ queryKey: ["timetable", "clashes", termId], queryFn: () => timetableApi.clashes(termId), enabled: Boolean(termId) });

export function useFree(params: { termId: string; dayOfWeek: number; slotId: string; date?: string } | null) {
  return useQuery({
    queryKey: ["timetable", "free", params],
    queryFn: () => timetableApi.free(params!),
    enabled: Boolean(params?.termId && params.slotId),
  });
}

/** Any timetable change invalidates every timetable query (grids, clashes, free lists). */
export function useTimetableMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["timetable"] }),
  });
}

/** Monday of the week containing `date`, as YYYY-MM-DD (local calendar date). */
export function mondayISO(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dow = d.getUTCDay() === 0 ? 7 : d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - (dow - 1));
  return d.toISOString().slice(0, 10);
}

export function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
