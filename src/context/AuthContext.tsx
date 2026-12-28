import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from "react";
import type { GoogleAuthPayload, GitHubAuthPayload, User } from "../types/auth";
import {
  loginUser,
  registerUser,
  googleLogin,
  githubLogin,
  getMe,
  logoutUser,
  upgradeSession,
  updateUserProfile,
  type ProfileUpdate,
  AuthApiError,
} from "../lib/authApi";

import { UNAUTHORIZED_EVENT } from "../lib/apiConfig";
import { readOAuthReturn } from "../lib/oauth";
import { entry, pushEntry } from "../lib/scrollPlaces";

/** Earlier versions kept the token here. It is exchanged for the cookie once, then removed. */
const LEGACY_TOKEN_KEY = "scaleguess_auth_token";
/** Remembers only that a session cookie was set, so guests make no request on load. */
const SIGNED_IN_KEY = "synapse_signed_in";
/** The token itself is in an HttpOnly cookie that scripts cannot read. */
const cookieSession = (u: User) => `cookie:${u.id}`;

let upgrading: Promise<User> | null = null;
/**
 * One exchange per page load. If another tab got there first the old token is already retired,
 * and the cookie it set answers instead.
 */
const moveToCookie = (legacy: string) =>
  (upgrading ??= upgradeSession(legacy).catch((err) => {
    if (err instanceof AuthApiError && err.status === 401) return getMe();
    throw err;
  }));

