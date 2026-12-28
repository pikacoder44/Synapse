import { Component, type ReactNode } from "react";
import { LogoMark } from "./Logo";

/** A page chunk that fails to download must not leave a blank screen. */
export class LoadError extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-24 text-center">
        <LogoMark className="size-12" />
        <h1 className="type-title">This page did not load</h1>
        <p className="type-ui text-soft">Check your connection and try again.</p>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    );
  }
}
