import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected workspace sync error',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="fixed inset-0 h-dvh w-full flex items-center justify-center p-6 text-center"
          style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
        >
          <div
            className="max-w-md w-full p-5 rounded-lg border flex flex-col gap-3"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
          >
            <h2 className="text-sm font-bold">Workspace Sync Notice</h2>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              A cloud sync error occurred. Your local workspace settings remain intact.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-9 px-4 rounded text-xs font-semibold text-white self-center"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
