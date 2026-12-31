import React, { useEffect, useState } from 'react';
import { Typography, Modal, Space, Table, message, Card, Row, Col, Button, Divider } from 'antd';
import { BankOutlined, BarChartOutlined, FileTextOutlined, DollarOutlined, SettingOutlined, AppstoreOutlined, PieChartOutlined, CalendarOutlined, AuditOutlined, FileSearchOutlined, ArrowLeftOutlined, WalletOutlined, SnippetsOutlined, TagsOutlined, TeamOutlined, CalculatorOutlined } from '@ant-design/icons';
import { useAppContext } from '../context/AppContext';
import { accountingAPI } from '../services/api';
import { useLocalization } from '../context/LocalizationContext';

// Import extracted components
import TrialBalance from './accounting/TrialBalance';
import BankReconciliation from './accounting/BankReconciliation';
import BalanceSheet from './accounting/BalanceSheet';
import ProfitLoss from './accounting/ProfitLoss';
import CashFlow from './accounting/CashFlow';
import LedgerSummary from './accounting/LedgerSummary';
import AccountLedger from './accounting/AccountLedger';
import ChartOfAccounts from './accounting/ChartOfAccounts';
import Periods from './accounting/Periods';
import ManualJournal from './accounting/ManualJournal';
import Settings from './accounting/Settings';
import InvoicePosting from './accounting/InvoicePosting';
import AgedPayables from './accounting/AgedPayables';
import AgedReceivables from './accounting/AgedReceivables';
import OutstandingSalesInvoices from './accounting/OutstandingSalesInvoices';
import SalesInvoices from './accounting/SalesInvoices';
import Invoices from './accounting/Invoices';
import Payments from './accounting/Payments';
const {
  Title,
  Text
} = Typography;
const Accounting = () => {
  const {
    t
  } = useLocalization();
  const {
    state,
    actions
  } = useAppContext();
  const [activeView, setActiveView] = useState('dashboard');

  // Context (Journal Entry) Modal State
  const [ctxOpen, setCtxOpen] = useState(false);
  const [ctxLoading, setCtxLoading] = useState(false);
  const [ctxEntry, setCtxEntry] = useState(null);
  const [ctxLines, setCtxLines] = useState([]);
  useEffect(() => {
    const id = state?.ui?.accountingOpenEntryId;
    if (!id) return;
    const loadEntry = async () => {
      try {
        setCtxLoading(true);
        setCtxOpen(true);
        const {
          data
        } = await accountingAPI.getJournalEntry(id);
        setCtxEntry(data.entry || null);
        setCtxLines(data.lines || []);
      } catch (e) {
        message.error(e?.response?.data?.error || 'Failed to load journal entry');
        setCtxOpen(false);
      } finally {
        setCtxLoading(false);
        actions.setUIState('accountingOpenEntryId', null);
      }
    };
    loadEntry();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.ui?.accountingOpenEntryId]);

  // Menu Configuration
  const MENU_GROUPS = [{
    title: t("auto.financial_reports"),
    color: '#1890ff',
    // Blue
    items: [{
      key: 'balance',
      label: t('accounting.balanceSheet'),
      icon: <PieChartOutlined />,
      component: <BalanceSheet />
    }, {
      key: 'pl',
      label: t('accounting.profitLoss'),
      icon: <BarChartOutlined />,
      component: <ProfitLoss />
    }, {
      key: 'cashflow',
      label: t('accounting.cashFlow'),
      icon: <DollarOutlined />,
      component: <CashFlow />
    }, {
      key: 'trial',
      label: t('accounting.trialBalance'),
      icon: <AuditOutlined />,
      component: <TrialBalance />
    }, {
      key: 'ledger',
      label: t('accounting.ledgerSummary'),
      icon: <FileTextOutlined />,
      component: <LedgerSummary />
    }, {
      key: 'account',
      label: t('accounting.accountLedger'),
      icon: <FileSearchOutlined />,
      component: <AccountLedger />
    }, {
      key: 'aged_ar',
      label: t('accounting.agedAR'),
      icon: <CalendarOutlined />,
      component: <AgedReceivables />
    }, {
      key: 'aged_ap',
      label: t('accounting.agedAP'),
      icon: <CalendarOutlined />,
      component: <AgedPayables />
    }]
  }, {
    title: t("auto.operations"),
    color: '#52c41a',
    // Green
    items: [{
      key: 'sales_invoices',
      label: t('accounting.salesInvoices'),
      icon: <SnippetsOutlined />,
      component: <SalesInvoices />
    }, {
      key: 'invoices',
      label: t('accounting.purchaseInvoices'),
      icon: <FileTextOutlined />,
      component: <Invoices />
    }, {
      key: 'payments',
      label: t('accounting.payments'),
      icon: <WalletOutlined />,
      component: <Payments />
    }, {
      key: 'outstanding_ar',
      label: t('accounting.outstandingAR'),
      icon: <TagsOutlined />,
      component: <OutstandingSalesInvoices />
    }, {
      key: 'invoice_posting',
      label: t('accounting.invoicePosting'),
      icon: <TagsOutlined />,
      component: <InvoicePosting />
    }, {
      key: 'bank_rec',
      label: t('accounting.bankReconciliation'),
      icon: <BankOutlined />,
      component: <BankReconciliation />
    }, {
      key: 'journal',
      label: t('accounting.manualJournal'),
      icon: <FileTextOutlined />,
      component: <ManualJournal />
    }]
  }, {
    title: t("auto.setup_administration"),
    color: '#722ed1',
    // Purple
    items: [{
      key: 'coa',
      label: t('accounting.chartOfAccounts'),
      icon: <AppstoreOutlined />,
      component: <ChartOfAccounts />
    }, {
      key: 'periods',
      label: t('accounting.periods'),
      icon: <CalendarOutlined />,
      component: <Periods />
    }, {
      key: 'settings',
      label: t('common.settings'),
      icon: <SettingOutlined />,
      component: <Settings />
    }]
  }];

  // Helper to find active component
  const getActiveComponent = () => {
    for (const group of MENU_GROUPS) {
      const item = group.items.find(i => i.key === activeView);
      if (item) return item;
    }
    return null;
  };
  const activeItem = getActiveComponent();
  return <div style={{
    padding: 24,
    minHeight: '100%'
  }}>
    {activeView === 'dashboard' ?
      // DASHBOARD VIEW
      <div>
        <Title level={2} style={{
          marginBottom: 24
        }}>{t('accounting.title')}</Title>

        {MENU_GROUPS.map(group => <div key={group.title} style={{
          marginBottom: 32
        }}>
          <Divider titlePlacement="left" style={{
            borderColor: group.color,
            color: group.color,
            fontSize: 18
          }}>
            {group.title}
          </Divider>
          <Row gutter={[16, 16]}>
            {group.items.map(item => <Col xs={24} sm={12} md={8} lg={6} xl={4} key={item.key}>
              <Card hoverable onClick={() => setActiveView(item.key)} style={{
                textAlign: 'center',
                height: '100%',
                borderRadius: 8,
                borderTop: `4px solid ${group.color}`
              }} styles={{
                body: {
                  padding: '24px 12px'
                }
              }}>
                <div style={{
                  fontSize: 32,
                  color: group.color,
                  marginBottom: 12
                }}>
                  {item.icon}
                </div>
                <Text strong style={{
                  fontSize: 16
                }}>{item.label}</Text>
              </Card>
            </Col>)}
          </Row>
        </div>)}
      </div> :
      // MODULE VIEW
      <div style={{
        background: '#fff',
        borderRadius: 8,
        padding: 24,
        boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
      }}>
        <div style={{
          marginBottom: 20,
          display: 'flex',
          alignItems: 'center'
        }}>
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={() => setActiveView('dashboard')} style={{
            marginRight: 16,
            fontSize: 16
          }}>{t("auto.back_to_dashboard")}</Button>
          <Title level={3} style={{
            margin: 0
          }}>
            {activeItem?.icon} <span style={{
              marginLeft: 8
            }}>{activeItem?.label}</span>
          </Title>
        </div>
        <div style={{
          marginTop: 24
        }}>
          {activeItem?.component}
        </div>
      </div>}
    {/* Journal Entry Modal (Global Context) */}
    <Modal title={ctxEntry ? `Journal Entry #${ctxEntry.id}` : 'Journal Entry'} open={ctxOpen} onCancel={() => setCtxOpen(false)} footer={null} width={800}>
      {ctxLoading ? (
        <Text type="secondary">{t("auto.loading")}</Text>
      ) : ctxEntry ? (
        <div>
          <Space style={{ marginBottom: 12 }}>
            <Text>{t("auto.source")}{ctxEntry.source_type}</Text>
            <Text>{t("auto.posting_date_1")}{ctxEntry.posting_date}</Text>
            <Text>{t("auto.currency_1")}{ctxEntry.currency}</Text>
          </Space>
          <Table size="small" dataSource={ctxLines.map((l, idx) => ({
            key: idx,
            ...l
          }))} pagination={false} columns={[{
            title: t("auto.account_code"),
            dataIndex: 'account_code',
            key: 'code',
            width: 120
          }, {
            title: t("auto.remarks"),
            dataIndex: 'remarks',
            key: 'remarks'
          }, {
            title: t("auto.debit"),
            dataIndex: 'debit',
            key: 'debit',
            align: 'right',
            render: v => Number(v || 0).toFixed(2),
            width: 100
          }, {
            title: t("auto.credit"),
            dataIndex: 'credit',
            key: 'credit',
            align: 'right',
            render: v => Number(v || 0).toFixed(2),
            width: 100
          }]} />
        </div>
      ) : (
        <Text type="secondary">{t("auto.no_entry_found")}</Text>
      )}
    </Modal>
  </div>;
};
export default Accounting;