const stored = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the cookie still keeps the session
  }
};

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  /** A session is being restored. False from the start for guests. */
  isLoading: boolean;
  isSubmitting: boolean;
  error: string | null;
  authView: "none" | "login" | "register";
  isProfileOpen: boolean;
  openLogin: () => void;
  openRegister: () => void;
  closeAuth: () => void;
  openProfile: () => void;
  closeProfile: () => void;
  setAuthView: (view: "none" | "login" | "register") => void;
  clearError: () => void;
  login: (username: string, password: string) => Promise<boolean>;
  register: (username: string, password: string) => Promise<boolean>;
  loginWithGoogle: (payload?: GoogleAuthPayload) => Promise<boolean>;
  loginWithGitHub: (payload?: GitHubAuthPayload) => Promise<boolean>;
  updateProfile: (payload: {
    name?: string | null;
    avatarUrl?: string | null;
    profilePicture?: string | null;
    previousAvatarUrl?: string | null;
  }, onFail?: (status?: number) => void) => Promise<ProfileUpdate | null>;
  logout: () => void;
  signOutFailed: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => stored(SIGNED_IN_KEY) !== null || stored(LEGACY_TOKEN_KEY) !== null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [authView, setAuthView] = useState<"none" | "login" | "register">("none");
  const [isProfileOpen, setIsProfileOpen] = useState<boolean>(false);

  const goingBack = useRef(false);
  const closeAuth = useCallback(() => {
    setError(null);
    setAuthView("none");
    if (goingBack.current || (window.location.hash !== "#login" && window.location.hash !== "#register")) return;
    if (entry().dialog) {
      // Leaves no dead entry behind, so the next Back goes to the previous page
      goingBack.current = true;
      history.back();
    } else {
      history.replaceState(history.state, "", window.location.pathname + window.location.search);
    }
  }, []);

  const clearError = useCallback(() => setError(null), []);

  const persistSession = useCallback((newUser: User) => {
    store(SIGNED_IN_KEY, "1");
    setToken(cookieSession(newUser));
    setUser(newUser);
    setError(null);
    closeAuth();
  }, [closeAuth]);

  const clearSession = useCallback(() => {
    store(SIGNED_IN_KEY, null);
    store(LEGACY_TOKEN_KEY, null);
    setToken(null);
    setUser(null);
  }, []);

  // The server said the session ended
  useEffect(() => {
    window.addEventListener(UNAUTHORIZED_EVENT, clearSession);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, clearSession);
  }, [clearSession]);

  // On mount: restore the session
  useEffect(() => {
    let isMounted = true;

    async function restoreSession() {
      const legacy = stored(LEGACY_TOKEN_KEY);
      const hasCookie = stored(SIGNED_IN_KEY) !== null;
      // A cookie may exist even when storage is empty, but then there is nothing to lose by asking once
      try {
        if (legacy) {
          const currentUser = await moveToCookie(legacy);
          store(LEGACY_TOKEN_KEY, null);
          if (isMounted) persistSession(currentUser);
        } else if (hasCookie) {
          const currentUser = await getMe();
          if (isMounted) {
            setUser(currentUser);
            setToken(cookieSession(currentUser));
          }
        }
      } catch (err) {
        // Only a refusal ends the session; a network or server fault is retried on the next load
        if (err instanceof AuthApiError && err.status === 401) clearSession();
        console.warn("Session restore failed:", err);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    restoreSession();

    // Back from GitHub: a code to exchange, or why there is none
    try {
      const back = readOAuthReturn(window.location.search, sessionStorage.getItem("synapse_oauth_state"));
      if (back) {
        sessionStorage.removeItem("synapse_oauth_state");
        window.history.replaceState(history.state, "", window.location.pathname + window.location.hash);
        // The player lands on a fresh page, so a failure opens the sign-in dialog to say so
        const fail = (message: string) => {
          setError(message);
          setAuthView("login");
        };
        if ("code" in back) {
          githubLogin({ code: back.code })
            .then((res) => persistSession(res.user))
            .catch((err: unknown) => {
              fail(err instanceof AuthApiError ? err.message : "GitHub sign-in did not finish. Try again.");
            });
        } else if (back.message) {
          fail(back.message);
        }
      }
    } catch {
      // Storage blocked: no sign-in could have been started
    }

    return () => {
      isMounted = false;
    };
  }, [persistSession, clearSession]);

  // Listen for hash-based navigation (#login or #register)
  useEffect(() => {
    function handleHashChange() {
      const hash = window.location.hash.toLowerCase();
      if (hash === "#login") {
        setAuthView("login");
      } else if (hash === "#register") {
        setAuthView("register");
      }
    }
    // Back closes the dialog, forward opens it again
    function onHashChange() {
      goingBack.current = false;
      if (window.location.hash === "") setAuthView("none");
      else handleHashChange();
    }

    handleHashChange();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const openLogin = useCallback(() => {
    setError(null);
    setAuthView("login");
    if (!window.location.hash) pushEntry("#login", { dialog: true });
  }, []);

  const openRegister = useCallback(() => {
    setError(null);
    setAuthView("register");
    if (!window.location.hash) pushEntry("#register", { dialog: true });
  }, []);


  const login = async (username: string, password: string): Promise<boolean> => {
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await loginUser({ username, password });
      persistSession(res.user);
      return true;
    } catch (err: unknown) {
      const message = err instanceof AuthApiError ? err.message : "Failed to log in. Please try again.";
      setError(message);
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const register = async (username: string, password: string): Promise<boolean> => {
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await registerUser({ username, password });
      persistSession(res.user);
      return true;
    } catch (err: unknown) {
      const message = err instanceof AuthApiError ? err.message : "Failed to register. Please try again.";
      setError(message);
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const loginWithGoogle = async (payload?: GoogleAuthPayload): Promise<boolean> => {
    setIsSubmitting(true);
    setError(null);
    try {
      if (!payload?.credential && !payload?.access_token) {
        throw new AuthApiError("No Google authentication credentials provided.");
      }
      const res = await googleLogin(payload);
      persistSession(res.user);
      return true;
    } catch (err: unknown) {
      const message = err instanceof AuthApiError ? err.message : "Google authentication failed. Please try again.";
      setError(message);
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const loginWithGitHub = async (payload?: GitHubAuthPayload): Promise<boolean> => {
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await githubLogin(payload ?? {});
      persistSession(res.user);
      return true;
    } catch (err: unknown) {
      const message =
        err instanceof AuthApiError
          ? err.message
          : "GitHub authentication failed. Please try again.";
      setError(message);
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const openProfile = useCallback(() => {
    setIsProfileOpen(true);
  }, []);

  const closeProfile = useCallback(() => {
    setIsProfileOpen(false);
  }, []);

  const updateProfile = async (payload: {
    name?: string | null;
    avatarUrl?: string | null;
    profilePicture?: string | null;
    previousAvatarUrl?: string | null;
  }, onFail?: (status?: number) => void): Promise<ProfileUpdate | null> => {
    if (!token) return null;
    setIsSubmitting(true);
    setError(null);
    // Show the new name and picture at once, put the old ones back if the save fails
    const previous = user;
    setUser((u) => u && ({ ...u, ...payload }) as typeof u);
    try {
      const saved = await updateUserProfile(payload);
      // A save that ends after sign-out must not bring the user back
      setUser((u) => u && saved.user);
      return saved;
    } catch (err: unknown) {
      const message =
        err instanceof AuthApiError ? err.message : "Failed to update profile settings.";
      setUser((u) => u && previous);
      setError(message);
      onFail?.(err instanceof AuthApiError ? err.status : undefined);
      return null;
    } finally {
      setIsSubmitting(false);
    }
  };

  const [signOutFailed, setSignOutFailed] = useState(false);
  const logout = useCallback(async () => {
    setSignOutFailed(false);
    try {
      await logoutUser();
    } catch (err: unknown) {
      // The cookie is still valid, so do not claim to be signed out (shared computers)
      console.warn("Sign out did not reach the server:", err);
      setSignOutFailed(true);
      return;
    }
    clearSession();
    setError(null);
    setIsProfileOpen(false);
  }, [clearSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!user && !!token,
        isLoading,
        isSubmitting,
        error,
        authView,
        isProfileOpen,
        openLogin,
        openRegister,
        closeAuth,
        openProfile,
        closeProfile,
        setAuthView,
        clearError,
        login,
        register,
        loginWithGoogle,
        loginWithGitHub,
        updateProfile,
        logout,
        signOutFailed,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
