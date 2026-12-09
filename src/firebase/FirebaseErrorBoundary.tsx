import React from 'react';
import { ShieldAlert } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
          <div className="max-w-md w-full p-6 rounded-2xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 space-y-4">
            <div className="flex items-center gap-2.5 text-red-700 dark:text-red-400">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h2 className="text-base font-bold">
                تعذر إتمام عملية المزامنة السحابية / Cloud Sync Error
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 font-mono break-all max-h-40 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="w-full py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
            >
              إعادة المحاولة / Retry
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
