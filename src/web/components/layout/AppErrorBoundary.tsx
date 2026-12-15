import { Button } from "@web/components/ui/Button";
import { Component, type ErrorInfo, type ReactNode } from "react";

/**
 * Catches a render error anywhere below, so a crash shows a way back instead of a blank page
 * (without a boundary React unmounts the whole root). Reload starts the app again.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("App crashed:", error, info.componentStack);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="flex min-h-svh flex-col items-center justify-center gap-4 px-page text-center">
        <p className="font-semibold text-lg" role="alert">
          Something went wrong.
        </p>
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </main>
    );
  }
}
