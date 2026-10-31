import { useState } from "react";
import { MailWarning } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { authApi } from "@/api/authApi";
import { getErrorMessage } from "@/utils/getErrorMessage";

type State = { status: "idle" | "sending" | "sent" | "error"; message: string };

/** Shown to signed-in users whose email isn't verified yet. */
export function VerifyEmailBanner() {
  const { user } = useAuth();
  const [state, setState] = useState<State>({ status: "idle", message: "" });

  if (!user || user.isEmailVerified) return null;

  const resend = async () => {
    setState({ status: "sending", message: "" });
    try {
      await authApi.resendVerification();
      setState({ status: "sent", message: "Verification email sent. Check your inbox." });
    } catch (err) {
      setState({ status: "error", message: getErrorMessage(err) });
    }
  };

  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-accent/30 bg-accent-soft px-4 py-2.5 text-sm text-fg lg:px-8">
      <MailWarning className="h-4 w-4 shrink-0 text-accent-strong" aria-hidden="true" />
      <span>Please verify your email address ({user.email}).</span>
      {state.message ? (
        <span className={state.status === "error" ? "text-danger" : "text-fg-muted"}>{state.message}</span>
      ) : (
        <button
          type="button"
          onClick={resend}
          disabled={state.status === "sending"}
          className="font-medium text-accent-strong underline underline-offset-2 hover:text-fg disabled:opacity-60"
        >
          {state.status === "sending" ? "Sending…" : "Resend email"}
        </button>
      )}
    </div>
  );
}
