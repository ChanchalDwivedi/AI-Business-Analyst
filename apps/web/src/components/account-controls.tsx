"use client";

import { API_PREFIX, sessionSchema, type SessionState } from "@ai-business-analyst/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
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

type PasswordFieldProps = {
  name: string;
  label: string;
  autoComplete: string;
  minLength?: number;
  maxLength: number;
  required: boolean;
  disabled: boolean;
};

function PasswordField({ name, label, autoComplete, minLength, maxLength, required, disabled }: PasswordFieldProps) {
  const { t } = useLocale();
  const [visible, setVisible] = useState(false);
  const inputId = useId();

  return <div className="form-label">
    <label htmlFor={inputId}>{label}</label>
    <div className="password-field">
      <input id={inputId} className="form-control" name={name} type={visible ? "text" : "password"}
        autoComplete={autoComplete} minLength={minLength} maxLength={maxLength} required={required} disabled={disabled} />
      <button type="button" className="password-visibility-button" aria-label={visible ? t("hidePassword") : t("showPassword")}
        aria-pressed={visible} disabled={disabled} onClick={() => setVisible((current) => !current)}>
        {visible ? <EyeOff aria-hidden="true" size={18} /> : <Eye aria-hidden="true" size={18} />}
      </button>
    </div>
  </div>;
}

