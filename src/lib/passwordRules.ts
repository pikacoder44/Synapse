/** Rules for a NEW password, the same as passwordProblem in server/src/validate.ts. Sign-in never applies them. */
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_BYTES = 72;
export const PASSWORD_HINT = `At least ${MIN_PASSWORD_LENGTH} characters.`;

const COMMON_PASSWORDS = new Set([
  "password1234", "password12345", "password123456", "passwordpassword", "password123!",
  "123456789012", "1234567890123", "123456123456", "123123123123", "1q2w3e4r5t6y",
  "qwertyuiop12", "qwertyuiop123", "qwerty123456", "qwertyqwerty", "asdfghjkl123",
  "iloveyou1234", "iloveyou12345", "welcome12345", "admin1234567", "administrator",
  "letmein12345", "changeme1234", "football1234", "baseball1234", "sunshine1234",
  "trustno11234", "abc123456789", "abcdefghijkl", "synapse12345", "scaleguess123",
]);

export function newPasswordProblem(password: string, username: string): string | null {
  if ([...password].length < MIN_PASSWORD_LENGTH) return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) return "Password is too long. Use a shorter one.";
  const lower = password.toLowerCase();
  if (lower === username.trim().toLowerCase()) return "Password cannot be your username.";
  if (COMMON_PASSWORDS.has(lower) || /^(.)\1+$/u.test(password)) return "This password is too common.";
  return null;
}
