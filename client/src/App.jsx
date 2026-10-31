import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { ProtectedRoute } from "./routes/ProtectedRoute";
import { AuthLayout } from "./layouts/AuthLayout";
import { DashboardLayout } from "./layouts/DashboardLayout";
import LoginPage from "./pages/auth/LoginPage";
import RegisterPage from "./pages/auth/RegisterPage";
import ForgotPasswordPage from "./pages/auth/ForgotPasswordPage";
import ResetPasswordPage from "./pages/auth/ResetPasswordPage";
import VerifyEmailPage from "./pages/auth/VerifyEmailPage";
import DashboardHome from "./pages/dashboard/DashboardHome";
import StaffPage from "./pages/dashboard/StaffPage";
import StudentsPage from "./pages/dashboard/StudentsPage";
import SettingsPage from "./pages/dashboard/SettingsPage";
import AcademicsPage from "./pages/dashboard/AcademicsPage";
import MyClassesPage from "./pages/dashboard/MyClassesPage";
import AttendancePage from "./pages/dashboard/AttendancePage";
import AssignmentsPage from "./pages/dashboard/AssignmentsPage";
import AdmissionsPage from "./pages/dashboard/AdmissionsPage";
import DocumentsPage from "./pages/dashboard/DocumentsPage";
import AssessmentsPage from "./pages/dashboard/AssessmentsPage";
import FinancePage from "./pages/dashboard/FinancePage";
import { ROLES } from "./utils/roles";
import { lazy, Suspense } from "react";

// Dev-only design reference; excluded from production bundles.
const ComponentGallery = import.meta.env.DEV ? lazy(() => import("./pages/dev/ComponentGallery")) : null;

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public site placeholder — the full marketing site is built in Phase 2 */}
          <Route path="/" element={<Navigate to="/login" replace />} />

          {ComponentGallery && (
            <Route
              path="/design"
              element={
                <Suspense fallback={null}>
                  <ComponentGallery />
                </Suspense>
              }
            />
          )}

          {/* Auth */}
          <Route element={<AuthLayout />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
          </Route>

          {/* Authenticated app — any role */}
          <Route element={<ProtectedRoute />}>
            <Route element={<DashboardLayout />}>
              <Route path="/dashboard" element={<DashboardHome />} />

              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HR_MANAGER, ROLES.ADMISSIONS_OFFICER, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.TEACHER]}
                  />
                }
              >
                <Route path="/dashboard/students" element={<StudentsPage />} />
              </Route>

              <Route
                element={<ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.HR_MANAGER]} />}
              >
                <Route path="/dashboard/staff" element={<StaffPage />} />
              </Route>

              <Route
                element={<ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN]} />}
              >
                <Route path="/dashboard/settings" element={<SettingsPage />} />
              </Route>

              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={[ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL]}
                  />
                }
              >
                <Route path="/dashboard/academics" element={<AcademicsPage />} />
              </Route>

              <Route
                element={<ProtectedRoute allowedRoles={[ROLES.TEACHER, ROLES.FORM_TUTOR]} />}
              >
                <Route path="/dashboard/classes" element={<MyClassesPage />} />
              </Route>

              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={[
                      ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
                      ROLES.TEACHER, ROLES.FORM_TUTOR, ROLES.PARENT, ROLES.STUDENT,
                    ]}
                  />
                }
              >
                <Route path="/dashboard/attendance" element={<AttendancePage />} />
              </Route>

              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={[
                      ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
                      ROLES.TEACHER, ROLES.FORM_TUTOR, ROLES.PARENT, ROLES.STUDENT,
                    ]}
                  />
                }
              >
                <Route path="/dashboard/assignments" element={<AssignmentsPage />} />
              </Route>

              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={[
                      ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
                      ROLES.ADMISSIONS_OFFICER, ROLES.PARENT,
                    ]}
                  />
                }
              >
                <Route path="/dashboard/admissions" element={<AdmissionsPage />} />
              </Route>

              <Route element={<ProtectedRoute allowedRoles={[ROLES.PARENT]} />}>
                <Route path="/dashboard/documents" element={<DocumentsPage />} />
              </Route>

              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={[
                      ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL,
                      ROLES.TEACHER, ROLES.FORM_TUTOR, ROLES.PARENT, ROLES.STUDENT,
                    ]}
                  />
                }
              >
                <Route path="/dashboard/results" element={<AssessmentsPage />} />
              </Route>

              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={[
                      ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.ACCOUNTANT,
                      ROLES.PRINCIPAL, ROLES.VICE_PRINCIPAL, ROLES.PARENT,
                    ]}
                  />
                }
              >
                <Route path="/dashboard/finance" element={<FinancePage />} />
                <Route path="/dashboard/fees" element={<FinancePage />} />
              </Route>

              {/* Remaining feature routes mount here module by module */}
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
