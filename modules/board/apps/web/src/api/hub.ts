// Hub origins, fixed at build time (Docker build args in CI, .env in dev).
// Same origin for API and SPA in production, two ports in dev.
export const hubApiUrl =
	import.meta.env.VITE_RAWTOH_API_URL ?? "http://localhost:10000";
export const hubAppUrl = import.meta.env.VITE_RAWTOH_APP_URL ?? hubApiUrl;
