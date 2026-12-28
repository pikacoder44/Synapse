import { Eye, EyeOff } from "lucide-react";

export function FieldError({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <p id={id} role="alert" className="anim-slide-l mt-1.5 text-[13px] text-destructive">
      {text}
    </p>
  );
}

export function RevealButton({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={shown ? "Hide password" : "Show password"}
      className="btn btn-ghost btn-icon absolute right-0.5 top-0.5"
    >
      {shown ? <EyeOff /> : <Eye />}
    </button>
  );
}

interface FieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  type?: "text" | "password";
  hint?: string;
  error?: string;
  /** Locks the input during a request without dropping keyboard focus, as `disabled` would. */
  readOnly?: boolean;
  autoFocus?: boolean;
}

/** A labelled input with its hint or error, for the password forms. */
export function Field({ id, label, value, onChange, hint, error, type = "text", ...input }: FieldProps) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div>
      <label htmlFor={id} className="type-ui block mb-1.5">
        {label}
      </label>
      <input
        {...input}
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoCapitalize="none"
        spellCheck={false}
        className="field w-full"
        aria-invalid={!!error}
        aria-describedby={describedBy}
      />
      <FieldError id={`${id}-error`} text={error} />
      {!error && hint && <p id={`${id}-hint`} className="type-caption mt-1.5">{hint}</p>}
    </div>
  );
}
