import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";

interface Props {
  children: ReactNode;
  /** When this changes (e.g. the URL), the boundary resets itself. */
  resetKey?: string;
}
interface State {
  error: Error | null;
}

/** Keeps one broken page from blanking the whole app shell. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Hook for Sentry/etc. in Phase 7; console is acceptable until then.
    console.error("[ui] render error", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto mt-16 max-w-md rounded-card border border-line bg-surface p-8 text-center shadow-soft">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-danger-soft text-danger">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="font-display text-lg font-medium text-fg">Something went wrong</h2>
        <p className="mt-1 text-sm text-fg-muted">
          This page hit an unexpected problem. Your data is safe. Try again, or head back to the dashboard.
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <Button variant="secondary" onClick={() => this.setState({ error: null })}>Try again</Button>
          <Button asChild><a href="/dashboard">Go to dashboard</a></Button>
        </div>
      </div>
    );
  }
}
