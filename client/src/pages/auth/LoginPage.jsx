import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { TextField } from "../../components/ui/TextField";
import { Button } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { useT } from "../../lib/i18n";

export default function LoginPage() {
  const { login, completeTwoFactor } = useAuth();
  const t = useT();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: "", password: "" });
  // Set once the password is right and the account uses two-factor: we now ask for the code.
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState("");
  const [useBackup, setUseBackup] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const from = location.state?.from?.pathname || "/dashboard";

  const onChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await login(form.email, form.password);
      if (result && "challengeToken" in result) { setChallenge(result.challengeToken); return; }
      navigate(from, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const onVerify = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await completeTwoFactor(challenge, code);
      navigate(from, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
      // An expired sign-in (5 minutes) can't be retried with another code: start over.
      if (err?.response?.status === 401 && /expired/i.test(getErrorMessage(err))) { setChallenge(null); setCode(""); }
    } finally {
      setLoading(false);
    }
  };

  if (challenge) {
    return (
      <>
        <h1 className="font-display text-2xl text-fg">{t("Check your phone")}</h1>
        <p className="mt-1.5 text-sm text-fg-muted">
          {t(useBackup ? "Enter one of your backup codes. Each one works only once." : "Enter the 6-digit code from your authenticator app.")}
        </p>
        <form onSubmit={onVerify} className="mt-8 space-y-4" noValidate>
          <Alert type="error">{error}</Alert>
          <TextField
            label={t(useBackup ? "Backup code" : "6-digit code")}
            name="code"
            inputMode={useBackup ? "text" : "numeric"}
            autoComplete="one-time-code"
            autoFocus
            required
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={useBackup ? 12 : 7}
            placeholder={useBackup ? "xxxxx-xxxxx" : "123 456"}
          />
          <Button type="submit" loading={loading} className="w-full">{t("Verify and sign in")}</Button>
        </form>
        <div className="mt-6 flex items-center justify-between text-sm">
          <button type="button" className="font-medium text-fg hover:underline" onClick={() => { setUseBackup((b) => !b); setCode(""); setError(""); }}>
            {t(useBackup ? "Use my authenticator app" : "Use a backup code")}
          </button>
          <button type="button" className="text-fg-muted hover:underline" onClick={() => { setChallenge(null); setCode(""); setError(""); }}>{t("Back")}</button>
        </div>
      </>
    );
  }

  return (
    <>
      <h1 className="font-display text-2xl text-fg">{t("Welcome back")}</h1>
      <p className="mt-1.5 text-sm text-fg-muted">{t("Sign in to your Ivory Hall account.")}</p>

      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        <Alert type="error">{error}</Alert>
        <TextField
          label={t("Email address")}
          name="email"
          type="email"
          autoComplete="email"
          required
          value={form.email}
          onChange={onChange}
        />
        <TextField
          label={t("Password")}
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={form.password}
          onChange={onChange}
        />
        <div className="-mt-1 text-right">
          <Link to="/forgot-password" className="text-xs font-medium text-fg hover:underline">
            {t("Forgot password?")}
          </Link>
        </div>
        <Button type="submit" loading={loading} className="w-full">
          {t("Sign in")}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-fg-muted">
        {t("New parent?")}{" "}
        <Link to="/register" className="font-medium text-fg hover:underline">
          {t("Create an account")}
        </Link>
      </p>
    </>
  );
}
