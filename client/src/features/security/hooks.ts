import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { twoFactorApi } from "@/api/authApi";
import { authApi } from "@/api/authApi";
import { useAuth } from "@/context/AuthContext";

export const useTwoFactorStatus = () => useQuery({ queryKey: ["security", "2fa"], queryFn: () => twoFactorApi.status() });

/** After any change, refresh the status and the signed-in user (their `twoFactor` flags drive the app's gate). */
export function useSecurityMutation<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>) {
  const qc = useQueryClient();
  const { setUser } = useAuth();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      void qc.invalidateQueries({ queryKey: ["security"] });
      try { setUser((await authApi.me()).data.user); } catch { /* the next page load will catch up */ }
    },
  });
}
