import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { authApi } from "../../api/authApi";
import { TextField } from "../../components/ui/TextField";
import { Button } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { useT } from "../../lib/i18n";

export default function ForgotPasswordPage() {
  const t = useT();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await authApi.forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <h1 className="font-display text-2xl text-fg">{t("Forgot your password?")}</h1>
      <p className="mt-1.5 text-sm text-fg-muted">
        {t("Enter your email and we'll send you a link to choose a new one.")}
      </p>

      {sent ? (
        <div className="mt-8 space-y-4">
          <Alert type="success">
            {t("If an account exists for {email}, a reset link is on its way. It expires in 30 minutes.", { email })}
          </Alert>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
          <Alert type="error">{error}</Alert>
          <TextField
            label={t("Email address")}
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" loading={loading} className="w-full">
            {t("Send reset link")}
          </Button>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-fg-muted">
        <Link to="/login" className="inline-flex items-center gap-1 font-medium text-fg hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> {t("Back to sign in")}
        </Link>
      </p>
    </>
  );
}
