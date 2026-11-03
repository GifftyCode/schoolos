import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import type { Role } from "@/utils/roles";

interface ProtectedRouteProps {
  /** undefined = any authenticated user; pass roles to restrict a route tree. */
  allowedRoles?: readonly Role[];
}

export function ProtectedRoute({ allowedRoles }: ProtectedRouteProps) {
  const { user, booting } = useAuth();
  const location = useLocation();

  if (booting) {
    return (
      <div className="flex h-screen items-center justify-center bg-canvas" role="status" aria-label="Loading">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-line-strong border-t-accent" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // Roles that must use two-factor can't do anything else until it's on.
  if (user.twoFactor?.required && !user.twoFactor.enabled && location.pathname !== "/dashboard/security") {
    return <Navigate to="/dashboard/security" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
