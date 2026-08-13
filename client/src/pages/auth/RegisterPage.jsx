import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { TextField } from "../../components/ui/TextField";
import { Button } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { getErrorMessage } from "../../utils/getErrorMessage";

const initial = { firstName: "", lastName: "", email: "", phone: "", password: "" };

export default function RegisterPage() {
  const { register } = useAuth();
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
      await register(form);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <h1 className="font-display text-2xl text-navy-900">Create a parent account</h1>
      <p className="mt-1.5 text-sm text-navy-500">
        Staff and student accounts are created by the school office.
      </p>

      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        <Alert type="error">{error}</Alert>
        <div className="grid grid-cols-2 gap-3">
          <TextField label="First name" name="firstName" required value={form.firstName} onChange={onChange} />
          <TextField label="Last name" name="lastName" required value={form.lastName} onChange={onChange} />
        </div>
        <TextField label="Email address" name="email" type="email" autoComplete="email" required value={form.email} onChange={onChange} />
        <TextField label="Phone (optional)" name="phone" type="tel" value={form.phone} onChange={onChange} />
        <TextField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={form.password}
          onChange={onChange}
        />
        <Button type="submit" loading={loading} className="w-full">
          Create account
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-navy-500">
        Already have an account?{" "}
        <Link to="/login" className="font-medium text-navy-900 hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
