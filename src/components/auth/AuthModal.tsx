import React, { Suspense } from "react";
import { X } from "lucide-react";
import { Dialog } from "../common/Dialog";
import { Logo } from "../common/Logo";
import { useAuth } from "../../context/AuthContext";
import { AuthPage } from "@/pages/registry";

/** The auth form in a dialog. Close button, Escape and the backdrop all dismiss it. */
export const AuthModal: React.FC = () => {
  const { authView, closeAuth } = useAuth();

  return (
    <Dialog
      open={authView !== "none"}
      onClose={closeAuth}
      labelledBy="auth-title"
      // Held at the top: the two forms differ in height, and a centred dialog would move at both ends
      className="w-[min(calc(100vw-32px),420px)] mt-[min(6svh,56px)] max-h-[calc(100svh-min(6svh,56px)-16px)]"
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
        <Suspense fallback={<div className="skeleton late h-[500px]" role="status" aria-label="Loading" />}>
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
