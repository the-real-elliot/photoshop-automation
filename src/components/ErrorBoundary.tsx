import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error): void {
    console.error('StudioFlow boundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0B0D] text-[#F2EDE4] flex items-center justify-center p-8">
          <div className="max-w-lg w-full border border-[#26262D] bg-[#141418] p-8">
            <h1 className="font-display text-3xl text-[#F2EDE4] mb-3">Studio Workspace Recovery</h1>
            <p className="text-sm text-[#B8B0A2] mb-6 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#C9A96E] text-[#0B0B0D] text-sm font-semibold hover:bg-[#D8BC87] transition-colors"
            >
              Reload Studio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
