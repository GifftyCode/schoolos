import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "@/context/AuthContext";
import { LanguageSync } from "@/lib/i18n/LanguageSync";
import { ProtectedRoute } from "@/routes/ProtectedRoute";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { PageLoader } from "@/components/layout/PageLoader";
import { AppShell } from "@/components/layout/AppShell";
import { APP_ROUTES } from "@/app/routes";
import { AuthLayout } from "@/layouts/AuthLayout";

const LoginPage = lazy(() => import("@/pages/auth/LoginPage"));
const RegisterPage = lazy(() => import("@/pages/auth/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("@/pages/auth/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("@/pages/auth/ResetPasswordPage"));
const VerifyEmailPage = lazy(() => import("@/pages/auth/VerifyEmailPage"));
const VerifyPage = lazy(() => import("@/pages/VerifyPage"));
const DashboardHome = lazy(() => import("@/pages/dashboard/DashboardHome"));
const ComingSoon = lazy(() => import("@/pages/ComingSoon"));

// Dev-only design reference; excluded from production bundles.
const ComponentGallery = import.meta.env.DEV ? lazy(() => import("@/pages/dev/ComponentGallery")) : null;

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <LanguageSync />
        <ErrorBoundary>
          <Suspense fallback={<div className="p-8"><PageLoader /></div>}>
            <Routes>
              {/* The public website is served by the API host (see docs/DEPLOYMENT.md); on the portal itself, go to sign-in. */}
              <Route path="/" element={<Navigate to="/login" replace />} />

              <Route path="/verify/:code" element={<VerifyPage />} />
              {ComponentGallery && <Route path="/design" element={<ComponentGallery />} />}

              <Route element={<AuthLayout />}>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/verify-email" element={<VerifyEmailPage />} />
              </Route>

              <Route element={<ProtectedRoute />}>
                <Route path="/dashboard" element={<AppShell />}>
                  <Route index element={<DashboardHome />} />
                  {/* Generated from the registry: routing, access control and nav can't drift apart. */}
                  {APP_ROUTES.filter((r) => r.path).map((r) => {
                    const Page = r.page;
                    return (
                      <Route key={r.path} element={<ProtectedRoute allowedRoles={r.roles} />}>
                        <Route
                          path={r.path}
                          element={Page ? <Page /> : <ComingSoon title={r.title} description={r.comingSoon} />}
                        />
                      </Route>
                    );
                  })}
                </Route>
              </Route>

              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </AuthProvider>
    </BrowserRouter>
  );
}
