"use client";

import { API_PREFIX, sessionSchema, type SessionState } from "@ai-business-analyst/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState, type FormEvent } from "react";
import { z } from "zod";
import { accountDashboardKey, sessionKey, useAccount, useSessionAction } from "@/lib/account";
import { requestJson } from "@/lib/api-client";
import { clearActiveDraft, readGuestDraft, rememberActiveDraft } from "@/lib/dashboards";
import { saveAccountDashboard } from "@/lib/account-dashboards";
import { useLocale } from "@/lib/locale";

const accountEndpoint = `${API_PREFIX}/account` as const;
const acknowledgementSchema = z.strictObject({ ok: z.literal(true) });

function fieldValue(form: FormData, name: string) {
  return String(form.get(name) ?? "");
}

type AuthenticationResult = { transferred: boolean; transferFailed: boolean };

export function AccountControls({ onAuthenticated, onBusyChange }: {
  onAuthenticated?: (result: AuthenticationResult) => void;
  onBusyChange?: (busy: boolean) => void;
} = {}) {
  const { t } = useLocale();
  const account = useAccount().data?.account;
  const queryClient = useQueryClient();
  const [register, setRegister] = useState(false);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const sessionAction = useSessionAction();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const headingId = useId();

  useEffect(() => {
    if (onAuthenticated) return;
    let active = true;
    function captureResetToken() {
      if (!active || !window.location.hash.startsWith("#reset=")) return;
      const token = new URLSearchParams(window.location.hash.slice(1)).get("reset");
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      if (token) setResetToken(token);
    }
    queueMicrotask(captureResetToken);
    window.addEventListener("hashchange", captureResetToken);
    return () => {
      active = false;
      window.removeEventListener("hashchange", captureResetToken);
    };
  }, [onAuthenticated]);

  async function perform(action: () => Promise<void>) {
    setPending(true);
    onBusyChange?.(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The account request failed.");
    } finally {
      setPending(false);
      onBusyChange?.(false);
    }
  }

  async function clearSession(nextSession: SessionState, preserveGuest = false) {
    await queryClient.cancelQueries({ queryKey: sessionKey });
    queryClient.removeQueries({ queryKey: accountDashboardKey });
    queryClient.removeQueries({ queryKey: ["account", "datasets"] });
    queryClient.removeQueries({ queryKey: ["account", "external-connections"] });
    queryClient.removeQueries({ queryKey: ["account", "external-sources"] });
    queryClient.removeQueries({ queryKey: ["workspaces"] });
    queryClient.setQueryData(sessionKey, nextSession);
    if (!preserveGuest || !readGuestDraft()) clearActiveDraft();
    setRegister(false);
  }

  function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const guestId = readGuestDraft()?.id;
    void perform(async () => {
      const { account: signedIn } = await sessionAction(register ? "register" : "login", {
        email: fieldValue(form, "email"),
        password: fieldValue(form, "password"),
      });
      if (!signedIn) return;
      const guest = guestId ? readGuestDraft() : null;
      const result = { transferred: false, transferFailed: false };
      if (guest && guest.id === guestId) {
        try {
          rememberActiveDraft(guest, signedIn.email, true);
          await saveAccountDashboard(guest, signedIn.email);
          result.transferred = true;
          rememberActiveDraft(guest, signedIn.email);
          void queryClient.invalidateQueries({ queryKey: accountDashboardKey });
          setNotice("Your guest dashboard was saved to your account.");
        } catch {
          result.transferFailed = !result.transferred;
          if (result.transferFailed) setError("You’re signed in. Open the dashboard and use Save to account to retry.");
        }
      }
      onAuthenticated?.(result);
    });
  }

  function saveDisplayName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const displayName = fieldValue(new FormData(event.currentTarget), "displayName").trim() || null;
    void perform(async () => {
      const next = await requestJson(`${accountEndpoint}/profile`, sessionSchema, undefined, {
        method: "PUT", body: { display_name: displayName },
      });
      await queryClient.cancelQueries({ queryKey: sessionKey });
      const updatedAccount = next.account;
      queryClient.setQueryData<SessionState>(sessionKey, (current) => {
        if (!updatedAccount || current?.account?.email !== updatedAccount.email) return current;
        return { account: { ...current.account, display_name: updatedAccount.display_name } };
      });
      setNotice("Display name saved.");
    });
  }

  function sendResetLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = fieldValue(new FormData(event.currentTarget), "recoveryEmail");
    void perform(async () => {
      await requestJson(`${accountEndpoint}/recovery`, acknowledgementSchema, undefined, {
        method: "POST", body: { email },
      });
      setNotice("If an account exists for that email, a reset link has been sent.");
    });
  }

  function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resetToken) return;
    const form = new FormData(event.currentTarget);
    const password = fieldValue(form, "newPassword");
    if (password !== fieldValue(form, "confirmPassword")) {
      setNotice("");
      setError("The new passwords do not match.");
      return;
    }
    void perform(async () => {
      await requestJson(`${accountEndpoint}/reset`, acknowledgementSchema, undefined, {
        method: "POST", body: { token: resetToken, password },
      });
      await clearSession({ account: null }, true);
      setResetToken(null);
      setNotice("Password reset. Sign in with your new password.");
    });
  }

  function revokeSessions(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = fieldValue(new FormData(event.currentTarget), "currentPassword");
    void perform(async () => {
      const next = await requestJson(`${accountEndpoint}/revoke-sessions`, sessionSchema, undefined, {
        method: "POST", body: { password },
      });
      await clearSession(next);
      setNotice("Signed out on all devices.");
    });
  }

  return <section className="account-panel" aria-labelledby={headingId}>
    <h2 id={headingId}>{t("account")}</h2>
    {resetToken ? <form className="account-form" onSubmit={resetPassword}>
      <label className="form-label">{t("newPassword")}<input className="form-control" name="newPassword" type="password"
        autoComplete="new-password" minLength={12} maxLength={128} required disabled={pending} /></label>
      <label className="form-label">{t("confirmPassword")}<input className="form-control" name="confirmPassword" type="password"
        autoComplete="new-password" minLength={12} maxLength={128} required disabled={pending} /></label>
      <div className="dashboard-actions">
        <button type="submit" className="primary-action" disabled={pending}>{t("resetPassword")}</button>
        <button type="button" className="dashboard-secondary" disabled={pending}
          onClick={() => { setResetToken(null); setError(""); setNotice(""); }}>{t("cancelReset")}</button>
      </div>
    </form> : account && !onAuthenticated ? <>
      <p>{t("signedInAs")} {account.email}</p>
      <button type="button" className="dashboard-secondary" disabled={pending}
        onClick={() => void perform(async () => { await sessionAction("logout"); clearActiveDraft(); })}>{t("signOut")}</button>
      <form className="account-form" onSubmit={saveDisplayName} key={JSON.stringify([account.email, account.display_name])}>
        <label className="form-label">{t("displayName")}<input className="form-control" name="displayName" type="text"
          autoComplete="nickname" maxLength={80} defaultValue={account.display_name ?? ""} disabled={pending} /></label>
        <div className="dashboard-actions">
          <button type="submit" className="dashboard-secondary" disabled={pending}>{t("saveDisplayName")}</button>
        </div>
      </form>
      <form className="account-form" onSubmit={revokeSessions}>
        <h3 className="font-semibold">{t("activeSessions")}</h3>
        <p>{t("sessionHelp")}</p>
        <label className="form-label">{t("currentPassword")}<input className="form-control" name="currentPassword" type="password"
          autoComplete="current-password" maxLength={128} required disabled={pending} /></label>
        <div className="dashboard-actions">
          <button type="submit" className="dashboard-secondary" disabled={pending}>{t("signOutAll")}</button>
        </div>
      </form>
    </> : <>
      <p>{t("signInSyncHelp")}</p>
      <form className="account-form" onSubmit={submitCredentials}>
        <label className="form-label">{t("email")}<input className="form-control" name="email" type="email" autoComplete="email" required maxLength={254} disabled={pending} /></label>
        <label className="form-label">{t("password")}<input className="form-control" name="password" type="password"
          autoComplete={register ? "new-password" : "current-password"} minLength={12} maxLength={128} required disabled={pending} /></label>
        <div className="dashboard-actions">
          <button type="submit" className="primary-action" disabled={pending}>{register ? t("createAccount") : t("signIn")}</button>
          <button type="button" className="dashboard-secondary" disabled={pending}
            onClick={() => { setRegister(!register); setError(""); setNotice(""); }}>{register ? t("useExistingAccount") : t("createAnAccount")}</button>
        </div>
      </form>
      {!register && <details className="account-form">
        <summary className="cursor-pointer font-semibold">{t("forgotPassword")}</summary>
        <form className="account-form mt-2" onSubmit={sendResetLink}>
          <label className="form-label">{t("recoveryEmail")}<input className="form-control" name="recoveryEmail" type="email"
            autoComplete="email" maxLength={254} required disabled={pending} /></label>
          <div className="dashboard-actions">
            <button type="submit" className="dashboard-secondary" disabled={pending}>{t("sendResetLink")}</button>
          </div>
        </form>
      </details>}
    </>}
    {pending && <p className="sr-only" role="status">{t("workingAccount")}</p>}
    {notice && <p role="status" className="feedback">{notice}</p>}
    {error && <p role="alert" className="feedback" data-tone="error">{error}</p>}
  </section>;
}
