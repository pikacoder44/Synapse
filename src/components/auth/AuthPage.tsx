import React, { useState } from "react";
import { Check, ArrowLeft, Loader2, X } from "lucide-react";
import { Tabs } from "../common/Tabs";
import { AnimatePresence, motion } from "motion/react";
import { DUR } from "../../motion/tokens";
import { useAuth } from "../../context/AuthContext";
import { GoogleButton } from "./GoogleButton";
import { GitHubButton } from "./GitHubButton";
import { validateUsername } from "../../lib/authApi";
import { newPasswordProblem, PASSWORD_HINT } from "../../lib/passwordRules";
import { FieldError, RevealButton } from "./fields";
import { ResetPasswordForm } from "./ResetPasswordForm";
import { BLOCKED_SIGN_IN, BLOCKED_SIGN_IN_HELP, githubAuthorizeUrl, newOAuthState } from "@/lib/oauth";
import { reloadKeepingMatch } from "@/lib/matchAtRisk";

/* ─────────────────────── Types ─────────────────────── */

interface AuthPageProps {
  initialMode?: "login" | "register";
  isModal?: boolean;
  onSuccess?: () => void;
  onClose?: () => void;
}

/* ─────────────────────── Component ─────────────────────── */

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = "login",
  isModal = false,
  onSuccess,
  onClose,
}) => {
  const {
    login,
    register,
    loginWithGoogle,
    loginWithGitHub,
    isSubmitting,
    error: serverError,
    clearError,
    closeAuth,
  } = useAuth();

  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [socialLoading, setSocialLoading] = useState<
    "google" | "github" | null
  >(null);
  const [clientErrors, setClientErrors] = useState<{
    username?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  // Apart from successMessage, which turns the submit button into a check
  const [notice, setNotice] = useState<string | null>(null);
  // Set on leaving the reset form, so focus returns to the link that opened it
  const [leftReset, setLeftReset] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const shownError = serverError || googleError;

  /* Sync when parent changes initialMode */
  const [prevInitialMode, setPrevInitialMode] = useState(initialMode);
  if (initialMode !== prevInitialMode) {
    setPrevInitialMode(initialMode);
    setMode(initialMode);
    setClientErrors({});
  }
  const isUsernameValid = username.length > 0 && !validateUsername(username);
  const isConfirmValid =
    mode === "register" &&
    confirmPassword.length > 0 &&
    confirmPassword === password;

  const anyLoading = isSubmitting || socialLoading !== null;

  /* ── Handlers ── */
  const handleModeSwitch = (newMode: "login" | "register") => {
    setMode(newMode);
    clearError();
    setGoogleError(null);
    setClientErrors({});
    setSuccessMessage(null);
    // The hash opens the auth dialog, so on the full page it would cover the form
    if (isModal) window.location.hash = `#${newMode}`;
  };

  const validateForm = (): boolean => {
    const errors: {
      username?: string;
      password?: string;
      confirmPassword?: string;
    } = {};
    const userErr = validateUsername(username);
    if (userErr) errors.username = userErr;
    // Signing in applies no rules: older, shorter passwords still work
    const passErr = mode === "register" ? newPasswordProblem(password, username) : password ? null : "Password is required.";
    if (passErr) errors.password = passErr;
    if (mode === "register") {
      if (!confirmPassword)
        errors.confirmPassword = "Please confirm your password.";
      else if (password !== confirmPassword)
        errors.confirmPassword = "Passwords do not match.";
    }
    setClientErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    setGoogleError(null);
    setSuccessMessage(null);
    setNotice(null);
    if (!validateForm()) return;
    if (mode === "login") {
      const ok = await login(username, password);
      if (ok) {
        setSuccessMessage(`Welcome back, ${username}!`);
        setTimeout(() => {
          onSuccess?.();
          onClose?.();
        }, 600);
      }
    } else {
      const ok = await register(username, password);
      if (ok) {
        setSuccessMessage(`Account created. Welcome, ${username}!`);
        setTimeout(() => {
          onSuccess?.();
          onClose?.();
        }, 700);
      }
    }
  };

  // A server error takes precedence in the alert, so an old one would hide what Google just said
  const handleGoogleError = (message: string | null) => {
    clearError();
    setGoogleError(message);
  };

  const handleGoogleAccessToken = async (accessToken: string) => {
    clearError();
    setSuccessMessage(null);
    setSocialLoading("google");
    try {
      const ok = await loginWithGoogle({ access_token: accessToken });
      if (ok) {
        setSuccessMessage("Signed in with Google!");
        setTimeout(() => {
          onSuccess?.();
          onClose?.();
        }, 600);
      }
    } finally {
      setSocialLoading(null);
    }
  };

  const handleGitHubLogin = async () => {
    clearError();
    setGoogleError(null);
    setSuccessMessage(null);
    setSocialLoading("github");
    try {
      const githubClientId = import.meta.env.VITE_GITHUB_CLIENT_ID;
      if (
        githubClientId &&
        githubClientId.trim() &&
        githubClientId !== "your-github-client-id"
      ) {
        const state = newOAuthState();
        sessionStorage.setItem("synapse_oauth_state", state);
        window.location.href = githubAuthorizeUrl(githubClientId, window.location.origin, state);
        return;
      }

      const ok = await loginWithGitHub();
      if (ok) {
        setSuccessMessage("Signed in with GitHub!");
        setTimeout(() => {
          onSuccess?.();
          onClose?.();
        }, 600);
      }
    } finally {
      setSocialLoading(null);
    }
  };

  const handleExit = () => {
    if (onClose) onClose();
    else closeAuth();
  };

  /* ─────────────── Render ─────────────── */
  const Heading = isModal ? "h2" : "h1";

  if (resetting) {
    return (
      <ResetPasswordForm
        Heading={Heading}
        initialUsername={username}
        onDone={(message) => {
          setResetting(false);
          setLeftReset(true);
          setPassword("");
          setNotice(message);
        }}
      />
    );
  }

  return (
    <div>
      {/* Only when rendered as a page: the dialog has its own close button */}
      {!isModal && (
        <button type="button" onClick={handleExit} className="btn btn-ghost -ml-4 mb-6">
          <ArrowLeft className="w-5 h-5" />
          Back to games
        </button>
      )}

      <Heading id="auth-title" className="type-title anim-stretch mb-3">
        {mode === "login" ? "Sign in" : "Create account"}
      </Heading>

      <Tabs
        label="Sign in or create account"
        panelId="auth-panel"
        tabs={[
          { id: "login", label: "Sign in" },
          { id: "register", label: "Create account" },
        ]}
        value={mode}
        onChange={handleModeSwitch}
        className="mb-6"
      />

      <div id="auth-panel" tabIndex={-1} role="tabpanel" aria-label={mode === "login" ? "Sign in" : "Create account"}>
        {(successMessage || notice) && (
          <p role="status" className="type-ui mb-4 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {successMessage || notice}
          </p>
        )}

        {shownError && (
          <div
            key={shownError}
            className="anim-shake type-ui mb-4 pl-3 border-l-[3px] border-destructive text-destructive flex items-center justify-between gap-2"
          >
            <div>
              <div role="alert">
                <p>{shownError}</p>
                {shownError === BLOCKED_SIGN_IN && <p className="type-caption mt-1.5">{BLOCKED_SIGN_IN_HELP}</p>}
              </div>
              {shownError === BLOCKED_SIGN_IN && (
                <button type="button" onClick={() => reloadKeepingMatch((q) => window.confirm(q), () => window.location.reload())} className="btn btn-secondary mt-2">
                  Refresh page
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                clearError();
                setGoogleError(null);
                setClientErrors({});
                // This button is about to go; keep the keyboard where it was
                document.getElementById("auth-panel")?.focus();
              }}
              aria-label="Dismiss error"
              className="btn btn-ghost btn-icon"
            >
              <X />
            </button>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <GoogleButton
            onAccessTokenSuccess={handleGoogleAccessToken}
            onError={handleGoogleError}
            isLoading={socialLoading === "google"}
            disabled={anyLoading && socialLoading !== "google"}
          />
          <GitHubButton
            onClick={handleGitHubLogin}
            isLoading={socialLoading === "github"}
            disabled={anyLoading && socialLoading !== "github"}
          />
        </div>

        <div className="my-4 flex items-center gap-3 type-caption">
          <span className="flex-1 border-t" />
          or
          <span className="flex-1 border-t" />
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <div>
            <label htmlFor="auth-username" className="type-ui block mb-1.5">
              Username
            </label>
            <div className="relative">
              <input
                id="auth-username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                data-autofocus
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (clientErrors.username)
                    setClientErrors((p) => ({ ...p, username: undefined }));
                }}
                maxLength={32}
                className="field pr-12"
                disabled={anyLoading}
                aria-invalid={!!clientErrors.username}
                aria-describedby={clientErrors.username ? "username-error" : undefined}
              />
              {isUsernameValid && (
                <Check
                  className="w-5 h-5 text-soft absolute right-3.5 top-3.5 pointer-events-none"
                  aria-hidden="true"
                />
              )}
            </div>
            <FieldError id="username-error" text={clientErrors.username} />
          </div>

          <div>
            <label htmlFor="auth-password" className="type-ui block mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (clientErrors.password)
                    setClientErrors((p) => ({ ...p, password: undefined }));
                }}
                className="field pr-12"
                disabled={anyLoading}
                aria-invalid={!!clientErrors.password}
                aria-describedby={clientErrors.password ? "password-error" : mode === "register" ? "password-hint" : undefined}
              />
              <RevealButton shown={showPassword} onToggle={() => setShowPassword((s) => !s)} />
            </div>
            <FieldError id="password-error" text={clientErrors.password} />
            {mode === "register" ? (
              !clientErrors.password && <p id="password-hint" className="type-caption mt-1.5">{PASSWORD_HINT}</p>
            ) : (
              <button
                type="button"
                autoFocus={leftReset}
                onClick={() => {
                  clearError();
                  setGoogleError(null);
                  setClientErrors({});
                  setSuccessMessage(null);
                  setResetting(true);
                }}
                disabled={anyLoading}
                className="btn btn-ghost -ml-4 mt-1"
              >
                Forgot password?
              </button>
            )}
          </div>

          <AnimatePresence initial={false}>
          {mode === "register" && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: DUR.base / 1000 }}
              className="overflow-hidden"
            >
              <label htmlFor="auth-confirm-password" className="type-ui block mb-1.5">
                Confirm password
              </label>
              <div className="relative">
                <input
                  id="auth-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (clientErrors.confirmPassword)
                      setClientErrors((p) => ({ ...p, confirmPassword: undefined }));
                  }}
                  className="field pr-20"
                  disabled={anyLoading}
                  aria-invalid={!!clientErrors.confirmPassword}
                  aria-describedby={clientErrors.confirmPassword ? "confirm-error" : undefined}
                />
                {isConfirmValid && (
                  <Check
                    className="w-5 h-5 text-soft absolute right-13 top-3.5 pointer-events-none"
                    aria-hidden="true"
                  />
                )}
                <RevealButton
                  shown={showConfirmPassword}
                  onToggle={() => setShowConfirmPassword((s) => !s)}
                />
              </div>
              <FieldError id="confirm-error" text={clientErrors.confirmPassword} />
            </motion.div>
          )}
          </AnimatePresence>

          <button
            type="submit"
            id="auth-submit-btn"
            disabled={anyLoading}
            aria-busy={isSubmitting}
            className="btn btn-primary btn-lg w-full mt-2"
          >
            {/* Full width, so swapping label, spinner and check never moves anything */}
            {successMessage ? (
              <Check className="w-6 h-6 anim-land" />
            ) : isSubmitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                {mode === "login" ? "Signing in…" : "Creating account…"}
              </>
            ) : mode === "login" ? (
              "Sign in"
            ) : (
              "Create account"
            )}
          </button>

          {mode === "register" && (
            <p className="type-caption text-center">
              You can add a profile picture later in your profile.
            </p>
          )}
        </form>

        {!isModal && (
          <button type="button" onClick={handleExit} className="btn btn-ghost w-full mt-2">
            Continue as guest
          </button>
        )}
      </div>
    </div>
  );
};
