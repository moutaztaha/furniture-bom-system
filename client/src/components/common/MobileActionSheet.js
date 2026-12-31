import { useLocalization } from "../../context/LocalizationContext";
import React from 'react';
import { Drawer, Button, Space, Typography, Divider } from 'antd';
import { EditOutlined, DeleteOutlined, EyeOutlined, CopyOutlined, ShareAltOutlined, DownloadOutlined, PrinterOutlined } from '@ant-design/icons';
const {
  Text
} = Typography;
const MobileActionSheet = ({
  visible,
  onClose,
  record,
  actions = [],
  title = "Actions"
}) => {
  const {
    t
  } = useLocalization();
  const defaultActions = [{
    key: 'view',
    icon: <EyeOutlined />,
    title: t("auto.view_details"),
    type: 'default'
  }, {
    key: 'edit',
    icon: <EditOutlined />,
    title: t("auto.edit"),
    type: 'primary'
  }, {
    key: 'copy',
    icon: <CopyOutlined />,
    title: t("auto.duplicate"),
    type: 'default'
  }, {
    key: 'share',
    icon: <ShareAltOutlined />,
    title: t("auto.share"),
    type: 'default'
  }, {
    key: 'download',
    icon: <DownloadOutlined />,
    title: t("auto.download"),
    type: 'default'
  }, {
    key: 'print',
    icon: <PrinterOutlined />,
    title: t("auto.print"),
    type: 'default'
  }, {
    key: 'delete',
    icon: <DeleteOutlined />,
    title: t("auto.delete"),
    type: 'danger',
    danger: true
  }];
  const availableActions = actions.length > 0 ? actions : defaultActions;
  const handleActionClick = action => {
    if (action.onClick) {
      action.onClick(record);
    }
    onClose();
  };
  return <Drawer title={title} placement="bottom" height="auto" onClose={onClose} open={visible} styles={{
    body: {
      padding: 0
    },
    header: {
      textAlign: 'center',
      borderBottom: '1px solid #f0f0f0'
    }
  }}>
      <div style={{
      maxHeight: '60vh',
      overflowY: 'auto'
    }}>
        {record && <>
            <div style={{
          padding: '16px 24px',
          backgroundColor: '#fafafa'
        }}>
              <Text type="secondary" style={{
            fontSize: '14px'
          }}>{t("auto.selected_item")}</Text>
              <div style={{
            marginTop: '8px'
          }}>
                <Text strong style={{
              fontSize: '16px'
            }}>
                  {record.name || record.title || record.id || 'Item'}
                </Text>
              </div>
            </div>
            <Divider style={{
          margin: 0
        }} />
          </>}

        <div style={{
        display: 'flex',
        flexDirection: 'column'
      }}>
          {availableActions.map(action => <div key={action.key} style={{
          padding: '16px 24px',
          borderBottom: '1px solid #f0f0f0',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center'
        }} onClick={() => handleActionClick(action)}>
              <Space size="middle" style={{
            width: '100%'
          }}>
                <span style={{
              color: action.danger ? '#ff4d4f' : action.type === 'primary' ? '#1890ff' : '#666',
              fontSize: '18px',
              display: 'flex',
              alignItems: 'center'
            }}>
                  {action.icon}
                </span>
                <Text style={{
              fontSize: '16px',
              color: action.danger ? '#ff4d4f' : '#000'
            }}>
                  {action.title}
                </Text>
              </Space>
            </div>)}
        </div>

        <div style={{
        padding: '16px 24px'
      }}>
          <Button block size="large" onClick={onClose} style={{
          height: '48px',
          fontSize: '16px',
          borderRadius: '8px'
        }}>{t("auto.cancel")}</Button>
        </div>
      </div>
    </Drawer>;
};
export default MobileActionSheet;