import { useState, type FormEvent } from "react";
import { Check, Copy, Loader2 } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { AuthApiError, changePassword, createRecoveryKey } from "../../lib/authApi";
import { newPasswordProblem, PASSWORD_HINT } from "../../lib/passwordRules";
import { Field } from "../auth/fields";

type Status = { type: "error" | "success"; text: string } | null;

const failure = (err: unknown): Status => ({
  type: "error",
  text: err instanceof AuthApiError ? err.message : "Could not reach the server. Try again.",
});

/** Change password and create a recovery key. Renders nothing for Google or GitHub only accounts. */
export function PasswordSettings({ className = "" }: { className?: string }) {
  const { user } = useAuth();
  if (!user?.hasPassword) return null;
  return (
    <section aria-labelledby="password-heading" className={className}>
      <h2 id="password-heading" className="type-heading mb-3">
        Password
      </h2>
      <div className="flex flex-col gap-8">
        <ChangeForm username={user.username} />
        <RecoveryForm />
      </div>
    </section>
  );
}

function ChangeForm({ username }: { username: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setStatus(null);
    const found = {
      current: current ? undefined : "Current password is required.",
      next: newPasswordProblem(next, username) ?? undefined,
      confirm: confirm === next ? undefined : "Passwords do not match.",
    };
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    setBusy(true);
    try {
      await changePassword(current, next);
      setCurrent("");
      setNext("");
      setConfirm("");
      setStatus({ type: "success", text: "Password changed. Other devices are signed out. Make a new recovery key." });
    } catch (err) {
      setStatus(failure(err));
    }
    setBusy(false);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <Field id="current-password" label="Current password" type="password" autoComplete="current-password" value={current} onChange={setCurrent} error={errors.current} readOnly={busy} />
      <Field id="new-password" label="New password" type="password" autoComplete="new-password" value={next} onChange={setNext} hint={PASSWORD_HINT} error={errors.next} readOnly={busy} />
      <Field id="confirm-new-password" label="Confirm new password" type="password" autoComplete="new-password" value={confirm} onChange={setConfirm} error={errors.confirm} readOnly={busy} />
      <StatusLine status={status} />
      <button type="submit" aria-disabled={busy} aria-busy={busy} className="btn btn-secondary self-start">
        {busy && <Loader2 className="w-5 h-5 animate-spin" />}
        {busy ? "Changing…" : "Change password"}
      </button>
    </form>
  );
}

function RecoveryForm() {
  const [current, setCurrent] = useState("");
  const [key, setKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();
  const [status, setStatus] = useState<Status>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setStatus(null);
    setError(current ? undefined : "Current password is required.");
    if (!current) return;
    setBusy(true);
    try {
      setKey(await createRecoveryKey(current));
      setCurrent("");
    } catch (err) {
      setStatus(failure(err));
    }
    setBusy(false);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(key!);
      setCopied(true);
    } catch {
      setStatus({ type: "error", text: "Could not copy. Select the key and copy it." });
    }
  };

  if (key) {
    return (
      <div className="flex flex-col gap-3">
        <p role="status" className="type-ui">
          Save this key now. It is shown once and works once.
        </p>
        <code className="type-ui select-all break-all border p-3 rounded-sm">{key}</code>
        <StatusLine status={status} />
        <div className="flex flex-wrap gap-2">
          <button type="button" autoFocus onClick={copy} className="btn btn-secondary">
            {copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />}
            {copied ? "Copied" : "Copy key"}
          </button>
          <button
            type="button"
            onClick={() => {
              setKey(null);
              setCopied(false);
              setStatus({ type: "success", text: "Recovery key saved." });
            }}
            className="btn btn-ghost"
          >
            I saved it
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <p className="type-caption">A recovery key resets a forgotten password. A new key replaces the old one.</p>
      <Field id="recovery-password" label="Current password" type="password" autoComplete="current-password" value={current} onChange={setCurrent} error={error} readOnly={busy} autoFocus={status?.type === "success"} />
      <StatusLine status={status} />
      <button type="submit" aria-disabled={busy} aria-busy={busy} className="btn btn-secondary self-start">
        {busy && <Loader2 className="w-5 h-5 animate-spin" />}
        {busy ? "Creating…" : "Create recovery key"}
      </button>
    </form>
  );
}

function StatusLine({ status }: { status: Status }) {
  if (!status) return null;
  return (
    <p
      role={status.type === "error" ? "alert" : "status"}
      className={`content-in type-ui flex items-center gap-2 ${status.type === "error" ? "text-destructive" : ""}`}
    >
      {status.type === "success" && <Check className="w-4 h-4 shrink-0" />}
      {status.text}
    </p>
  );
}
