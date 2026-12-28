import React from "react";
import { X } from "lucide-react";
import { Dialog } from "../common/Dialog";
import { Logo } from "../common/Logo";
import { useAuth } from "../../context/AuthContext";
import { lazy, Suspense } from "react";

const AuthPage = lazy(() => import("./AuthPage").then((m) => ({ default: m.AuthPage })));

/** The auth form in a dialog. Close button, Escape and the backdrop all dismiss it. */
export const AuthModal: React.FC = () => {
  const { authView, closeAuth } = useAuth();

  return (
    <Dialog
      open={authView !== "none"}
      onClose={closeAuth}
      labelledBy="auth-title"
      className="w-[min(calc(100vw-32px),420px)]"
    >
      <button
        type="button"
        onClick={closeAuth}
        aria-label="Close"
        className="btn btn-ghost btn-icon absolute top-4 right-4 z-30"
      >
        <X />
      </button>
      <div className="min-h-0 overflow-y-auto p-6">
        <Logo className="h-6 w-auto mt-2 mb-8" />
        <Suspense fallback={<div className="skeleton m-6 h-96" />}>
        <AuthPage
          initialMode={authView === "register" ? "register" : "login"}
          isModal={true}
          onClose={closeAuth}
          onSuccess={closeAuth}
        />
      </Suspense>
      </div>
    </Dialog>
  );
};
