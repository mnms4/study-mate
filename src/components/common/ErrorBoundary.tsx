import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorFallback } from './ErrorFallback';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Study Mate UI error:', error, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.error) {
      return <ErrorFallback detail={this.state.error.message} />;
    }
    return this.props.children;
  }
}
