import React from 'react';
import { Result, Button } from 'antd';
import { useLocalization } from '../context/LocalizationContext';

class ErrorBoundaryClass extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      error: null
    };
  }
  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      error
    };
  }
  componentDidCatch(error, info) {
    try {
      console.error('Route error', {
        error: error?.message,
        stack: error?.stack,
        info
      });
    } catch (_) { }
  }
  render() {
    if (this.state.hasError) {
      const { t } = this.props;
      return <Result status="error" title={t("auto.something_went_wrong")} subTitle={this.state.error?.message || 'An unexpected error occurred.'} extra={[<Button key="retry" type="primary" onClick={() => this.setState({
        hasError: false,
        error: null
      })}>{t("auto.retry")}</Button>]} />;
    }
    return this.props.children;
  }
}

export default function ErrorBoundary(props) {
  const { t } = useLocalization();
  return <ErrorBoundaryClass t={t} {...props} />;
}