import { Component, type ErrorInfo, type ReactNode } from 'react';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  declare props: Readonly<AppErrorBoundaryProps>;

  public state: AppErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || String(error || 'Unexpected error'),
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[AppErrorBoundary] Uncaught UI error:', error, info?.componentStack);
    const msg = String(error?.message || '').toLowerCase();
    const isDynamicImportError =
      msg.includes('failed to fetch dynamically imported module') ||
      msg.includes('importing a module script failed') ||
      msg.includes('loading chunk') ||
      msg.includes('outdated optimize dep');

    if (isDynamicImportError && typeof window !== 'undefined') {
      try {
        const key = 'eduspin_boundary_chunk_reload_ts';
        const lastReload = Number(sessionStorage.getItem(key) || '0');
        if (Date.now() - lastReload > 10000) {
          sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
        }
      } catch {
        // Ignore storage restrictions
      }
    }
  }

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-900 p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-lg p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto text-xl font-bold">
            !
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-slate-900">
              មានបញ្ហាក្នុងការបង្ហាញកម្មវិធី
            </h1>
            <p className="text-sm text-slate-600">
              Something went wrong while rendering EduSpin Pro. Please reload the page to recover.
            </p>
          </div>
          {this.state.errorMessage && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-2 break-words text-left font-mono">
              {this.state.errorMessage}
            </div>
          )}
          <button
            type="button"
            onClick={this.handleReload}
            className="w-full py-2.5 px-4 rounded-xl bg-[#255484] hover:bg-[#1E6B7B] text-white font-semibold text-sm transition-colors cursor-pointer"
          >
            ផ្ទុកឡើងវិញ (Reload App)
          </button>
        </div>
      </div>
    );
  }
}

export default AppErrorBoundary;
