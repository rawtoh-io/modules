import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Login } from "@/components/login";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/signin")({
	validateSearch: (search) => ({
		redirect:
			typeof search.redirect === "string" &&
			search.redirect.startsWith("/") &&
			!search.redirect.startsWith("//") &&
			// never point back at the signin page itself
			!search.redirect.startsWith("/signin")
				? search.redirect
				: undefined,
	}),
	component: SignInPage,
});

function SignInPage() {
	const { user, loading } = useAuth();
	const { redirect } = Route.useSearch();

	if (loading) {
		return (
			<div className="flex min-h-screen items-center justify-center text-muted-foreground">
				Loading...
			</div>
		);
	}

	if (user) {
		return <Navigate to={redirect ?? "/"} replace />;
	}

	return <Login returnTo={redirect} />;
}
