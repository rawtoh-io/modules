import { Navigate, useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useAuth } from "@/hooks/use-auth";

/**
 * Route guard: redirects unauthenticated users to /signin, preserving the
 * current location so they come back after the OIDC round-trip.
 */
export function RequireAuth({ children }: { children: ReactNode }) {
	const { user, loading } = useAuth();
	const location = useLocation();

	if (loading) {
		return (
			<div className="flex min-h-screen items-center justify-center text-muted-foreground">
				Loading...
			</div>
		);
	}

	if (!user) {
		// Never redirect to /signin from /signin itself — during pending
		// navigations the previous route can briefly render with the new
		// location, which would nest /signin?redirect=/signin?redirect=...
		if (location.pathname === "/signin") return null;
		return (
			<Navigate to="/signin" search={{ redirect: location.href }} replace />
		);
	}

	return <>{children}</>;
}
