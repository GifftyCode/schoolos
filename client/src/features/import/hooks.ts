import { useQueryClient } from "@tanstack/react-query";

const LISTS = ["students", "staff", "dashboard", "analytics", "notifications"];

/** After people were added, every list and summary that counts them is out of date. */
export function useRefreshPeople() {
  const qc = useQueryClient();
  return () => LISTS.forEach((k) => void qc.invalidateQueries({ queryKey: [k] }));
}
