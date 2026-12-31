import React, { Component } from 'react';
import { Alert, Button, Typography, Space } from 'antd';
import { ExclamationCircleOutlined, ReloadOutlined } from '@ant-design/icons';
const {
  Title,
  Text,
  Paragraph
} = Typography;

/**
 * Error Boundary Component
 * Catches JavaScript errors in child components and displays fallback UI
 */
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null
    };
  }
  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      error
    };
  }
  componentDidCatch(error, errorInfo) {
    this.setState({
      errorInfo
    });

    // Log error to console in development
    if (process.env.NODE_ENV === 'development') {
      console.error('ErrorBoundary caught:', error, errorInfo);
    }

    // Could also log to error reporting service here
    // logErrorToService(error, errorInfo);
  }
  handleReload = () => {
    window.location.reload();
  };
  handleRetry = () => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null
    });
  };
  render() {
    if (this.state.hasError) {
      const {
        fallback,
        showDetails
      } = this.props;

      // Custom fallback UI
      if (fallback) {
        return fallback(this.state.error, this.handleRetry);
      }

      // Default fallback UI
      return <div style={{
        padding: '40px',
        textAlign: 'center',
        background: '#fff',
        borderRadius: '8px',
        border: '1px solid #f0f0f0',
        margin: '20px'
      }}>
                    <ExclamationCircleOutlined style={{
          fontSize: '48px',
          color: '#ff4d4f',
          marginBottom: '16px'
        }} />
                    <Title level={4}>{t("auto.something_went_wrong")}</Title>
                    <Paragraph type="secondary">{t("auto.we_re_sorry_but_something_unex")}</Paragraph>

                    {showDetails && this.state.error && <Alert type="error" title={t("auto.error_details")} description={<pre style={{
          textAlign: 'left',
          fontSize: '12px',
          maxHeight: '200px',
          overflow: 'auto',
          whiteSpace: 'pre-wrap'
        }}>
                                    {this.state.error.toString()}
                                    {this.state.errorInfo?.componentStack}
                                </pre>} style={{
          marginTop: '16px',
          marginBottom: '16px'
        }} />}

                    <Space>
                        <Button type="primary" onClick={this.handleRetry} icon={<ReloadOutlined />}>{t("auto.try_again")}</Button>
                        <Button onClick={this.handleReload}>{t("auto.reload_page")}</Button>
                    </Space>
                </div>;
    }
    return this.props.children;
  }
}

/**
 * Higher-order component for wrapping components with error boundary
 */
export const withErrorBoundary = (WrappedComponent, options = {}) => {
  return function WithErrorBoundary(props) {
    return <ErrorBoundary {...options}>
                <WrappedComponent {...props} />
            </ErrorBoundary>;
  };
};

/**
 * Compact inline error boundary for smaller sections
 */
export class InlineErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false
    };
  }
  static getDerivedStateFromError() {
    return {
      hasError: true
    };
  }
  render() {
    if (this.state.hasError) {
      return <Alert type="error" title={this.props.message || "Failed to load this section"} showIcon action={<Button size="small" onClick={() => this.setState({
        hasError: false
      })}>{t("auto.retry")}</Button>} />;
    }
    return this.props.children;
  }
}
export default ErrorBoundary;