export function AccountControls({ onAuthenticated, onBusyChange }: {
  onAuthenticated?: (result: AuthenticationResult) => void;
  onBusyChange?: (busy: boolean) => void;
} = {}) {
  const { t } = useLocale();
  const account = useAccount().data?.account;
  const queryClient = useQueryClient();
  const [register, setRegister] = useState(false);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetLinkSent, setResetLinkSent] = useState(false);
  const [resetDialogError, setResetDialogError] = useState("");
  const [email, setEmail] = useState("");
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const sessionAction = useSessionAction();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const headingId = useId();
  const resetDialogHeadingId = useId();
  const resetDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (onAuthenticated) return;
    let active = true;
    function captureResetToken() {
      if (!active || !window.location.hash.startsWith("#reset=")) return;
      const token = new URLSearchParams(window.location.hash.slice(1)).get("reset");
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      if (token) {
        setResetToken(token);
        setResetDialogOpen(true);
      }
    }
    queueMicrotask(captureResetToken);
    window.addEventListener("hashchange", captureResetToken);
    return () => {
      active = false;
      window.removeEventListener("hashchange", captureResetToken);
    };
  }, [onAuthenticated]);

  useEffect(() => {
    const dialog = resetDialogRef.current;
    if (!dialog) return;
    if (resetDialogOpen && !dialog.open) dialog.showModal();
    else if (!resetDialogOpen && dialog.open) dialog.close();
  }, [resetDialogOpen]);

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

  async function sendResetLink() {
    if (!recoveryEmail.trim()) return;
    setPending(true);
    onBusyChange?.(true);
    setResetDialogError("");
    try {
      await requestJson(`${accountEndpoint}/recovery`, acknowledgementSchema, undefined, {
        method: "POST", body: { email: recoveryEmail.trim() },
      });
      setResetLinkSent(true);
    } catch (reason) {
      setResetDialogError(reason instanceof Error ? reason.message : t("errorGeneric"));
    } finally {
      setPending(false);
      onBusyChange?.(false);
    }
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
      setResetDialogOpen(false);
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

  function closeResetDialog() {
    resetDialogRef.current?.close();
    setResetDialogOpen(false);
    setResetToken(null);
    setResetLinkSent(false);
    setResetDialogError("");
    setError("");
  }

  return <section className="account-panel" aria-labelledby={headingId}>
    <h2 id={headingId}>{t("account")}</h2>
    {account && !onAuthenticated ? <>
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
        <PasswordField name="currentPassword" label={t("currentPassword")} autoComplete="current-password" maxLength={128} required disabled={pending} />
        <div className="dashboard-actions">
          <button type="submit" className="dashboard-secondary" disabled={pending}>{t("signOutAll")}</button>
        </div>
      </form>
    </> : <>
      <p>{t("signInSyncHelp")}</p>
      <form className="account-form" onSubmit={submitCredentials}>
        <label className="form-label">{t("email")}<input className="form-control" name="email" type="email" autoComplete="email" required maxLength={254} disabled={pending}
          value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <PasswordField name="password" label={t("password")} autoComplete={register ? "new-password" : "current-password"}
          minLength={12} maxLength={128} required disabled={pending} />
        <div className="dashboard-actions">
          <button type="submit" className="primary-action" disabled={pending}>{register ? t("createAccount") : t("signIn")}</button>
          <button type="button" className="dashboard-secondary" disabled={pending}
            onClick={() => { setRegister(!register); setError(""); setNotice(""); }}>{register ? t("useExistingAccount") : t("createAnAccount")}</button>
        </div>
      </form>
      {!register && <a href="#forgot-password" className="account-reset-link" aria-haspopup="dialog" onClick={(event) => {
        event.preventDefault();
        setResetLinkSent(false);
        setResetDialogError("");
        setRecoveryEmail(email);
        setResetDialogOpen(true);
      }}>{t("forgotPassword")}</a>}
    </>}
    {pending && <p className="sr-only" role="status">{t("workingAccount")}</p>}
    {notice && <p role="status" className="feedback">{notice}</p>}
    {error && <p role="alert" className="feedback" data-tone="error">{error}</p>}
    <dialog id="forgot-password" ref={resetDialogRef} className="app-dialog reset-dialog" aria-labelledby={resetDialogHeadingId}
      onCancel={() => { setResetDialogOpen(false); setResetToken(null); setError(""); setResetDialogError(""); }}
      onClose={() => setResetDialogOpen(false)}>
      <div className="reset-dialog-heading">
        <h2 id={resetDialogHeadingId}>{resetToken ? t("resetPassword") : t("forgotPassword")}</h2>
        <button type="button" className="reset-dialog-close" aria-label={t("close")} onClick={closeResetDialog}>
          <X aria-hidden="true" size={20} />
        </button>
      </div>
      {resetToken ? <form className="account-form" onSubmit={resetPassword}>
        <PasswordField name="newPassword" label={t("newPassword")} autoComplete="new-password" minLength={12} maxLength={128} required disabled={pending} />
        <PasswordField name="confirmPassword" label={t("confirmPassword")} autoComplete="new-password" minLength={12} maxLength={128} required disabled={pending} />
        {error && <p role="alert" className="feedback" data-tone="error">{error}</p>}
        <div className="dashboard-actions">
          <button type="submit" className="primary-action" disabled={pending}>{t("resetPassword")}</button>
          <button type="button" className="dashboard-secondary" disabled={pending} onClick={closeResetDialog}>{t("cancelReset")}</button>
        </div>
      </form> : <form className="account-form" onSubmit={(event) => { event.preventDefault(); void sendResetLink(); }}>
        {!resetLinkSent && <>
          <p>{t("enterEmailInPopup")}</p>
          <label className="form-label">{t("recoveryEmail")}<input className="form-control" name="recoveryEmail" type="email"
            autoComplete="email" maxLength={254} required disabled={pending} value={recoveryEmail}
            onChange={(event) => setRecoveryEmail(event.target.value)} /></label>
        </>}
        {resetLinkSent && <p role="status">{t("resetLinkSent")}</p>}
        {resetDialogError && <p role="alert" className="feedback" data-tone="error">{resetDialogError}</p>}
        <div className="dashboard-actions">
          {!resetLinkSent && <button type="submit" className="primary-action" disabled={pending || !recoveryEmail.trim()}>{t("sendResetLink")}</button>}
          <button type="button" className="dashboard-secondary" disabled={pending} onClick={closeResetDialog}>
            {resetLinkSent ? t("close") : t("cancelReset")}
          </button>
        </div>
      </form>}
    </dialog>
  </section>;
}
