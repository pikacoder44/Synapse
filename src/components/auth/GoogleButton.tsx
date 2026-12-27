import React, { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
import { GoogleLogin, useGoogleLogin } from "@react-oauth/google";

interface GoogleButtonProps {
  onCredentialSuccess: (credential: string) => void;
  onAccessTokenSuccess?: (token: string) => void;
  onError?: (errorMsg: string) => void;
  isLoading?: boolean;
  disabled?: boolean;
  label?: string;
  className?: string;
}

export const GoogleButton: React.FC<GoogleButtonProps> = ({
  onCredentialSuccess,
  onAccessTokenSuccess,
  onError,
  isLoading = false,
  disabled = false,
  label = "Continue with Google",
  className = "",
}) => {
  const loginWithOAuth = useGoogleLogin({
    onSuccess: (tokenResponse) => {
      if (tokenResponse.access_token) {
        onAccessTokenSuccess?.(tokenResponse.access_token);
      }
    },
    onError: (err) => {
      console.warn("Google popup error:", err);
      onError?.(err.error_description || "Google sign-in was cancelled or encountered an error.");
    },
  });

  // Google's invisible button is for pointers only: keyboard users get the styled button below
  const overlay = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = overlay.current;
    if (!el) return;
    const skip = () => el.querySelectorAll("iframe, [role=button]").forEach((n) => n.setAttribute("tabindex", "-1"));
    const observer = new MutationObserver(skip);
    observer.observe(el, { childList: true, subtree: true });
    skip();
    return () => observer.disconnect();
  }, [disabled, isLoading]);

  const handleClick = () => {
    if (disabled || isLoading) return;
    try {
      loginWithOAuth();
    } catch (e) {
      console.error("Failed to trigger Google login popup:", e);
      onError?.("Could not open Google sign-in window. Please check your browser popup settings.");
    }
  };

  return (
    <div className={`group relative w-full h-12 overflow-hidden rounded-md focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring ${className}`}>
      {/* Official Google Identity Services Overlay for ID Token (credential) */}
      {!disabled && !isLoading && (
        <div
          ref={overlay}
          className="absolute inset-0 z-20 opacity-0 cursor-pointer overflow-hidden flex items-center justify-center pointer-events-auto"
          aria-hidden="true"
        >
          <div className="scale-150 origin-center">
            <GoogleLogin
              onSuccess={(credentialResponse) => {
                if (credentialResponse.credential) {
                  onCredentialSuccess(credentialResponse.credential);
                } else {
                  onError?.("No Google credential received.");
                }
              }}
              onError={() => {
                onError?.("Google sign-in was cancelled or encountered an error.");
              }}
              useOneTap={false}
              theme="outline"
              size="large"
              width="280"
            />
          </div>
        </div>
      )}

      {/* Styled visible button */}
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled || isLoading}
        aria-busy={isLoading}
        className="btn btn-secondary btn-lg max-sm:px-2 max-sm:text-[15px] w-full group-hover:bg-accent focus-visible:outline-none"
      >
        {isLoading ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          /* Official Google 4-Color SVG Icon */
          <svg
            className="w-5 h-5 shrink-0"
            aria-hidden="true"
            viewBox="0 0 24 24"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              fill="#4285F4"
            />
            <path
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              fill="#34A853"
            />
            <path
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              fill="#FBBC05"
            />
            <path
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              fill="#EA4335"
            />
          </svg>
        )}

        {isLoading ? "Connecting…" : label}
      </button>
    </div>
  );
};
