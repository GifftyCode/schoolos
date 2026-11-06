import { useState } from "react";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { authApi } from "../../api/authApi";
import { TextField } from "../../components/ui/TextField";
import { Button } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { useT } from "../../lib/i18n";
import { parseFieldErrors } from "../../utils/parseFieldErrors";

export default function ResetPasswordPage() {
  const t = useT();
  const [params] = useSearchParams();
  const token = params.get("token");
  const isInvite = params.get("invite") === "1";
  const navigate = useNavigate();
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setFieldErrors({});
    if (form.password !== form.confirm) {
      setFieldErrors({ confirm: t("Passwords do not match") });
      return;
    }
    setLoading(true);
    try {
      await authApi.resetPassword(token, form.password);
      setDone(true);
      setTimeout(() => navigate("/login", { replace: true }), 2500);
    } catch (err) {
      setFieldErrors(parseFieldErrors(err));
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <>
        <h1 className="font-display text-2xl text-fg">{t("Link not valid")}</h1>
        <div className="mt-6">
          <Alert type="error">{t("This reset link is missing its token. Request a new one.")}</Alert>
        </div>
        <p className="mt-6 text-center text-sm">
          <Link to="/forgot-password" className="font-medium text-fg hover:underline">
            {t("Request a new link")}
          </Link>
        </p>
      </>
    );
  }

  return (
    <>
      <h1 className="font-display text-2xl text-fg">
        {t(isInvite ? "Set up your account" : "Choose a new password")}
      </h1>
      <p className="mt-1.5 text-sm text-fg-muted">
        {isInvite ? t("Create a password to finish setting up your account.") + " " : ""}{t("Use at least 8 characters.")}
      </p>

      {done ? (
        <div className="mt-8">
          <Alert type="success">{t("Password updated. Redirecting you to sign in…")}</Alert>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
          <Alert type="error">{error}</Alert>
          <TextField
            label={t("New password")}
            name="password"
            type="password"
            autoComplete="new-password"
            required
            value={form.password}
            error={fieldErrors.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
          />
          <TextField
            label={t("Confirm new password")}
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            value={form.confirm}
            error={fieldErrors.confirm}
            onChange={(e) => setForm((f) => ({ ...f, confirm: e.target.value }))}
          />
          <Button type="submit" loading={loading} className="w-full">
            {t(isInvite ? "Create password" : "Update password")}
          </Button>
        </form>
      )}
    </>
  );
}
