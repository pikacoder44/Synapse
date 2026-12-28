import { useState, type FormEvent } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { AuthApiError, resetPassword, validateUsername } from "../../lib/authApi";
import { newPasswordProblem, PASSWORD_HINT } from "../../lib/passwordRules";
import { Field } from "./fields";

interface Props {
  Heading: "h1" | "h2";
  initialUsername: string;
  /** Back to sign-in, with what to announce there. */
  onDone: (message: string | null) => void;
}

/** A new password from the recovery key saved earlier. No email is involved. */
export function ResetPasswordForm({ Heading, initialUsername, onDone }: Props) {
  const [username, setUsername] = useState(initialUsername);
  const [recoveryKey, setRecoveryKey] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ username?: string; key?: string; password?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setServerError(null);
    const found = {
      username: validateUsername(username) ?? undefined,
      key: recoveryKey.trim() ? undefined : "Recovery key is required.",
      password: newPasswordProblem(password, username) ?? undefined,
    };
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    setBusy(true);
    try {
      await resetPassword(username, recoveryKey, password);
      onDone("Password changed. Sign in with your new password.");
    } catch (err) {
      setServerError(err instanceof AuthApiError ? err.message : "Could not reach the server. Try again.");
      setBusy(false);
    }
  };

  return (
    <div>
      <button type="button" onClick={() => onDone(null)} className="btn btn-ghost -ml-4 mb-4">
        <ArrowLeft className="w-5 h-5" />
        Back to sign in
      </button>
      <Heading id="auth-title" className="type-title mb-3">
        Reset password
      </Heading>
      <p className="type-caption mb-4">
        Needs the recovery key from your profile. Google and GitHub accounts have no password: use their button.
      </p>
      {serverError && (
        <p role="alert" className="anim-shake type-ui mb-4 pl-3 border-l-[3px] border-destructive text-destructive">
          {serverError}
        </p>
      )}
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field id="reset-username" label="Username" autoComplete="username" value={username} onChange={setUsername} error={errors.username} readOnly={busy} autoFocus />
        <Field id="reset-key" label="Recovery key" autoComplete="off" value={recoveryKey} onChange={setRecoveryKey} error={errors.key} readOnly={busy} />
        <Field id="reset-password" label="New password" type="password" autoComplete="new-password" value={password} onChange={setPassword} hint={PASSWORD_HINT} error={errors.password} readOnly={busy} />
        <button type="submit" aria-disabled={busy} aria-busy={busy} className="btn btn-primary btn-lg w-full mt-2">
          {busy && <Loader2 className="w-5 h-5 animate-spin" />}
          {busy ? "Resetting…" : "Reset password"}
        </button>
      </form>
    </div>
  );
}
