import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { calendarApi } from "@/api/calendarApi";

export const useEvents = (from: string, to: string) =>
  useQuery({
    queryKey: ["calendar", "events", from, to],
    queryFn: () => calendarApi.events(from, to),
    placeholderData: keepPreviousData, // keep the old month visible while the next one loads
    staleTime: 60_000,
  });

export function useCalendarMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["calendar"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      void qc.invalidateQueries({ queryKey: ["timetable"] }); // holidays close timetable days
    },
  });
}
