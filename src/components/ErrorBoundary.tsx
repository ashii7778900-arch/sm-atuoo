import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected application error.',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('App ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendlyHint = 'Kuch technical masla aa gaya hai. App ko restart karein.';
      if (this.state.message.includes('permission-denied') || this.state.message.includes('Missing or insufficient permissions')) {
        friendlyHint = 'Cloud sync permission verify karein ya dubara login karein.';
      }
      return (
        <div className="flex min-h-[100dvh] items-center justify-center bg-slate-950 p-6 text-slate-100">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-base font-bold text-white">SM AUTOMATIONS</h1>
                <p className="text-xs text-slate-400">{friendlyHint}</p>
              </div>
            </div>
            <p className="mt-4 rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-300 break-words">
              {this.state.message.slice(0, 260)}
            </p>
            <button
              type="button"
              onClick={async () => {
                try {
                  if ('caches' in window) {
                    const keys = await window.caches.keys();
                    await Promise.all(
                      keys
                        .filter((k) => !k.includes('device_vault'))
                        .map((k) => window.caches.delete(k).catch(() => false))
                    );
                  }
                  if ('serviceWorker' in navigator) {
                    const regs = await navigator.serviceWorker.getRegistrations();
                    await Promise.all(regs.map((r) => r.update().catch(() => undefined)));
                  }
                } catch {
                  // ignore cache cleanup error
                }
                window.location.reload();
              }}
              className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-teal-600 text-sm font-semibold text-white hover:bg-teal-500"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Restart App</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
