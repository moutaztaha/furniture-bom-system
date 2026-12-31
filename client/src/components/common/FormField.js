import React from 'react';
import { Form, Input, Select, InputNumber, DatePicker, Switch, Upload, Button } from 'antd';
import { UploadOutlined, EyeOutlined } from '@ant-design/icons';
import { getFieldStatus, getFieldFeedback } from '../../utils/validation';

const { Option } = Select;
const { TextArea } = Input;

const FormField = ({
  form,
  name,
  label,
  type = 'input',
  rules = [],
  placeholder,
  options = [],
  disabled = false,
  required = false,
  tooltip,
  extra,
  dependencies,
  children,
  ...props
}) => {
  const fieldStatus = getFieldStatus(form, name);
  const fieldFeedback = getFieldFeedback(form, name);

  const renderField = () => {
    const commonProps = {
      placeholder,
      disabled,
      status: fieldStatus,
      ...props
    };

    switch (type) {
      case 'input':
        return <Input {...commonProps} />;
      
      case 'password':
        return <Input.Password {...commonProps} />;
      
      case 'textarea':
        return (
          <TextArea 
            {...commonProps}
            rows={props.rows || 4}
            showCount={props.showCount !== false}
            maxLength={props.maxLength}
          />
        );
      
      case 'number':
        return (
          <InputNumber 
            {...commonProps}
            style={{ width: '100%' }}
            min={props.min}
            max={props.max}
            step={props.step || 0.01}
            precision={props.precision || 2}
          />
        );
      
      case 'select':
        return (
          <Select 
            {...commonProps}
            showSearch={props.showSearch !== false}
            filterOption={(input, option) =>
              option?.children?.toLowerCase().indexOf(input.toLowerCase()) >= 0
            }
            allowClear={props.allowClear !== false}
          >
            {options.map(option => (
              <Option key={option.value} value={option.value}>
                {option.label}
              </Option>
            ))}
          </Select>
        );
      
      case 'multiselect':
        return (
          <Select 
            {...commonProps}
            mode="multiple"
            showSearch={props.showSearch !== false}
            filterOption={(input, option) =>
              option?.children?.toLowerCase().indexOf(input.toLowerCase()) >= 0
            }
            allowClear={props.allowClear !== false}
          >
            {options.map(option => (
              <Option key={option.value} value={option.value}>
                {option.label}
              </Option>
            ))}
          </Select>
        );
      
      case 'date':
        return (
          <DatePicker 
            {...commonProps}
            style={{ width: '100%' }}
            format={props.format || 'YYYY-MM-DD'}
            showTime={props.showTime}
          />
        );
      
      case 'daterange':
        return (
          <DatePicker.RangePicker 
            {...commonProps}
            style={{ width: '100%' }}
            format={props.format || 'YYYY-MM-DD'}
            showTime={props.showTime}
          />
        );
      
      case 'switch':
        return (
          <Switch 
            {...commonProps}
            checkedChildren={props.checkedChildren}
            unCheckedChildren={props.unCheckedChildren}
          />
        );
      
      case 'upload':
        return (
          <Upload 
            {...commonProps}
            beforeUpload={props.beforeUpload}
            onChange={props.onChange}
            onPreview={props.onPreview}
            listType={props.listType || 'text'}
            maxCount={props.maxCount || 1}
            accept={props.accept}
          >
            <Button icon={<UploadOutlined />}>
              {props.uploadText || 'Upload'}
            </Button>
          </Upload>
        );
      
      case 'custom':
        return children;
      
      default:
        return <Input {...commonProps} />;
    }
  };

  const formItemProps = {
    name,
    label,
    rules,
    tooltip,
    extra,
    dependencies,
    required,
    validateStatus: fieldStatus,
    help: fieldFeedback,
    hasFeedback: fieldStatus !== ''
  };

  // Special handling for switch type
  if (type === 'switch') {
    formItemProps.valuePropName = 'checked';
  }

  // Special handling for upload type
  if (type === 'upload') {
    formItemProps.valuePropName = 'fileList';
    formItemProps.getValueFromEvent = (e) => {
      if (Array.isArray(e)) {
        return e;
      }
      return e && e.fileList;
    };
  }

  return (
    <Form.Item {...formItemProps}>
      {renderField()}
    </Form.Item>
  );
};

// Specialized form field components
export const MaterialFormField = ({ form, name, label, ...props }) => (
  <FormField form={form} name={name} label={label} {...props} />
);

export const BOMFormField = ({ form, name, label, ...props }) => (
  <FormField form={form} name={name} label={label} {...props} />
);

export const OrderFormField = ({ form, name, label, ...props }) => (
  <FormField form={form} name={name} label={label} {...props} />
);

// Form section wrapper for better organization
export const FormSection = ({ title, children, collapsible = false, defaultOpen = true }) => {
  const [open, setOpen] = React.useState(defaultOpen);

  if (!collapsible) {
    return (
      <div style={{ marginBottom: 24 }}>
        {title && (
          <h4 style={{ 
            marginBottom: 16, 
            paddingBottom: 8, 
            borderBottom: '1px solid #f0f0f0',
            color: '#1890ff'
          }}>
            {title}
          </h4>
        )}
        {children}
      </div>
    );
  }

  return (
    <div style={{ marginBottom: 24 }}>
      {title && (
        <h4 
          style={{ 
            marginBottom: 16, 
            paddingBottom: 8, 
            borderBottom: '1px solid #f0f0f0',
            color: '#1890ff',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
          onClick={() => setOpen(!open)}
        >
          {title}
          <EyeOutlined style={{ transform: open ? 'rotate(0deg)' : 'rotate(180deg)' }} />
        </h4>
      )}
      {open && children}
    </div>
  );
};

export default FormField;
