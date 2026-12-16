import type { Media } from "@module-board/shared/media";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import ky from "ky";
import { hubApiUrl } from "@/api/hub";
import { useOrg } from "@/hooks/use-auth";

// Media lives in the hub: the browser calls its API with the shared session
// cookie (cookie SSO only — hub routes refuse OIDC bearer tokens).
function useHubMedia() {
	const org = useOrg();
	const api = ky.create({
		prefixUrl: `${hubApiUrl}/api/o/${org.id}`,
		credentials: "include",
	});
	return { org, api };
}

export function useGetMedia() {
	const { org, api } = useHubMedia();
	return useQuery({
		queryKey: ["media", org.id],
		queryFn: () => api.get("media").json<Media[]>(),
	});
}

export function useUploadMedia() {
	const { org, api } = useHubMedia();
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async (files: File[]) => {
			const uploaded: Media[] = [];
			for (const file of files) {
				const body = new FormData();
				body.append("file", file);
				body.append("tags", JSON.stringify(["board"]));
				uploaded.push(
					await api.post("media", { body, timeout: false }).json<Media>(),
				);
			}
			return uploaded;
		},
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: ["media", org.id] }),
	});
}

export function useDeleteMedia() {
	const { org, api } = useHubMedia();
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (id: string) => api.delete(`media/${id}`).json(),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: ["media", org.id] }),
	});
}
