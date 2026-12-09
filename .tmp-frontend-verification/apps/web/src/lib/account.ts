"use client";

import { useMutation, useQuery, useQueryClient, useIsMutating } from "@tanstack/react-query";
import { API_PREFIX, sessionSchema, type SessionState } from "@ai-business-analyst/shared";
import { requestJson } from "./api-client";
import { useAppearance } from "./appearance";
import type { Appearance } from "./theme-preference";

const endpoint = `${API_PREFIX}/account` as const;
export const sessionKey = ["account", "session"] as const;
export const accountDashboardKey = ["account", "dashboards"] as const;
const preferenceKey = ["account", "appearance"] as const;

export function useAccount() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: ({ signal }) => requestJson(endpoint, sessionSchema, signal),
    retry: false,
    staleTime: 15_000,
  });
}

export function useSessionAction() {
  const queryClient = useQueryClient();
  return async (action: "register" | "login" | "logout", body?: {email: string; password: string}) => {
    const session = await requestJson(`${endpoint}/${action}`, sessionSchema, undefined, { method: "POST", body });
    await queryClient.cancelQueries({ queryKey: sessionKey });
    queryClient.removeQueries({ queryKey: accountDashboardKey });
    queryClient.removeQueries({ queryKey: ["account", "datasets"] });
    queryClient.removeQueries({ queryKey: ["account", "external-connections"] });
    queryClient.removeQueries({ queryKey: ["account", "external-sources"] });
    queryClient.removeQueries({ queryKey: ["workspaces"] });
    queryClient.setQueryData(sessionKey, session);
    return session;
  };
}

export function useWebsiteTheme() {
  const queryClient = useQueryClient();
  const appearance = useAppearance((store) => store.appearance);
  const setGuestAppearance = useAppearance((store) => store.setAppearance);
  const setAccountAppearance = useAppearance((store) => store.setAccountAppearance);
  const account = useAccount().data?.account;
  const pending = useIsMutating({ mutationKey: preferenceKey }) > 0;
  const savePreference = useMutation({
    mutationKey: preferenceKey,
    scope: { id: "website-appearance" },
    mutationFn: (next: Appearance) =>
      requestJson(`${endpoint}/appearance`, sessionSchema, undefined, { method: "PUT", body: { appearance: next } }),
    onSuccess: async (session) => {
      await queryClient.cancelQueries({ queryKey: sessionKey });
      const current = queryClient.getQueryData<SessionState>(sessionKey);
      if (current?.account && session.account && current.account.email === session.account.email) {
        setAccountAppearance(session.account.appearance, true);
        queryClient.setQueryData(sessionKey, { account: { ...current.account, appearance: session.account.appearance } });
      }
    },
  });

  return {
    appearance, pending, error: savePreference.error,
    setAppearance(next: Appearance) {
      if (account) savePreference.mutate(next);
      else setGuestAppearance(next);
    },
  };
}
