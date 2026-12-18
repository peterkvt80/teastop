import React from 'react';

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
      message: error.message || 'Unknown error',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh w-full flex items-center justify-center bg-[#111111] p-2">
          <div className="ttx-screen">
            <div className="ttx-grid p-4 flex flex-col justify-between">
              <div>
                <div className="fg-white bg-red px-2 py-1 mb-4">
                  TELETEXT ERROR - RECOVERY MODE
                </div>
                <p className="fg-yellow mb-3">
                  A DATABASE OR PERMISSION ERROR OCCURRED:
                </p>
                <p className="fg-white break-all">
                  {this.state.message.slice(0, 240)}
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => {
                    this.setState({ hasError: false, message: '' });
                    window.location.hash = '100';
                  }}
                  className="bg-green fg-blue px-4 py-1 cursor-pointer"
                >
                  RETURN TO P100 INDEX
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
