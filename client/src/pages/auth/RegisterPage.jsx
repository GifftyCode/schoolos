import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { TextField } from "../../components/ui/TextField";
import { Button } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";
import { useI18n } from "../../lib/i18n";

const initial = { firstName: "", lastName: "", email: "", phone: "", password: "" };

export default function RegisterPage() {
  const { register } = useAuth();
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [form, setForm] = useState(initial);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const onChange = (e) => setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const onSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await register({ ...form, language: lang });
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <h1 className="font-display text-2xl text-fg">{t("Create a parent account")}</h1>
      <p className="mt-1.5 text-sm text-fg-muted">
        {t("Staff and student accounts are created by the school office.")}
      </p>

      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        <Alert type="error">{error}</Alert>
        <div className="grid grid-cols-2 gap-3">
          <TextField label={t("First name")} name="firstName" required value={form.firstName} onChange={onChange} />
          <TextField label={t("Last name")} name="lastName" required value={form.lastName} onChange={onChange} />
        </div>
        <TextField label={t("Email address")} name="email" type="email" autoComplete="email" required value={form.email} onChange={onChange} />
        <TextField label={t("Phone (optional)")} name="phone" type="tel" value={form.phone} onChange={onChange} />
        <TextField
          label={t("Password")}
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={form.password}
          onChange={onChange}
        />
        <Button type="submit" loading={loading} className="w-full">
          {t("Create account")}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-fg-muted">
        {t("Already have an account?")}{" "}
        <Link to="/login" className="font-medium text-fg hover:underline">
          {t("Sign in")}
        </Link>
      </p>
    </>
  );
}
