import React from 'react';
import { Tabs, Table, Button, Form, Input, InputNumber, Switch, Space, Typography, message, Tag, Modal, Popconfirm, DatePicker, Select, Upload, TimePicker } from 'antd';
import dayjs from 'dayjs';
import { hrAPI, uploadAPI } from '../services/api';
import { useAppContext } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { useLocalization } from '../context/LocalizationContext';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
const {
  Title,
  Text
} = Typography;
const EmployeesTab = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = React.useState(false);
  const [employees, setEmployees] = React.useState([]);
  const [form] = Form.useForm();
  const [editForm] = Form.useForm();
  const [editing, setEditing] = React.useState(null);
  const [editOpen, setEditOpen] = React.useState(false);
  const load = async () => {
    setLoading(true);
    try {
      const {
        data
      } = await hrAPI.getEmployees();
      setEmployees(data || []);
    } catch (e) {
      message.error('Failed to load employees');
    } finally {
      setLoading(false);
    }
  };
  React.useEffect(() => {
    load();
  }, []);
  const onCreate = async () => {
    try {
      const values = await form.validateFields();
      await hrAPI.createEmployee(values);
      message.success('Employee created');
      form.resetFields();
      load();
    } catch (e) {
      if (e?.errorFields) return; // validation errors
      message.error(e?.response?.data?.error || 'Failed to create employee');
    }
  };
  const startEdit = emp => {
    setEditing(emp);
    editForm.setFieldsValue({
      full_name: emp.full_name,
      employee_code: emp.employee_code,
      department: emp.department,
      role: emp.role,
      base_salary: Number(emp.base_salary || 0),
      tax_rate: Number(emp.tax_rate || 0),
      deductions_rate: Number(emp.deductions_rate || 0),
      is_active: !!emp.is_active
    });
    setEditOpen(true);
  };
  const onUpdate = async () => {
    try {
      const values = await editForm.validateFields();
      await hrAPI.updateEmployee(editing.id, values);
      message.success('Employee updated');
      setEditOpen(false);
      setEditing(null);
      load();
    } catch (e) {
      if (e?.errorFields) return; // validation errors
      message.error(e?.response?.data?.error || 'Failed to update employee');
    }
  };
  const onDelete = async emp => {
    try {
      await hrAPI.deleteEmployee(emp.id);
      message.success('Employee deleted');
      load();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to delete employee');
    }
  };
  const columns = [{
    title: t("auto.name"),
    dataIndex: 'full_name',
    key: 'full_name'
  }, {
    title: t("auto.code"),
    dataIndex: 'employee_code',
    key: 'employee_code'
  }, {
    title: t("auto.department"),
    dataIndex: 'department',
    key: 'department'
  }, {
    title: t("auto.role"),
    dataIndex: 'role',
    key: 'role'
  }, {
    title: t("auto.base_salary"),
    dataIndex: 'base_salary',
    key: 'base_salary',
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.tax_rate"),
    dataIndex: 'tax_rate',
    key: 'tax_rate',
    render: v => `${Number(v || 0)}`
  }, {
    title: t("auto.deductions_rate"),
    dataIndex: 'deductions_rate',
    key: 'deductions_rate',
    render: v => `${Number(v || 0)}`
  }, {
    title: t("auto.active"),
    dataIndex: 'is_active',
    key: 'is_active',
    render: v => {
      return v ? <Tag color="green">{t("auto.yes")}</Tag> : <Tag color="red">{t("auto.no")}</Tag>;
    }
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, r) => {
      return <Space>
          <Button onClick={() => startEdit(r)}>{t("auto.edit")}</Button>
          <Popconfirm title={t("auto.delete_this_employee")} onConfirm={() => onDelete(r)}>
            <Button danger>{t("auto.delete")}</Button>
          </Popconfirm>
        </Space>;
    }
  }];
  return <Space orientation="vertical" size="large" style={{
    width: '100%'
  }}>
      <Title level={4} style={{
      margin: 0
    }}>{t("auto.employees")}</Title>
      <Table rowKey="id" loading={loading} dataSource={employees} columns={columns} pagination={{
      pageSize: 8
    }} />

      <div style={{
      borderTop: '1px solid #f0f0f0',
      paddingTop: 16
    }}>
        <Title level={5}>{t("auto.add_employee")}</Title>
        <Form layout="vertical" form={form} initialValues={{
        is_active: true,
        tax_rate: 0,
        deductions_rate: 0
      }}>
          <Space wrap>
            <Form.Item name="full_name" label={t("auto.full_name")} rules={[{
            required: true,
            message: t("auto.required")
          }]}>
              <Input placeholder={t("auto.jane_doe")} style={{
              width: 240
            }} />
            </Form.Item>
            <Form.Item name="employee_code" label={t("auto.employee_code")}>
              <Input placeholder={t("auto.emp_001")} style={{
              width: 160
            }} />
            </Form.Item>
            <Form.Item name="department" label={t("auto.department")}>
              <Input placeholder={t("auto.hr")} style={{
              width: 160
            }} />
            </Form.Item>
            <Form.Item name="role" label={t("auto.role")}>
              <Input placeholder={t("auto.manager")} style={{
              width: 160
            }} />
            </Form.Item>
            <Form.Item name="base_salary" label={t("auto.base_salary")} rules={[{
            type: 'number',
            min: 0
          }]}>
              <InputNumber placeholder="0" style={{
              width: 160
            }} />
            </Form.Item>
            <Form.Item name="tax_rate" label={t("auto.tax_rate_1")} tooltip={t("auto.fraction_e_g_0_1_for_10")}>
              <InputNumber placeholder="0.1" step={0.01} style={{
              width: 160
            }} />
            </Form.Item>
            <Form.Item name="deductions_rate" label={t("auto.deductions_rate")} tooltip={t("auto.fraction_e_g_0_05_for_5")}>
              <InputNumber placeholder="0.05" step={0.01} style={{
              width: 160
            }} />
            </Form.Item>
            <Form.Item name="is_active" label={t("auto.active")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Space>
          <Button type="primary" onClick={onCreate}>{t("auto.create")}</Button>
        </Form>
      </div>

      <Modal title={`Edit Employee${editing ? `: ${editing.full_name}` : ''}`} open={editOpen} onCancel={() => setEditOpen(false)} onOk={onUpdate} okText={t("auto.save")}>
        <Form layout="vertical" form={editForm}>
          <Space wrap>
            <Form.Item name="full_name" label={t("auto.full_name")} rules={[{
            required: true,
            message: t("auto.required")
          }]}>
              <Input style={{
              width: 240
            }} />
            </Form.Item>
            <Form.Item name="employee_code" label={t("auto.employee_code")}>
              <Input style={{
              width: 160
            }} />
            </Form.Item>
            <Form.Item name="department" label={t("auto.department")}>
              <Input style={{
              width: 160
            }} />
            </Form.Item>
            <Form.Item name="role" label={t("auto.role")}>
              <Input style={{
              width: 160
            }} />
            </Form.Item>
            <Form.Item name="base_salary" label={t("auto.base_salary")} rules={[{
            type: 'number',
            min: 0
          }]}>
              <InputNumber style={{
              width: 160
            }} />
            </Form.Item>
            <Form.Item name="tax_rate" label={t("auto.tax_rate_1")} tooltip={t("auto.fraction_e_g_0_1_for_10")}>
              <InputNumber step={0.01} style={{
              width: 160
            }} />
            </Form.Item>
            <Form.Item name="deductions_rate" label={t("auto.deductions_rate")} tooltip={t("auto.fraction_e_g_0_05_for_5")}>
              <InputNumber step={0.01} style={{
              width: 160
            }} />
            </Form.Item>
            <Form.Item name="is_active" label={t("auto.active")} valuePropName="checked">
              <Switch />
            </Form.Item>
          </Space>
        </Form>
      </Modal>
    </Space>;
};
const PayrollTab = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = React.useState(false);
  const [runs, setRuns] = React.useState([]);
  const {
    actions
  } = useAppContext();
  const [policyForm] = Form.useForm();
  const [viewRun, setViewRun] = React.useState(null);
  const [viewRunVisible, setViewRunVisible] = React.useState(false);
  const generatePayslip = (run, item, employeeName) => {
    const doc = new jsPDF();

    // Header
    doc.setFontSize(18);
    doc.text('PAYSLIP', 105, 20, {
      align: 'center'
    });
    doc.setFontSize(10);
    doc.text(`Run ID: #${run.id}`, 14, 30);
    doc.text(`Date: ${new Date(run.run_date).toLocaleDateString()}`, 14, 35);
    doc.text(`Employee: ${employeeName}`, 14, 45);

    // Details Table
    const data = [['Gross Salary', item.gross_amount.toFixed(2)], ['Tax', item.tax_amount.toFixed(2)], ['Deductions', item.deductions_amount.toFixed(2)], ['Net Pay', item.net_amount.toFixed(2)]];
    autoTable(doc, {
      startY: 55,
      head: [['Description', `Amount (${run.currency})`]],
      body: data
    });

    // Footer
    const finalY = doc.lastAutoTable.finalY || 60;
    doc.text('This is a computer generated document.', 14, finalY + 10);
    doc.save(`Payslip_${employeeName.replace(/\s+/g, '_')}_${run.run_date.split('T')[0]}.pdf`);
  };
  const load = async () => {
    setLoading(true);
    try {
      const {
        data
      } = await hrAPI.getPayrollRuns();
      setRuns(data || []);
    } catch (e) {
      message.error('Failed to load payroll runs');
    } finally {
      setLoading(false);
    }
  };
  React.useEffect(() => {
    load();
  }, []);
  const createDraftFromActiveEmployees = async () => {
    try {
      const {
        data: employees
      } = await hrAPI.getEmployees();
      const active = (employees || []).filter(e => e.is_active);
      if (!active.length) return message.warning('No active employees');
      const items = active.map(e => ({
        employee_id: e.id,
        gross_amount: Number(e.base_salary || 0),
        tax_amount: 0,
        deductions_amount: 0
      }));
      const {
        tax_rate = 0,
        deductions_rate = 0,
        currency = 'USD'
      } = await policyForm.getFieldsValue();
      const payload = {
        description: t("auto.auto_payroll_from_active_emplo"),
        items,
        currency,
        run_date: new Date().toISOString(),
        tax_rate,
        deductions_rate
      };
      await hrAPI.createPayrollRun(payload);
      message.success('Draft payroll created');
      load();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to create payroll');
    }
  };
  const postRun = async id => {
    try {
      const {
        data
      } = await hrAPI.postPayrollRun(id);
      message.success('Payroll posted to accounting');
      load();
      // Offer navigation to accounting page
      if (data?.posted_entry_id) {
        message.info('Opening Accounting to review journal entry...');
        actions.openAccountingJournalEntry(data.posted_entry_id);
      }
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to post payroll');
    }
  };
  const columns = [{
    title: 'ID',
    dataIndex: 'id',
    key: 'id'
  }, {
    title: t("auto.run_date"),
    dataIndex: 'run_date',
    key: 'run_date',
    render: v => v ? new Date(v).toLocaleString() : '-'
  }, {
    title: t("auto.currency"),
    dataIndex: 'currency',
    key: 'currency'
  }, {
    title: t("auto.gross"),
    key: 'gross',
    render: (_, r) => Number(r?.totals?.gross_total || 0).toFixed(2)
  }, {
    title: t("auto.tax"),
    key: 'tax',
    render: (_, r) => Number(r?.totals?.tax_total || 0).toFixed(2)
  }, {
    title: t("auto.deductions"),
    key: 'ded',
    render: (_, r) => Number(r?.totals?.deductions_total || 0).toFixed(2)
  }, {
    title: t("auto.net"),
    key: 'net',
    render: (_, r) => Number(r?.totals?.net_total || 0).toFixed(2)
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status',
    render: v => <Tag color={String(v).toUpperCase() === 'POSTED' ? 'blue' : 'orange'}>{String(v || 'DRAFT')}</Tag>
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, r) => {
      return <Space>
          {String(r.status).toUpperCase() !== 'POSTED' && <Button type="primary" onClick={() => postRun(r.id)}>{t("auto.post")}</Button>}
          {String(r.status).toUpperCase() === 'POSTED' && r.posted_entry_id ? <Button type="link" onClick={() => actions.openAccountingJournalEntry(r.posted_entry_id)}>{t("auto.journal")}</Button> : null}
          <Button onClick={() => {
          setViewRun(r);
          setViewRunVisible(true);
        }}>{t("auto.details")}</Button>
        </Space>;
    }
  }];
  return <Space orientation="vertical" size="large" style={{
    width: '100%'
  }}>
      <Title level={4} style={{
      margin: 0
    }}>{t("auto.payroll")}</Title>
      <Space orientation="vertical" style={{
      width: '100%'
    }}>
        <Form layout="inline" form={policyForm} initialValues={{
        tax_rate: 0,
        deductions_rate: 0,
        currency: 'USD'
      }}>
          <Form.Item name="currency" label={t("auto.currency")}>
            <Input placeholder={t("auto.usd_1")} style={{
            width: 100
          }} />
          </Form.Item>
          <Form.Item name="tax_rate" label={t("auto.tax_rate_1")} tooltip={t("auto.fraction_e_g_0_1_for_10")}>
            <InputNumber placeholder="0.1" step={0.01} style={{
            width: 120
          }} />
          </Form.Item>
          <Form.Item name="deductions_rate" label={t("auto.deductions_rate")} tooltip={t("auto.fraction_e_g_0_05_for_5")}>
            <InputNumber placeholder="0.05" step={0.01} style={{
            width: 140
          }} />
          </Form.Item>
          <Form.Item>
            <Button type="primary" onClick={createDraftFromActiveEmployees}>{t("auto.create_draft_from_active_emplo")}</Button>
          </Form.Item>
        </Form>
      </Space>
      <Table rowKey="id" loading={loading} dataSource={runs} columns={columns} pagination={{
      pageSize: 8
    }} />

      <Modal title={`Payroll Details #${viewRun?.id}`} open={viewRunVisible} onCancel={() => setViewRunVisible(false)} footer={null} width={900}>
        <PayrollRunDetails run={viewRun} onGeneratePayslip={generatePayslip} />
      </Modal>
    </Space>;
};
const PayrollRunDetails = ({
  run,
  onGeneratePayslip
}) => {
  const {
    t
  } = useLocalization();
  const [items, setItems] = React.useState([]);
  const [loading, setLoading] = React.useState(false);
  React.useEffect(() => {
    if (!run?.id) return;
    const loadItems = async () => {
      setLoading(true);
      try {
        const {
          data
        } = await hrAPI.getPayrollRunItems(run.id);
        setItems(data || []);
      } catch (e) {
        message.error('Failed to load payroll items');
      } finally {
        setLoading(false);
      }
    };
    loadItems();
  }, [run]);
  const columns = [{
    title: t("auto.employee"),
    dataIndex: 'full_name',
    key: 'name'
  }, {
    title: t("auto.code"),
    dataIndex: 'employee_code',
    key: 'code'
  }, {
    title: t("auto.gross"),
    dataIndex: 'gross_amount',
    key: 'gross',
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.tax"),
    dataIndex: 'tax_amount',
    key: 'tax',
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.deductions"),
    dataIndex: 'deductions_amount',
    key: 'ded',
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.net_pay"),
    dataIndex: 'net_amount',
    key: 'net',
    render: v => <Text strong>{Number(v || 0).toFixed(2)}</Text>
  }, {
    title: t("auto.action"),
    key: 'action',
    render: (_, r) => {
      return <Button size="small" onClick={() => onGeneratePayslip(run, r, r.full_name)}>{t("auto.print_payslip")}</Button>;
    }
  }];
  return <Table rowKey="id" loading={loading} dataSource={items} columns={columns} size="small" pagination={{
    pageSize: 5
  }} />;
};
const HR = () => {
  const {
    t
  } = useLocalization();
  return <div>
      <Tabs defaultActiveKey="employees" items={[{
      key: 'employees',
      label: t('hr.employees'),
      children: <EmployeesTab />
    }, {
      key: 'payroll',
      label: t('hr.payroll'),
      children: <PayrollTab />
    }, {
      key: 'attendance',
      label: t('hr.attendance'),
      children: <AttendanceTab />
    }, {
      key: 'leave',
      label: t('hr.leaveRequests'),
      children: <LeaveTab />
    }, {
      key: 'holidays',
      label: t('hr.holidays'),
      children: <HolidaysTab />
    }, {
      key: 'insurance',
      label: t('hr.insurance'),
      children: <InsuranceTab />
    }, {
      key: 'allowances',
      label: t('hr.allowances'),
      children: <AllowancesTab />
    }]} />
    </div>;
};
export default HR;
const AttendanceTab = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = React.useState(false);
  const [attendance, setAttendance] = React.useState([]);
  const [employees, setEmployees] = React.useState([]);
  const [dateRange, setDateRange] = React.useState([]);
  const [csvText, setCsvText] = React.useState('');
  const [importing, setImporting] = React.useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = React.useState(null);
  const [overtime, setOvertime] = React.useState(null);
  const [ruleForm] = Form.useForm();
  const loadEmployees = async () => {
    try {
      const {
        data
      } = await hrAPI.getEmployees();
      setEmployees(data || []);
    } catch (_) {}
  };
  const loadAttendance = async () => {
    setLoading(true);
    try {
      const params = {};
      if (dateRange?.length === 2) {
        params.from = dateRange[0].toISOString();
        params.to = dateRange[1].toISOString();
      }
      const {
        data
      } = await hrAPI.listAttendance(params);
      setAttendance(data || []);
    } catch (e) {
      message.error('Failed to load attendance');
    } finally {
      setLoading(false);
    }
  };
  React.useEffect(() => {
    loadEmployees();
  }, []);
  React.useEffect(() => {
    loadAttendance();
  }, [dateRange]);
  const employeeById = React.useMemo(() => {
    const m = new Map();
    (employees || []).forEach(e => m.set(e.id, e));
    return m;
  }, [employees]);
  const onImport = async () => {
    if (!csvText.trim()) return message.warning('Paste CSV text or upload a file');
    setImporting(true);
    try {
      await hrAPI.importAttendanceCSV(csvText);
      message.success('Attendance imported');
      setCsvText('');
      loadAttendance();
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to import');
    } finally {
      setImporting(false);
    }
  };
  const loadRule = async empId => {
    try {
      const {
        data
      } = await hrAPI.getTimeRules({
        employee_id: empId
      });
      const r = (data || [])[0];
      ruleForm.setFieldsValue({
        daily_hours: r?.daily_hours ?? 8,
        grace_minutes: r?.grace_minutes ?? 0,
        overtime_rate: r?.overtime_rate ?? 0,
        work_start: r?.work_start ? dayjs(r.work_start, 'HH:mm') : null,
        work_end: r?.work_end ? dayjs(r.work_end, 'HH:mm') : null
      });
    } catch (_) {}
  };
  const saveRule = async () => {
    if (!selectedEmployeeId) return message.warning('Select employee');
    const v = await ruleForm.validateFields();
    const payload = {
      employee_id: selectedEmployeeId,
      daily_hours: v.daily_hours,
      grace_minutes: v.grace_minutes,
      overtime_rate: v.overtime_rate,
      work_start: v.work_start ? v.work_start.format('HH:mm') : null,
      work_end: v.work_end ? v.work_end.format('HH:mm') : null
    };
    try {
      await hrAPI.upsertTimeRule(payload);
      message.success('Time rule saved');
    } catch (e) {
      message.error(e?.response?.data?.error || 'Failed to save rule');
    }
  };
  const calcOvertime = async () => {
    if (!selectedEmployeeId) return message.warning('Select employee');
    if (!(dateRange?.length === 2)) return message.warning('Select a date range');
    try {
      const {
        data
      } = await hrAPI.calculateOvertime({
        employee_id: selectedEmployeeId,
        from: dateRange[0].toISOString(),
        to: dateRange[1].toISOString()
      });
      setOvertime(data || null);
    } catch (_) {
      message.error('Failed to calculate overtime');
    }
  };
  const columns = [{
    title: t("auto.date"),
    dataIndex: 'attendance_date',
    key: 'attendance_date'
  }, {
    title: t("auto.employee"),
    key: 'employee',
    render: (_, r) => employeeById.get(r.employee_id)?.full_name || `#${r.employee_id}`
  }, {
    title: t("auto.code"),
    key: 'code',
    render: (_, r) => employeeById.get(r.employee_id)?.employee_code || '-'
  }, {
    title: t("auto.check_in"),
    dataIndex: 'check_in',
    key: 'check_in'
  }, {
    title: t("auto.check_out"),
    dataIndex: 'check_out',
    key: 'check_out'
  }, {
    title: t("auto.hours"),
    dataIndex: 'hours',
    key: 'hours'
  }, {
    title: t("auto.source"),
    dataIndex: 'source',
    key: 'source'
  }];
  return <Space orientation="vertical" size="large" style={{
    width: '100%'
  }}>
      <Title level={4} style={{
      margin: 0
    }}>{t("auto.attendance")}</Title>
      <Space>
        <DatePicker.RangePicker onChange={vals => setDateRange(vals)} />
        <Button onClick={loadAttendance}>{t("auto.refresh")}</Button>
      </Space>
      <Table rowKey="id" loading={loading} dataSource={attendance} columns={columns} pagination={{
      pageSize: 10
    }} />
      <div style={{
      borderTop: '1px solid #f0f0f0',
      paddingTop: 16
    }}>
        <Title level={5}>{t("auto.import_from_fingerprint_csv")}</Title>
        <Space orientation="vertical" style={{
        width: '100%'
      }}>
          <Upload accept=".csv" beforeUpload={file => {
          const reader = new FileReader();
          reader.onload = e => setCsvText(String(e.target.result || ''));
          reader.readAsText(file);
          return false; // prevent upload
        }}>
            <Button>{t("auto.upload_csv")}</Button>
          </Upload>
          <Input.TextArea rows={6} placeholder={t("auto.employee_code_date_check_in_ch")} value={csvText} onChange={e => setCsvText(e.target.value)} />
          <Button type="primary" loading={importing} onClick={onImport}>{t("auto.import")}</Button>
        </Space>
      </div>
      <div style={{
      borderTop: '1px solid #f0f0f0',
      paddingTop: 16
    }}>
        <Title level={5}>{t("auto.time_rules_overtime")}</Title>
        <Space orientation="vertical" style={{
        width: '100%'
      }}>
          <Space>
            <Select style={{
            width: 240
          }} placeholder={t("auto.select_employee")} options={(employees || []).map(e => ({
            value: e.id,
            label: `${e.full_name} (${e.employee_code || '-'})`
          }))} value={selectedEmployeeId} onChange={v => {
            setSelectedEmployeeId(v);
            loadRule(v);
          }} />
            <Button onClick={calcOvertime}>{t("auto.calculate_overtime")}</Button>
          </Space>
          <Form layout="inline" form={ruleForm} initialValues={{
          daily_hours: 8,
          grace_minutes: 0,
          overtime_rate: 0
        }}>
            <Form.Item name="daily_hours" label={t("auto.daily_hours")}><InputNumber step={0.25} style={{
              width: 120
            }} /></Form.Item>
            <Form.Item name="grace_minutes" label={t("auto.grace_minutes")}><InputNumber step={5} style={{
              width: 120
            }} /></Form.Item>
            <Form.Item name="overtime_rate" label={t("auto.overtime_rate")}><InputNumber step={0.5} style={{
              width: 140
            }} /></Form.Item>
            <Form.Item name="work_start" label={t("auto.start")}><TimePicker format="HH:mm" /></Form.Item>
            <Form.Item name="work_end" label={t("auto.end")}><TimePicker format="HH:mm" /></Form.Item>
            <Form.Item><Button type="primary" onClick={saveRule}>{t("auto.save_rule")}</Button></Form.Item>
          </Form>
          {overtime && <div>
              <Space>
                <Tag color="blue">{t("auto.hours")}{Number(overtime?.totals?.hours || 0).toFixed(2)}</Tag>
                <Tag color="orange">{t("auto.overtime_hours")}{Number(overtime?.totals?.overtime_hours || 0).toFixed(2)}</Tag>
                <Tag color="green">{t("auto.overtime_amount")}{Number(overtime?.totals?.overtime_amount || 0).toFixed(2)}</Tag>
              </Space>
              <Table size="small" rowKey={r => `${r.date}`} dataSource={overtime.details || []} columns={[{
            title: t("auto.date"),
            dataIndex: 'date',
            key: 'date'
          }, {
            title: t("auto.hours"),
            dataIndex: 'hours',
            key: 'hours'
          }, {
            title: t("auto.ot_hours"),
            dataIndex: 'overtime_hours',
            key: 'overtime_hours'
          }, {
            title: t("auto.ot_amount"),
            dataIndex: 'overtime_amount',
            key: 'overtime_amount',
            render: v => Number(v || 0).toFixed(2)
          }]} pagination={{
            pageSize: 6
          }} />
            </div>}
        </Space>
      </div>
    </Space>;
};
const LeaveTab = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = React.useState(false);
  const [requests, setRequests] = React.useState([]);
  const [employees, setEmployees] = React.useState([]);
  const [form] = Form.useForm();
  const {
    user,
    hasRole,
    hasPermission
  } = useAuth();
  const [fileList, setFileList] = React.useState([]);
  const [attachmentURL, setAttachmentURL] = React.useState(null);
  const [approveVisible, setApproveVisible] = React.useState(false);
  const [approveForm] = Form.useForm();
  const [approveAction, setApproveAction] = React.useState('APPROVE');
  const [approving, setApproving] = React.useState(null);
  const loadAll = async () => {
    setLoading(true);
    try {
      const [{
        data: reqs
      }, {
        data: emps
      }] = await Promise.all([hrAPI.listLeaveRequests(), hrAPI.getEmployees()]);
      setRequests(reqs || []);
      setEmployees(emps || []);
    } catch (e) {
      message.error('Failed to load leave data');
    } finally {
      setLoading(false);
    }
  };
  React.useEffect(() => {
    loadAll();
  }, []);
  const onCreate = async () => {
    try {
      const v = await form.validateFields();
      let url = attachmentURL;
      if (!url && fileList.length) {
        const file = fileList[0]?.originFileObj || fileList[0];
        const {
          data
        } = await uploadAPI.uploadImage(file);
        url = data?.url || data?.path || null;
      }
      await hrAPI.createLeaveRequest({
        ...v,
        attachment_url: url
      });
      message.success('Leave request submitted');
      form.resetFields();
      setFileList([]);
      setAttachmentURL(null);
      loadAll();
    } catch (e) {
      if (e?.errorFields) return;
      message.error(e?.response?.data?.error || 'Failed to submit');
    }
  };
  const updateStatus = async (r, status) => {
    try {
      await hrAPI.updateLeaveRequest(r.id, {
        status,
        approver_role: user?.role || null,
        approved_by: user?.id || null
      });
      message.success(`Marked as ${status}`);
      loadAll();
    } catch (e) {
      message.error('Failed to update status');
    }
  };
  const stageRoles = {
    MANAGER: ['production_manager'],
    HR: ['admin'],
    EXECUTIVE: ['admin']
  };
  const canApproveStage = r => {
    const stage = String(r.approval_stage || 'MANAGER').toUpperCase();
    const roles = stageRoles[stage] || [];
    return hasRole(roles) || hasPermission('hr_leave', 'approve');
  };
  const openApproveModal = (r, action) => {
    setApproving(r);
    setApproveAction(action);
    approveForm.resetFields();
    setApproveVisible(true);
  };
  const onConfirmApprove = async () => {
    try {
      const v = await approveForm.validateFields();
      await hrAPI.updateLeaveRequest(approving.id, {
        action: approveAction,
        approval_note: v.note || null,
        approver_role: user?.role || null,
        approved_by: user?.id || null
      });
      message.success(approveAction === 'APPROVE' ? 'Approved' : 'Rejected');
      setApproveVisible(false);
      setApproving(null);
      approveForm.resetFields();
      loadAll();
    } catch (e) {
      if (e?.errorFields) return; // validation error
      message.error(e?.response?.data?.error || 'Failed to update approval');
    }
  };
  const columns = [{
    title: t("auto.employee"),
    key: 'employee',
    render: (_, r) => employees.find(e => e.id === r.employee_id)?.full_name || `#${r.employee_id}`
  }, {
    title: t("auto.type"),
    dataIndex: 'type',
    key: 'type'
  }, {
    title: t("auto.start"),
    dataIndex: 'start_date',
    key: 'start_date'
  }, {
    title: t("auto.end"),
    dataIndex: 'end_date',
    key: 'end_date'
  }, {
    title: t("auto.stage"),
    dataIndex: 'approval_stage',
    key: 'approval_stage',
    render: v => String(v || 'MANAGER')
  }, {
    title: t("auto.status"),
    dataIndex: 'status',
    key: 'status',
    render: v => <Tag color={String(v).toUpperCase() === 'APPROVED' ? 'green' : String(v).toUpperCase() === 'REJECTED' ? 'red' : 'orange'}>{String(v)}</Tag>
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, r) => {
      const isPending = String(r.status || '').toUpperCase() === 'PENDING';
      if (!isPending || !canApproveStage(r)) return null;
      return <Space>
            <Button onClick={() => openApproveModal(r, 'APPROVE')}>{t("auto.approve")}</Button>
            <Button danger onClick={() => openApproveModal(r, 'REJECT')}>{t("auto.reject")}</Button>
          </Space>;
    }
  }];
  return <Space orientation="vertical" size="large" style={{
    width: '100%'
  }}>
      <Title level={4} style={{
      margin: 0
    }}>{t("auto.leave_requests")}</Title>
      <Table rowKey="id" loading={loading} dataSource={requests} columns={columns} pagination={{
      pageSize: 8
    }} />
      <div style={{
      borderTop: '1px solid #f0f0f0',
      paddingTop: 16
    }}>
        <Title level={5}>{t("auto.new_request")}</Title>
        <Form layout="inline" form={form} initialValues={{
        type: 'VACATION'
      }}>
          <Form.Item name="employee_id" label={t("auto.employee")} rules={[{
          required: true
        }]}>
            <Select style={{
            width: 220
          }} options={(employees || []).map(e => ({
            value: e.id,
            label: `${e.full_name} (${e.employee_code || '-'})`
          }))} />
          </Form.Item>
          <Form.Item name="type" label={t("auto.type")} rules={[{
          required: true
        }]}>
            <Select style={{
            width: 140
          }} options={[{
            value: 'VACATION',
            label: t("auto.vacation")
          }, {
            value: 'SICK',
            label: t("auto.sick")
          }]} />
          </Form.Item>
          <Form.Item name="start_date" label={t("auto.start")} rules={[{
          required: true
        }]}>
            <DatePicker />
          </Form.Item>
          <Form.Item name="end_date" label={t("auto.end")} rules={[{
          required: true
        }]}>
            <DatePicker />
          </Form.Item>
          <Form.Item name="reason" label={t("auto.reason")}>
            <Input style={{
            width: 220
          }} />
          </Form.Item>
          <Form.Item label={t("auto.medical_note")}>
            <Upload fileList={fileList} onChange={({
            fileList
          }) => setFileList(fileList)} beforeUpload={() => false}>
              <Button>{t("auto.attach")}</Button>
            </Upload>
          </Form.Item>
          <Form.Item>
            <Button type="primary" onClick={onCreate}>{t("auto.submit")}</Button>
          </Form.Item>
        </Form>
      </div>
      <Modal title={approveAction === 'APPROVE' ? 'Approve Leave' : 'Reject Leave'} open={approveVisible} onCancel={() => {
      setApproveVisible(false);
      setApproving(null);
    }} onOk={onConfirmApprove} okText={approveAction === 'APPROVE' ? 'Approve' : 'Reject'}>
        <Form form={approveForm} layout="vertical">
          <Form.Item label={t("auto.current_stage")}>
            <Tag>{String(approving?.approval_stage || 'MANAGER')}</Tag>
          </Form.Item>
          <Form.Item name="note" label={approveAction === 'APPROVE' ? 'Approval Note' : 'Rejection Note'} rules={[{
          required: false
        }]}>
            <Input.TextArea rows={3} placeholder={t("auto.optional_note")} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>;
};
const HolidaysTab = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = React.useState(false);
  const [holidays, setHolidays] = React.useState([]);
  const [form] = Form.useForm();
  const [csvText, setCsvText] = React.useState('');
  const [importing, setImporting] = React.useState(false);
  const [editVisible, setEditVisible] = React.useState(false);
  const [editForm] = Form.useForm();
  const [editing, setEditing] = React.useState(null);
  const load = async () => {
    setLoading(true);
    try {
      const {
        data
      } = await hrAPI.listHolidays();
      setHolidays(data || []);
    } catch (_) {
      message.error('Failed to load holidays');
    } finally {
      setLoading(false);
    }
  };
  React.useEffect(() => {
    load();
  }, []);
  const onCreate = async () => {
    try {
      const v = await form.validateFields();
      await hrAPI.createHoliday({
        ...v,
        is_paid: v.is_paid ? 1 : 0
      });
      message.success('Holiday added');
      form.resetFields();
      load();
    } catch (e) {
      if (e?.errorFields) return;
      message.error('Failed to add holiday');
    }
  };
  const onDelete = async r => {
    try {
      await hrAPI.deleteHoliday(r.id);
      message.success('Deleted');
      load();
    } catch (_) {
      message.error('Failed to delete');
    }
  };
  const onEdit = r => {
    setEditing(r);
    editForm.setFieldsValue({
      holiday_date: r.holiday_date ? dayjs(r.holiday_date) : null,
      name: r.name,
      is_paid: !!r.is_paid,
      region: r.region || ''
    });
    setEditVisible(true);
  };
  const onUpdate = async () => {
    try {
      const v = await editForm.validateFields();
      const payload = {
        holiday_date: v.holiday_date ? v.holiday_date.format('YYYY-MM-DD') : null,
        name: v.name,
        is_paid: v.is_paid ? 1 : 0,
        region: v.region || null
      };
      await hrAPI.updateHoliday(editing.id, payload);
      message.success('Holiday updated');
      setEditVisible(false);
      setEditing(null);
      editForm.resetFields();
      load();
    } catch (e) {
      if (e?.errorFields) return;
      message.error('Failed to update holiday');
    }
  };
  const columns = [{
    title: t("auto.date"),
    dataIndex: 'holiday_date',
    key: 'holiday_date'
  }, {
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name'
  }, {
    title: t("auto.paid"),
    dataIndex: 'is_paid',
    key: 'is_paid',
    render: v => {
      return v ? <Tag color="green">{t("auto.yes")}</Tag> : <Tag color="red">{t("auto.no")}</Tag>;
    }
  }, {
    title: t("auto.region"),
    dataIndex: 'region',
    key: 'region'
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, r) => {
      return <Space>
          <Button onClick={() => onEdit(r)}>{t("auto.edit")}</Button>
          <Popconfirm title={t("auto.delete_this_holiday")} onConfirm={() => onDelete(r)}>
            <Button danger>{t("auto.delete")}</Button>
          </Popconfirm>
        </Space>;
    }
  }];
  return <Space orientation="vertical" size="large" style={{
    width: '100%'
  }}>
      <Title level={4} style={{
      margin: 0
    }}>{t("auto.holidays")}</Title>
      <Table rowKey="id" loading={loading} dataSource={holidays} columns={columns} pagination={{
      pageSize: 8
    }} />
      <div style={{
      borderTop: '1px solid #f0f0f0',
      paddingTop: 16
    }}>
        <Title level={5}>{t("auto.add_holiday")}</Title>
        <Form layout="inline" form={form}>
          <Form.Item name="holiday_date" label={t("auto.date")} rules={[{
          required: true
        }]}>
            <DatePicker />
          </Form.Item>
          <Form.Item name="name" label={t("auto.name")} rules={[{
          required: true
        }]}>
            <Input style={{
            width: 220
          }} />
          </Form.Item>
          <Form.Item name="is_paid" label={t("auto.paid")} valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item name="region" label={t("auto.region")}>
            <Input style={{
            width: 180
          }} />
          </Form.Item>
          <Form.Item>
            <Button type="primary" onClick={onCreate}>{t("auto.add")}</Button>
          </Form.Item>
        </Form>
        <div style={{
        marginTop: 16
      }}>
          <Title level={5}>{t("auto.bulk_import")}</Title>
          <Space orientation="vertical" style={{
          width: '100%'
        }}>
            <Upload accept=".csv" beforeUpload={file => {
            const reader = new FileReader();
            reader.onload = e => setCsvText(String(e.target.result || ''));
            reader.readAsText(file);
            return false;
          }}>
              <Button>{t("auto.upload_csv")}</Button>
            </Upload>
            <Input.TextArea rows={4} placeholder={t("auto.date_name_is_paid_region_n2025")} value={csvText} onChange={e => setCsvText(e.target.value)} />
            <Button type="primary" loading={importing} onClick={async () => {
            if (!csvText.trim()) return message.warning('Paste CSV');
            setImporting(true);
            try {
              await hrAPI.importHolidaysCSV(csvText);
              message.success('Holidays imported');
              setCsvText('');
              load();
            } catch (e) {
              message.error(e?.response?.data?.error || 'Failed to import');
            } finally {
              setImporting(false);
            }
          }}>{t("auto.import")}</Button>
          </Space>
        </div>
      </div>
      <Modal title={t("auto.edit_holiday")} open={editVisible} onCancel={() => {
      setEditVisible(false);
      setEditing(null);
    }} onOk={onUpdate} okText={t("auto.save")}>
        <Form form={editForm} layout="vertical">
          <Form.Item name="holiday_date" label={t("auto.date")} rules={[{
          required: true
        }]}>
            <DatePicker style={{
            width: '100%'
          }} />
          </Form.Item>
          <Form.Item name="name" label={t("auto.name")} rules={[{
          required: true
        }]}>
            <Input />
          </Form.Item>
          <Form.Item name="is_paid" label={t("auto.paid")} valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item name="region" label={t("auto.region")}>
            <Input />
          </Form.Item>
        </Form>
      </Modal>
    </Space>;
};
const InsuranceTab = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = React.useState(false);
  const [items, setItems] = React.useState([]);
  const [employees, setEmployees] = React.useState([]);
  const [form] = Form.useForm();
  const [renewRange, setRenewRange] = React.useState([]);
  const [renewals, setRenewals] = React.useState([]);
  const [editVisible, setEditVisible] = React.useState(false);
  const [editForm] = Form.useForm();
  const [editing, setEditing] = React.useState(null);
  const loadAll = async () => {
    setLoading(true);
    try {
      const [{
        data: ins
      }, {
        data: emps
      }] = await Promise.all([hrAPI.listInsurance(), hrAPI.getEmployees()]);
      setItems(ins || []);
      setEmployees(emps || []);
    } catch (_) {
      message.error('Failed to load insurance');
    } finally {
      setLoading(false);
    }
  };
  React.useEffect(() => {
    loadAll();
  }, []);
  React.useEffect(() => {
    (async () => {
      if (renewRange?.length === 2) {
        try {
          const {
            data
          } = await hrAPI.listInsuranceRenewals({
            from: renewRange[0].toISOString(),
            to: renewRange[1].toISOString()
          });
          setRenewals(data || []);
        } catch (_) {}
      }
    })();
  }, [renewRange]);
  const onCreate = async () => {
    try {
      const v = await form.validateFields();
      await hrAPI.createInsurance(v);
      message.success('Insurance added');
      form.resetFields();
      loadAll();
    } catch (e) {
      if (e?.errorFields) return;
      message.error('Failed to add insurance');
    }
  };
  const onDelete = async r => {
    try {
      await hrAPI.deleteInsurance(r.id);
      message.success('Deleted');
      loadAll();
    } catch (_) {
      message.error('Failed to delete');
    }
  };
  const onEdit = r => {
    setEditing(r);
    editForm.setFieldsValue({
      employee_id: r.employee_id,
      provider: r.provider,
      policy_no: r.policy_no,
      start_date: r.start_date ? dayjs(r.start_date) : null,
      end_date: r.end_date ? dayjs(r.end_date) : null,
      premium_amount: r.premium_amount,
      company_contribution: r.company_contribution,
      employee_contribution: r.employee_contribution,
      renewal_reminder_date: r.renewal_reminder_date ? dayjs(r.renewal_reminder_date) : null
    });
    setEditVisible(true);
  };
  const onUpdate = async () => {
    try {
      const v = await editForm.validateFields();
      const payload = {
        employee_id: v.employee_id,
        provider: v.provider,
        policy_no: v.policy_no,
        start_date: v.start_date ? v.start_date.format('YYYY-MM-DD') : null,
        end_date: v.end_date ? v.end_date.format('YYYY-MM-DD') : null,
        premium_amount: v.premium_amount,
        company_contribution: v.company_contribution,
        employee_contribution: v.employee_contribution,
        renewal_reminder_date: v.renewal_reminder_date ? v.renewal_reminder_date.format('YYYY-MM-DD') : null
      };
      await hrAPI.updateInsurance(editing.id, payload);
      message.success('Insurance updated');
      setEditVisible(false);
      setEditing(null);
      editForm.resetFields();
      loadAll();
    } catch (e) {
      if (e?.errorFields) return;
      message.error('Failed to update insurance');
    }
  };
  const columns = [{
    title: t("auto.employee"),
    key: 'employee',
    render: (_, r) => employees.find(e => e.id === r.employee_id)?.full_name || `#${r.employee_id}`
  }, {
    title: t("auto.provider"),
    dataIndex: 'provider',
    key: 'provider'
  }, {
    title: t("auto.policy_no"),
    dataIndex: 'policy_no',
    key: 'policy_no'
  }, {
    title: t("auto.start"),
    dataIndex: 'start_date',
    key: 'start_date'
  }, {
    title: t("auto.end"),
    dataIndex: 'end_date',
    key: 'end_date'
  }, {
    title: t("auto.renewal_reminder"),
    dataIndex: 'renewal_reminder_date',
    key: 'renewal_reminder_date'
  }, {
    title: t("auto.premium"),
    dataIndex: 'premium_amount',
    key: 'premium_amount',
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.company"),
    dataIndex: 'company_contribution',
    key: 'company_contribution',
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.employee"),
    dataIndex: 'employee_contribution',
    key: 'employee_contribution',
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, r) => {
      return <Space>
          <Button onClick={() => onEdit(r)}>{t("auto.edit")}</Button>
          <Popconfirm title={t("auto.delete_this_record")} onConfirm={() => onDelete(r)}>
            <Button danger>{t("auto.delete")}</Button>
          </Popconfirm>
        </Space>;
    }
  }];
  return <Space orientation="vertical" size="large" style={{
    width: '100%'
  }}>
      <Title level={4} style={{
      margin: 0
    }}>{t("auto.insurance")}</Title>
      <Table rowKey="id" loading={loading} dataSource={items} columns={columns} pagination={{
      pageSize: 8
    }} />
      <div style={{
      borderTop: '1px solid #f0f0f0',
      paddingTop: 16
    }}>
        <Title level={5}>{t("auto.add_insurance")}</Title>
        <Form layout="inline" form={form}>
          <Form.Item name="employee_id" label={t("auto.employee")} rules={[{
          required: true
        }]}>
            <Select style={{
            width: 220
          }} options={(employees || []).map(e => ({
            value: e.id,
            label: `${e.full_name} (${e.employee_code || '-'})`
          }))} />
          </Form.Item>
          <Form.Item name="provider" label={t("auto.provider")}>
            <Input style={{
            width: 180
          }} />
          </Form.Item>
          <Form.Item name="policy_no" label={t("auto.policy_no")}>
            <Input style={{
            width: 160
          }} />
          </Form.Item>
          <Form.Item name="start_date" label={t("auto.start")}>
            <DatePicker />
          </Form.Item>
          <Form.Item name="end_date" label={t("auto.end")}>
            <DatePicker />
          </Form.Item>
          <Form.Item name="premium_amount" label={t("auto.premium")}>
            <InputNumber style={{
            width: 120
          }} />
          </Form.Item>
          <Form.Item name="company_contribution" label={t("auto.company")}>
            <InputNumber style={{
            width: 120
          }} />
          </Form.Item>
          <Form.Item name="employee_contribution" label={t("auto.employee")}>
            <InputNumber style={{
            width: 120
          }} />
          </Form.Item>
          <Form.Item name="renewal_reminder_date" label={t("auto.renewal_reminder")}>
            <DatePicker />
          </Form.Item>
          <Form.Item>
            <Button type="primary" onClick={onCreate}>{t("auto.add")}</Button>
          </Form.Item>
        </Form>
        <div style={{
        marginTop: 16
      }}>
          <Title level={5}>{t("auto.upcoming_renewals")}</Title>
          <Space>
            <DatePicker.RangePicker onChange={vals => setRenewRange(vals)} />
          </Space>
          <Table style={{
          marginTop: 8
        }} rowKey="id" dataSource={renewals} columns={[{
          title: t("auto.employee"),
          key: 'employee',
          render: (_, r) => employees.find(e => e.id === r.employee_id)?.full_name || `#${r.employee_id}`
        }, {
          title: t("auto.provider"),
          dataIndex: 'provider',
          key: 'provider'
        }, {
          title: t("auto.policy_no"),
          dataIndex: 'policy_no',
          key: 'policy_no'
        }, {
          title: t("auto.end"),
          dataIndex: 'end_date',
          key: 'end_date'
        }, {
          title: t("auto.reminder"),
          dataIndex: 'renewal_reminder_date',
          key: 'renewal_reminder_date'
        }]} pagination={{
          pageSize: 6
        }} />
        </div>
      </div>
      <Modal title={t("auto.edit_insurance")} open={editVisible} onCancel={() => {
      setEditVisible(false);
      setEditing(null);
    }} onOk={onUpdate} okText={t("auto.save")}>
        <Form form={editForm} layout="vertical">
          <Form.Item name="employee_id" label={t("auto.employee")} rules={[{
          required: true
        }]}>
            <Select style={{
            width: '100%'
          }} options={(employees || []).map(e => ({
            value: e.id,
            label: `${e.full_name} (${e.employee_code || '-'})`
          }))} />
          </Form.Item>
          <Form.Item name="provider" label={t("auto.provider")}>
            <Input />
          </Form.Item>
          <Form.Item name="policy_no" label={t("auto.policy_no")}>
            <Input />
          </Form.Item>
          <Form.Item name="start_date" label={t("auto.start")}>
            <DatePicker style={{
            width: '100%'
          }} />
          </Form.Item>
          <Form.Item name="end_date" label={t("auto.end")}>
            <DatePicker style={{
            width: '100%'
          }} />
          </Form.Item>
          <Form.Item name="premium_amount" label={t("auto.premium")}>
            <InputNumber style={{
            width: '100%'
          }} />
          </Form.Item>
          <Form.Item name="company_contribution" label={t("auto.company")}>
            <InputNumber style={{
            width: '100%'
          }} />
          </Form.Item>
          <Form.Item name="employee_contribution" label={t("auto.employee")}>
            <InputNumber style={{
            width: '100%'
          }} />
          </Form.Item>
          <Form.Item name="renewal_reminder_date" label={t("auto.renewal_reminder")}>
            <DatePicker style={{
            width: '100%'
          }} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>;
};
const AllowancesTab = () => {
  const {
    t
  } = useLocalization();
  const [loading, setLoading] = React.useState(false);
  const [items, setItems] = React.useState([]);
  const [employees, setEmployees] = React.useState([]);
  const [form] = Form.useForm();
  const [editVisible, setEditVisible] = React.useState(false);
  const [editForm] = Form.useForm();
  const [editing, setEditing] = React.useState(null);
  const loadAll = async () => {
    setLoading(true);
    try {
      const [{
        data: rows
      }, {
        data: emps
      }] = await Promise.all([hrAPI.listAllowances(), hrAPI.getEmployees()]);
      setItems(rows || []);
      setEmployees(emps || []);
    } catch (_) {
      message.error('Failed to load allowances');
    } finally {
      setLoading(false);
    }
  };
  React.useEffect(() => {
    loadAll();
  }, []);
  const onCreate = async () => {
    try {
      const v = await form.validateFields();
      await hrAPI.createAllowance(v);
      message.success('Allowance added');
      form.resetFields();
      loadAll();
    } catch (e) {
      if (e?.errorFields) return;
      message.error('Failed to add allowance');
    }
  };
  const onDelete = async r => {
    try {
      await hrAPI.deleteAllowance(r.id);
      message.success('Deleted');
      loadAll();
    } catch (_) {
      message.error('Failed to delete');
    }
  };
  const onEdit = r => {
    setEditing(r);
    editForm.setFieldsValue({
      employee_id: r.employee_id,
      name: r.name,
      amount: r.amount,
      recurring_type: r.recurring_type || 'NONE',
      effective_start_date: r.effective_start_date ? dayjs(r.effective_start_date) : null,
      effective_end_date: r.effective_end_date ? dayjs(r.effective_end_date) : null
    });
    setEditVisible(true);
  };
  const onUpdate = async () => {
    try {
      const v = await editForm.validateFields();
      const payload = {
        employee_id: v.employee_id,
        name: v.name,
        amount: v.amount,
        recurring_type: v.recurring_type,
        effective_start_date: v.effective_start_date ? v.effective_start_date.format('YYYY-MM-DD') : null,
        effective_end_date: v.effective_end_date ? v.effective_end_date.format('YYYY-MM-DD') : null
      };
      await hrAPI.updateAllowance(editing.id, payload);
      message.success('Allowance updated');
      setEditVisible(false);
      setEditing(null);
      editForm.resetFields();
      loadAll();
    } catch (e) {
      if (e?.errorFields) return;
      message.error('Failed to update allowance');
    }
  };
  const columns = [{
    title: t("auto.employee"),
    key: 'employee',
    render: (_, r) => employees.find(e => e.id === r.employee_id)?.full_name || `#${r.employee_id}`
  }, {
    title: t("auto.name"),
    dataIndex: 'name',
    key: 'name'
  }, {
    title: t("auto.amount"),
    dataIndex: 'amount',
    key: 'amount',
    render: v => Number(v || 0).toFixed(2)
  }, {
    title: t("auto.recurring"),
    dataIndex: 'recurring_type',
    key: 'recurring_type'
  }, {
    title: t("auto.effective_from"),
    dataIndex: 'effective_start_date',
    key: 'effective_start_date'
  }, {
    title: t("auto.effective_to"),
    dataIndex: 'effective_end_date',
    key: 'effective_end_date'
  }, {
    title: t("auto.actions"),
    key: 'actions',
    render: (_, r) => {
      return <Space>
          <Button onClick={() => onEdit(r)}>{t("auto.edit")}</Button>
          <Popconfirm title={t("auto.delete_this_allowance")} onConfirm={() => onDelete(r)}>
            <Button danger>{t("auto.delete")}</Button>
          </Popconfirm>
        </Space>;
    }
  }];
  return <Space orientation="vertical" size="large" style={{
    width: '100%'
  }}>
      <Title level={4} style={{
      margin: 0
    }}>{t("auto.allowances")}</Title>
      <Table rowKey="id" loading={loading} dataSource={items} columns={columns} pagination={{
      pageSize: 8
    }} />
      <div style={{
      borderTop: '1px solid #f0f0f0',
      paddingTop: 16
    }}>
        <Title level={5}>{t("auto.add_allowance")}</Title>
        <Form layout="inline" form={form} initialValues={{
        recurring_type: 'MONTHLY'
      }}>
          <Form.Item name="employee_id" label={t("auto.employee")} rules={[{
          required: true
        }]}>
            <Select style={{
            width: 220
          }} options={(employees || []).map(e => ({
            value: e.id,
            label: `${e.full_name} (${e.employee_code || '-'})`
          }))} />
          </Form.Item>
          <Form.Item name="name" label={t("auto.name")} rules={[{
          required: true
        }]}>
            <Input style={{
            width: 180
          }} />
          </Form.Item>
          <Form.Item name="amount" label={t("auto.amount")} rules={[{
          required: true,
          type: 'number'
        }]}>
            <InputNumber style={{
            width: 140
          }} />
          </Form.Item>
          <Form.Item name="recurring_type" label={t("auto.recurring")}>
            <Select style={{
            width: 140
          }} options={[{
            value: 'MONTHLY',
            label: t("auto.monthly")
          }, {
            value: 'NONE',
            label: t("auto.none")
          }]} />
          </Form.Item>
          <Form.Item name="effective_start_date" label={t("auto.effective_from")}>
            <DatePicker />
          </Form.Item>
          <Form.Item name="effective_end_date" label={t("auto.effective_to")}>
            <DatePicker />
          </Form.Item>
          <Form.Item>
            <Button type="primary" onClick={onCreate}>{t("auto.add")}</Button>
          </Form.Item>
        </Form>
        <Modal title={t("auto.edit_allowance")} open={editVisible} onCancel={() => {
        setEditVisible(false);
        setEditing(null);
      }} onOk={onUpdate} okText={t("auto.save")}>
          <Form form={editForm} layout="vertical">
            <Form.Item name="employee_id" label={t("auto.employee")} rules={[{
            required: true
          }]}>
              <Select style={{
              width: '100%'
            }} options={(employees || []).map(e => ({
              value: e.id,
              label: `${e.full_name} (${e.employee_code || '-'})`
            }))} />
            </Form.Item>
            <Form.Item name="name" label={t("auto.name")} rules={[{
            required: true
          }]}>
              <Input />
            </Form.Item>
            <Form.Item name="amount" label={t("auto.amount")} rules={[{
            required: true
          }]}>
              <InputNumber style={{
              width: '100%'
            }} />
            </Form.Item>
            <Form.Item name="recurring_type" label={t("auto.recurring")}>
              <Select style={{
              width: '100%'
            }} options={[{
              value: 'MONTHLY',
              label: t("auto.monthly")
            }, {
              value: 'NONE',
              label: t("auto.none")
            }]} />
            </Form.Item>
            <Form.Item name="effective_start_date" label={t("auto.effective_from")}>
              <DatePicker style={{
              width: '100%'
            }} />
            </Form.Item>
            <Form.Item name="effective_end_date" label={t("auto.effective_to")}>
              <DatePicker style={{
              width: '100%'
            }} />
            </Form.Item>
          </Form>
        </Modal>
      </div>
    </Space>;
};