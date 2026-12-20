import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  silent?: boolean;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Keep UI resilient even if WebGL or a sub-component fails
  }

  render() {
    if (this.state.hasError) {
      if (this.props.silent) {
        return null;
      }
      return (
        <div className="mx-auto my-12 max-w-lg rounded-2xl border border-[#4A749C]/30 bg-white/90 p-6 text-center shadow-sm backdrop-blur-md">
          <h2 className="text-base font-bold text-slate-900">Something went wrong displaying this view</h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Please refresh the page to continue checking your winter train journey.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-xl bg-[#0369A1] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0284C7]"
          >
            Refresh Kohra
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
