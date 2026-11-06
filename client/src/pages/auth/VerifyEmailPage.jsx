import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { authApi } from "../../api/authApi";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { useT } from "../../lib/i18n";
import { useAuth } from "../../context/AuthContext";

export default function VerifyEmailPage() {
  const t = useT();
  const [params] = useSearchParams();
  const token = params.get("token");
  const { user, setUser } = useAuth();
  const [state, setState] = useState(token ? "loading" : "error");
  const [message, setMessage] = useState(token ? "" : "This verification link is missing its token.");
  // The token is single-use; React dev StrictMode runs effects twice.
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    authApi
      .verifyEmail(token)
      .then(() => {
        setState("success");
        if (user) setUser({ ...user, isEmailVerified: true });
      })
      .catch((err) => {
        setState("error");
        setMessage(getErrorMessage(err));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <>
      <h1 className="font-display text-2xl text-fg">{t("Email verification")}</h1>
      <div className="mt-8" aria-live="polite">
        {state === "loading" && (
          <p className="flex items-center gap-2 text-sm text-fg-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {t("Verifying your email…")}
          </p>
        )}
        {state === "success" && <Alert type="success">{t("Your email has been verified. Thank you!")}</Alert>}
        {state === "error" && <Alert type="error">{t(message)}</Alert>}
      </div>
      <p className="mt-6 text-center text-sm">
        <Link to={user ? "/dashboard" : "/login"} className="font-medium text-fg hover:underline">
          {t(user ? "Go to dashboard" : "Go to sign in")}
        </Link>
      </p>
    </>
  );
}
