import React from 'react';
import { Form, Input, Select, InputNumber, DatePicker, Switch, Button, Space, Card } from 'antd';
import useResponsive from '../../hooks/useResponsive';

const { TextArea } = Input;
const { Option } = Select;

const MobileOptimizedForm = ({
  form,
  onFinish,
  onFinishFailed,
  children,
  title,
  submitText = "Submit",
  cancelText = "Cancel",
  onCancel,
  loading = false,
  ...formProps
}) => {
  const { isMobile, getFormLayout, getButtonSize, getCardSize } = useResponsive();

  const formLayout = getFormLayout();
  const buttonSize = getButtonSize();
  const cardSize = getCardSize();

  // Enhanced form item props for mobile
  const getFormItemProps = (type = 'input') => {
    const baseProps = {
      style: { marginBottom: isMobile ? '16px' : '24px' }
    };

    if (isMobile) {
      baseProps.labelCol = { span: 24 };
      baseProps.wrapperCol = { span: 24 };
    }

    return baseProps;
  };

  // Enhanced input props for mobile
  const getInputProps = (type = 'input') => {
    const baseProps = {
      size: buttonSize,
      style: {
        fontSize: isMobile ? '16px' : '14px', // Prevents zoom on iOS
        minHeight: isMobile ? '44px' : 'auto'
      }
    };

    if (type === 'select') {
      baseProps.showSearch = true;
      baseProps.optionFilterProp = 'children';
      baseProps.filterOption = (input, option) =>
        option?.children?.toLowerCase().indexOf(input.toLowerCase()) >= 0;
    }

    return baseProps;
  };

  const renderFormContent = () => {
    if (React.Children.count(children) === 0) {
      return null;
    }

    // Clone children and enhance form items for mobile
    return React.Children.map(children, (child) => {
      if (React.isValidElement(child)) {
        if (child.type === Form.Item) {
          return React.cloneElement(child, {
            ...getFormItemProps(),
            ...child.props,
            children: React.Children.map(child.props.children, (inputChild) => {
              if (React.isValidElement(inputChild)) {
                // Enhance different input types
                if (inputChild.type === Input || inputChild.type === TextArea) {
                  return React.cloneElement(inputChild, {
                    ...getInputProps('input'),
                    ...inputChild.props
                  });
                }
                if (inputChild.type === Select) {
                  return React.cloneElement(inputChild, {
                    ...getInputProps('select'),
                    ...inputChild.props
                  });
                }
                if (inputChild.type === InputNumber) {
                  return React.cloneElement(inputChild, {
                    ...getInputProps('number'),
                    style: {
                      width: '100%',
                      ...getInputProps('number').style,
                      ...inputChild.props.style
                    },
                    ...inputChild.props
                  });
                }
                if (inputChild.type === DatePicker) {
                  return React.cloneElement(inputChild, {
                    ...getInputProps('date'),
                    style: {
                      width: '100%',
                      ...getInputProps('date').style,
                      ...inputChild.props.style
                    },
                    ...inputChild.props
                  });
                }
                if (inputChild.type === Switch) {
                  return React.cloneElement(inputChild, {
                    size: isMobile ? 'default' : 'small',
                    ...inputChild.props
                  });
                }
              }
              return inputChild;
            })
          });
        }
      }
      return child;
    });
  };

  const formContent = (
    <Form
      form={form}
      {...formLayout}
      onFinish={onFinish}
      onFinishFailed={onFinishFailed}
      scrollToFirstError
      {...formProps}
    >
      {renderFormContent()}
      
      <Form.Item
        style={{
          marginTop: isMobile ? '24px' : '32px',
          marginBottom: 0,
          textAlign: isMobile ? 'center' : 'right'
        }}
      >
        <Space 
          size={isMobile ? 'middle' : 'small'}
          direction={isMobile ? 'vertical' : 'horizontal'}
          style={{ width: isMobile ? '100%' : 'auto' }}
        >
          {onCancel && (
            <Button
              size={buttonSize}
              onClick={onCancel}
              style={{
                width: isMobile ? '100%' : 'auto',
                minHeight: isMobile ? '44px' : 'auto'
              }}
            >
              {cancelText}
            </Button>
          )}
          <Button
            type="primary"
            htmlType="submit"
            size={buttonSize}
            loading={loading}
            style={{
              width: isMobile ? '100%' : 'auto',
              minHeight: isMobile ? '44px' : 'auto'
            }}
          >
            {submitText}
          </Button>
        </Space>
      </Form.Item>
    </Form>
  );

  if (title) {
    return (
      <Card
        title={title}
        size={cardSize}
        style={{
          margin: isMobile ? '8px' : '16px',
          borderRadius: isMobile ? '8px' : '6px'
        }}
        bodyStyle={{
          padding: isMobile ? '16px' : '24px'
        }}
      >
        {formContent}
      </Card>
    );
  }

  return formContent;
};

// Enhanced Form.Item component for mobile
export const MobileFormItem = ({ children, ...props }) => {
  const { isMobile } = useResponsive();
  
  const enhancedProps = {
    ...props,
    style: {
      marginBottom: isMobile ? '16px' : '24px',
      ...props.style
    }
  };

  if (isMobile) {
    enhancedProps.labelCol = { span: 24 };
    enhancedProps.wrapperCol = { span: 24 };
  }

  return (
    <Form.Item {...enhancedProps}>
      {children}
    </Form.Item>
  );
};

// Enhanced Input components for mobile
export const MobileInput = (props) => {
  const { isMobile, getButtonSize } = useResponsive();
  
  return (
    <Input
      size={getButtonSize()}
      style={{
        fontSize: isMobile ? '16px' : '14px',
        minHeight: isMobile ? '44px' : 'auto',
        ...props.style
      }}
      {...props}
    />
  );
};

export const MobileSelect = ({ children, ...props }) => {
  const { isMobile, getButtonSize } = useResponsive();
  
  return (
    <Select
      size={getButtonSize()}
      showSearch
      optionFilterProp="children"
      filterOption={(input, option) =>
        option?.children?.toLowerCase().indexOf(input.toLowerCase()) >= 0
      }
      style={{
        fontSize: isMobile ? '16px' : '14px',
        minHeight: isMobile ? '44px' : 'auto',
        ...props.style
      }}
      {...props}
    >
      {children}
    </Select>
  );
};

export const MobileInputNumber = (props) => {
  const { isMobile, getButtonSize } = useResponsive();
  
  return (
    <InputNumber
      size={getButtonSize()}
      style={{
        width: '100%',
        fontSize: isMobile ? '16px' : '14px',
        minHeight: isMobile ? '44px' : 'auto',
        ...props.style
      }}
      {...props}
    />
  );
};

export default MobileOptimizedForm;
