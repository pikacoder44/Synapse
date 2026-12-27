import type { AuthResponse, GoogleAuthPayload, GitHubAuthPayload, LoginPayload, RegisterPayload, User } from "../types/auth";

import { apiFetch } from "./apiConfig";

export class AuthApiError extends Error {
  status: number;
  constructor(message: string, status: number = 400) {
    super(message);
    this.name = "AuthApiError";
    this.status = status;
  }
}

async function handleResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errorMsg = 
      data?.error || 
      data?.message || 
      data?.msg || 
      (res.status === 401 ? "Invalid credentials." : "An unexpected error occurred.");
    throw new AuthApiError(errorMsg, res.status);
  }
  return data as T;
}

export async function loginUser(payload: LoginPayload): Promise<AuthResponse> {
  const res = await apiFetch(`/api/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      username: payload.username.trim(),
      password: payload.password,
    }),
  });
  return handleResponse<AuthResponse>(res);
}

export async function registerUser(payload: RegisterPayload): Promise<AuthResponse> {
  const res = await apiFetch(`/api/auth/register`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      username: payload.username.trim(),
      password: payload.password,
      ...(payload.email ? { email: payload.email.trim() } : {}),
    }),
  });
  return handleResponse<AuthResponse>(res);
}

export async function googleLogin(payload: GoogleAuthPayload): Promise<AuthResponse> {
  const res = await apiFetch(`/api/auth/google`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return handleResponse<AuthResponse>(res);
}

export async function githubLogin(payload: GitHubAuthPayload = {}): Promise<AuthResponse> {
  const res = await apiFetch(`/api/auth/github`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return handleResponse<AuthResponse>(res);
}

export async function getMe(): Promise<User> {
  const res = await apiFetch(`/api/auth/me`);
  const data = await handleResponse<{ user: User }>(res);
  return data.user;
}

/** Trades a token stored by an earlier version for the session cookie. */
export async function upgradeSession(legacyToken: string): Promise<User> {
  const res = await apiFetch(`/api/auth/session`, {
    method: "POST",
    headers: { Authorization: `Bearer ${legacyToken}` },
  });
  const data = await handleResponse<{ user: User }>(res);
  return data.user;
}

export async function logoutUser(): Promise<void> {
  const res = await apiFetch(`/api/auth/logout`, { method: "POST" });
  if (!res.ok) throw new Error(`Sign out failed (${res.status})`);
}

export interface ProfileUpdate {
  user: User;
  /** What became of the picture that was replaced. */
  avatarCleanup: "none" | "deleted" | "kept" | "failed";
}

export async function updateUserProfile(
  payload: { name?: string | null; avatarUrl?: string | null; profilePicture?: string | null; previousAvatarUrl?: string | null }
): Promise<ProfileUpdate> {
  const res = await apiFetch(`/api/auth/profile`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  return handleResponse<ProfileUpdate>(res);
}

/**
 * Client-side validation matching backend server rules:
 * - username: 1–32 characters, alphanumeric, underscores, hyphens only
 * - password: minimum 4 characters
 */
export function validateUsername(username: string): string | null {
  const clean = username.trim();
  if (!clean) return "Username is required.";
  if (clean.length > 32) return "Username must be 32 characters or fewer.";
  if (!/^[a-zA-Z0-9_-]+$/.test(clean)) {
    return "Username may only contain letters, numbers, underscores, and hyphens.";
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password) return "Password is required.";
  if (password.length < 4) return "Password must be at least 4 characters.";
  return null;
}
