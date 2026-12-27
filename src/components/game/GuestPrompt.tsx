export function GuestPrompt({ text, onSignIn }: { text: string; onSignIn: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-4 border-y">
      <p className="type-ui text-soft">{text}</p>
      <button type="button" onClick={onSignIn} className="btn btn-secondary shrink-0">
        Sign in
      </button>
    </div>
  );
}
