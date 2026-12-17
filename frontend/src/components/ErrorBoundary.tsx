import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: ''
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering error occurred.'
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[GreenSetu ErrorBoundary]', error, info.componentStack);
  }

  handleRecover = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary-shell">
          <div className="card error-boundary-card">
            <AlertTriangle size={34} color="#f59e0b" />
            <h2>Something went off-track</h2>
            <p>{this.state.errorMessage}</p>
            <button type="button" className="btn-primary" onClick={this.handleRecover}>
              <RotateCcw size={16} />
              <span>Reload Workspace Safely</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
