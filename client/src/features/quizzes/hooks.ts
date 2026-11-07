import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { quizApi } from "@/api/quizApi";

export const useQuizzes = () => useQuery({ queryKey: ["quizzes", "list"], queryFn: quizApi.list, staleTime: 15_000 });
export const useMyQuizzes = () => useQuery({ queryKey: ["quizzes", "mine"], queryFn: quizApi.mine, staleTime: 10_000, refetchInterval: 60_000 });
export const useQuizResults = (id: string | null) => useQuery({ queryKey: ["quizzes", "results", id], queryFn: () => quizApi.results(id!), enabled: Boolean(id) });
export const useChildQuizzes = (studentId: string) => useQuery({ queryKey: ["quizzes", "child", studentId], queryFn: () => quizApi.child(studentId), enabled: Boolean(studentId) });

/** A mutation that refreshes every quiz list afterwards. */
export function useQuizAction<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => void qc.invalidateQueries({ queryKey: ["quizzes"] }) });
}
