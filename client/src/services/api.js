import axios from 'axios';

// Resolve API base URL
const RAW_API_BASE_URL = (process.env.REACT_APP_API_URL || '/api');
const API_BASE_URL = RAW_API_BASE_URL.trim().replace(/\/+$/, '');
const API_ORIGIN = API_BASE_URL.replace(/\/api$/, '');

const api = axios.create({
  baseURL: API_BASE_URL,
});

// Attach Authorization header from localStorage for all requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Basic response interceptor to handle 401 and clear stale auth
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    if (status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
    }
    return Promise.reject(error);
  }
);

export const materialsAPI = {
  // Allow passing additional axios options like { signal }
  getAll: (params = {}, options = {}) => api.get('/materials', { params, ...options }),
  create: (data) => api.post('/materials', data),
  update: (id, data) => api.put(`/materials/${id}`, data),
  delete: (id) => api.delete(`/materials/${id}`),
  deleteAll: () => api.delete('/materials', { params: { all: true } }),
  search: (params = {}) => api.get('/materials/search', { params }),
  getPriceHistory: (id) => api.get(`/materials/${id}/price-history`),
  getPriceAtDate: (id, date) => api.get(`/materials/${id}/price-at-date`, { params: { date } }),
  importExcel: (formData) => api.post('/materials/import-excel', formData, {
    // Let axios set the proper multipart boundary automatically
    // Do NOT set Content-Type manually for FormData
  }),
  // Non-reset import with images: explicitly set reset=false to avoid deletion
  // This ensures the "Import Materials (images + units)" button does NOT wipe existing data
  importExcelWithImages: (formData) => api.post('/materials/reset-import-excel-with-images?reset=false', formData),
  resetImportExcelWithImages: (formData) => api.post('/materials/reset-import-excel-with-images', formData),
  downloadExcelTemplate: () => api.get('/exports/templates/materials/excel/download', { responseType: 'arraybuffer' }),
};

export const resolveImageUrl = (p) => {
  if (!p) return '';
  if (/^https?:\/\//i.test(p)) return p;
  return `${API_ORIGIN}${p.startsWith('/') ? p : `/${p}`}`;
};

export const bomsAPI = {
  getAll: (params = {}) => api.get('/boms', { params }),
  getById: (id) => api.get(`/boms/${id}`),
  getItems: (id) => api.get(`/boms/${id}/items`),
  create: (data) => api.post('/boms', data),
  update: (id, data) => api.put(`/boms/${id}`, data),
  delete: (id) => api.delete(`/boms/${id}`),
  addItem: (id, data) => api.post(`/boms/${id}/items`, data),
  bulkDelete: (bomIds = []) => api.post('/boms/bulk-delete', { ids: bomIds }),
  bulkUpdate: (updates = []) => api.post('/boms/bulk-update', { updates }),
  bulkExport: (bomIds = [], format = 'xlsx') => api.post('/boms/bulk-export', { ids: bomIds, format }, { responseType: 'arraybuffer' }),
  calculateCost: (id) => api.get(`/boms/${id}/calculate-cost`),
  generateOptimizedPDF: (id) => api.get(`/boms/${id}/print`, { responseType: 'arraybuffer' }),
  importPdf: (formData) => api.post('/boms/import-pdf', formData),
  importPdf: (formData) => api.post('/boms/import-pdf', formData),
  validateImport: (formData) => api.post('/boms/validate-import', formData),
  updateItem: (bomId, itemId, data) => api.put(`/boms/${bomId}/items/${itemId}`, data),
  deleteItem: (bomId, itemId) => api.delete(`/boms/${bomId}/items/${itemId}`),
};

export const categoriesAPI = {
  getCategories: (params = {}) => api.get('/categories', { params }),
  createCategory: (data) => api.post('/categories', data),
  updateCategory: (id, data) => api.put(`/categories/${id}`, data),
  deleteCategory: (id) => api.delete(`/categories/${id}`),
  createSubcategory: (categoryId, data) => api.post(`/categories/${categoryId}/subcategories`, data),
  // Expects data.category_id to be present when called with (subcategoryId, data)
  updateSubcategory: (subcategoryId, data) => api.put(`/categories/${data.category_id}/subcategories/${subcategoryId}`, data),
  deleteSubcategory: (categoryId, subcategoryId) => api.delete(`/categories/${categoryId}/subcategories/${subcategoryId}`),
};

export const ordersAPI = {
  getAll: (params = {}) => api.get('/orders', { params }),
  getById: (id) => api.get(`/orders/${id}`),
  create: (data) => api.post('/orders', data),
  update: (id, data) => api.put(`/orders/${id}`, data),
  delete: (id) => api.delete(`/orders/${id}`),
  getItems: (id) => api.get(`/orders/${id}/items`),
  calculateCost: (id) => api.get(`/orders/${id}/cost`),
  getMaterialRequirements: (id) => api.get(`/orders/${id}/material-requirements`),
  addItem: (orderId, data) => api.post(`/orders/${orderId}/items`, data),
  deleteItem: (orderId, itemId) => api.delete(`/orders/${orderId}/items/${itemId}`),
  // There is no PUT endpoint for order items; simulate update via delete + add when necessary.
  updateItem: async (orderId, itemId, data) => {
    // Attempt delete then add to emulate update semantics
    await api.delete(`/orders/${orderId}/items/${itemId}`);
    return api.post(`/orders/${orderId}/items`, data);
  },
};

export const reportsAPI = {
  getPurchaseOrders: (params = {}) => api.get('/reports/purchase-orders', { params }),
  getPurchaseOrder: (id) => api.get(`/reports/purchase-orders/${id}`),
  generatePurchaseOrder: (orderIds = []) => api.post('/reports/purchase-order', { order_ids: orderIds }),
  exportPurchaseOrderPDF: (poId) => api.get(`/reports/purchase-orders/${poId}/export/pdf`, { responseType: 'arraybuffer' }),
  exportPurchaseOrderExcel: (poId) => api.get(`/reports/purchase-orders/${poId}/export/excel`, { responseType: 'arraybuffer' }),
  getMaterialsUsage: (startDate, endDate) => api.get('/reports/materials-usage', { params: { start_date: startDate, end_date: endDate } }),
};

export const requisitionsAPI = {
  getAll: (params = {}) => api.get('/requisitions', { params }).then(r => r.data),
  getById: (id) => api.get(`/requisitions/${id}`).then(r => r.data),
  create: (data) => api.post('/requisitions', data).then(r => r.data),
  submit: (id) => api.post(`/requisitions/${id}/submit`).then(r => r.data),
  approve: (id, approvals) => api.post(`/requisitions/${id}/approve`, approvals).then(r => r.data),
  issue: (id, issues) => api.post(`/requisitions/${id}/issue`, issues).then(r => r.data),
  update: (id, data) => api.patch(`/requisitions/${id}`, data).then(r => r.data),
  delete: (id) => api.delete(`/requisitions/${id}`).then(r => r.data),
  exportIssuePDF: (id) => api.get(`/requisitions/${id}/export/issue-pdf`, { responseType: 'arraybuffer' }),
};

export const purchaseAPI = {
  // Backward-compatible list endpoints returning data directly
  listRequests: () => api.get('/purchase/requests').then(r => r.data),
  listOrders: () => api.get('/purchase/orders').then(r => r.data),
  listReceipts: () => api.get('/purchase/receipts').then(r => r.data),

  // Detail + mutations
  getRequest: (id) => api.get(`/purchase/requests/${id}`).then(r => r.data),
  createRequest: (payload) => api.post('/purchase/requests', payload),
  submitRequest: (id) => api.post(`/purchase/requests/${id}/submit`),
  approveRequest: (id, approvals) => api.post(`/purchase/requests/${id}/approve`, approvals),
  updateRequest: (id, data) => api.patch(`/purchase/requests/${id}`, data).then(r => r.data),
  deleteRequest: (id) => api.delete(`/purchase/requests/${id}`).then(r => r.data),

  // Orders
  getOrders: () => api.get('/purchase/orders'),
  getOrder: (id) => api.get(`/purchase/orders/${id}`).then(r => r.data),
  createOrder: (payload) => api.post('/purchase/orders', payload),
  sendOrder: (id, data = {}) => api.post(`/purchase/orders/${id}/send`, data),
  generatePOFromPR: (id, supplierId = null) => api.post(`/purchase/orders/generate-from-pr/${id}`, supplierId ? { supplier_id: supplierId } : {}).then(r => r.data),
  getEmailTemplates: () => api.get('/purchase/email-templates').then(r => r.data?.templates || []),
  updateOrder: (id, data) => api.patch(`/purchase/orders/${id}`, data),
  deleteOrder: (id) => api.delete(`/purchase/orders/${id}`),

  // Receipts
  getReceipts: () => api.get('/purchase/receipts'),
  createReceipt: (payload) => api.post('/purchase/receipts', payload),
  postReceipt: (id) => api.post(`/purchase/receipts/${id}/post`),
  deleteReceipt: (id) => api.delete(`/purchase/receipts/${id}`),
  exportReceiptPDF: (id) => api.get(`/purchase/receipts/${id}/export/pdf`, { responseType: 'arraybuffer' }),
};

export const suppliersAPI = {
  getAll: (params = {}) => api.get('/suppliers', { params }).then(r => r.data),
  getById: (id) => api.get(`/suppliers/${id}`).then(r => r.data),
  create: (data) => api.post('/suppliers', data).then(r => r.data),
  update: (id, data) => api.put(`/suppliers/${id}`, data).then(r => r.data),
  delete: (id) => api.delete(`/suppliers/${id}`).then(r => r.data),
  getMaterials: (id) => api.get(`/suppliers/${id}/materials`).then(r => r.data),
  addMaterial: (id, data) => api.post(`/suppliers/${id}/materials`, data).then(r => r.data),
  updateMaterial: (id, materialId, data) => api.put(`/suppliers/${id}/materials/${materialId}`, data).then(r => r.data),
  removeMaterial: (id, materialId) => api.delete(`/suppliers/${id}/materials/${materialId}`).then(r => r.data),
};

export const healthAPI = {
  check: () => api.get('/health'),
};

export const accountingAPI = {
  // Accounts and settings
  getAccounts: () => api.get('/accounting/accounts'),
  getAccount: (code) => api.get(`/accounting/accounts/${encodeURIComponent(code)}`),
  createAccount: (data) => api.post('/accounting/accounts', data),
  updateAccount: (code, data) => api.put(`/accounting/accounts/${encodeURIComponent(code)}`, data),
  deleteAccount: (code) => api.delete(`/accounting/accounts/${encodeURIComponent(code)}`),
  getSettings: () => api.get('/accounting/settings'),
  updateSetting: (key, value) => api.put(`/accounting/settings/${encodeURIComponent(key)}`, { value }),

  // Import/Export
  importAccounts: (formData) => api.post('/accounting/accounts/action/import', formData),
  exportAccounts: () => api.get('/accounting/accounts/export/data', { responseType: 'arraybuffer' }).then(r => r.data),
  getAccountTemplate: () => api.get('/accounting/accounts/template/download', { responseType: 'arraybuffer' }).then(r => r.data),

  // Periods
  getPeriods: () => api.get('/accounting/periods'),
  createPeriod: (data) => api.post('/accounting/periods', data),
  openPeriod: (id) => api.post(`/accounting/periods/${encodeURIComponent(id)}/open`),
  closePeriod: (id) => api.post(`/accounting/periods/${encodeURIComponent(id)}/close`),
  postOpeningBalance: (id, payload) => api.post(`/accounting/periods/${encodeURIComponent(id)}/opening-balance`, payload),

  // Journals  // Manual Journal
  getManualJournals: (params = {}) => api.get('/accounting/journal-entries', { params }),
  createManualJournal: (data) => api.post('/accounting/journal-entries', data),
  getManualJournal: (id) => api.get(`/accounting/journal-entries/${encodeURIComponent(id)}`),
  postManualJournal: (id) => api.post(`/accounting/journal-entries/${encodeURIComponent(id)}/post`),

  // Journal Import/Export
  importJournals: (formData) => api.post('/accounting/journal-entries/action/import', formData),
  exportJournals: () => api.get('/accounting/journal-entries/export/data', { responseType: 'arraybuffer' }).then(r => r.data),
  getJournalTemplate: () => api.get('/accounting/journal-entries/template/download', { responseType: 'arraybuffer' }).then(r => r.data),

  // Misc
  getExchangeRates: (params = {}) => api.get('/accounting/exchange-rates', { params }),

  // Journals and reports
  postInvoiceForReceipt: (id) => api.post(`/accounting/receipts/${encodeURIComponent(id)}/invoice`),
  getTrialBalance: ({ currency = 'EGP', from, to }) => api.get('/accounting/trial-balance', { params: { currency, from, to } }),
  getBalanceSheet: ({ currency = 'EGP', as_of }) => api.get('/accounting/balance-sheet', { params: { currency, as_of } }),
  getProfitLoss: ({ currency = 'EGP', from, to }) => api.get('/accounting/profit-loss', { params: { currency, from, to } }),
  getCashFlow: ({ currency = 'EGP', from, to }) => api.get('/accounting/cash-flow', { params: { currency, from, to } }),
  getLedger: ({ currency = 'EGP', from, to, account_code_prefix }) => api.get('/accounting/ledger', { params: { currency, from, to, account_code_prefix } }),
  getAccountLedger: (code, { currency = 'EGP', from, to, limit = 200, offset = 0 } = {}) =>
    api.get(`/accounting/accounts/${encodeURIComponent(code)}/ledger`, { params: { currency, from, to, limit, offset } }),

  // Invoices
  getInvoices: (params = {}) => api.get('/accounting/invoices', { params }),
  getInvoice: (id) => api.get(`/accounting/invoices/${encodeURIComponent(id)}`),
  createInvoice: (data) => api.post('/accounting/invoices', data),
  updateInvoice: (id, data) => api.put(`/accounting/invoices/${encodeURIComponent(id)}`, data),
  voidInvoice: (id) => api.delete(`/accounting/invoices/${encodeURIComponent(id)}`),
  postInvoice: (id) => api.post(`/accounting/invoices/${encodeURIComponent(id)}/post`),
  getOutstandingInvoices: (params = {}) => api.get('/accounting/invoices/outstanding', { params }),
  getOutstandingSalesInvoices: (params = {}) => api.get('/accounting/sales-invoices/outstanding', { params }),

  // Invoice Import/Export
  importInvoices: (formData) => api.post('/accounting/invoices/action/import', formData),
  exportInvoices: () => api.get('/accounting/invoices/export/data', { responseType: 'arraybuffer' }).then(r => r.data),
  getInvoiceTemplate: () => api.get('/accounting/invoices/template/download', { responseType: 'arraybuffer' }).then(r => r.data),

  // Sales invoices (AR)
  getSalesInvoices: (params = {}) => api.get('/accounting/sales-invoices', { params }),
  getSalesInvoice: (id) => api.get(`/accounting/sales-invoices/${encodeURIComponent(id)}`),
  createSalesInvoice: (data) => api.post('/accounting/sales-invoices', data),
  updateSalesInvoice: (id, data) => api.put(`/accounting/sales-invoices/${encodeURIComponent(id)}`, data),
  voidSalesInvoice: (id) => api.delete(`/accounting/sales-invoices/${encodeURIComponent(id)}`),
  postSalesInvoice: (id) => api.post(`/accounting/sales-invoices/${encodeURIComponent(id)}/post`),
  generateTestSalesInvoices: (payload) => api.post('/accounting/sales-invoices/generate-test', payload),

  // Sales Invoice Import/Export
  importSalesInvoices: (formData) => api.post('/accounting/sales-invoices/action/import', formData),
  exportSalesInvoices: () => api.get('/accounting/sales-invoices/export/data', { responseType: 'arraybuffer' }).then(r => r.data),
  getSalesInvoiceTemplate: () => api.get('/accounting/sales-invoices/template/download', { responseType: 'arraybuffer' }).then(r => r.data),

  // Aging
  getAgedPayables: ({ as_of, terms_days } = {}) => api.get('/accounting/aging/ap', { params: { as_of, terms_days } }),
  getAgedReceivables: ({ as_of, terms_days } = {}) => api.get('/accounting/aging/ar', { params: { as_of, terms_days } }),

  // Payments
  getPayments: (params = {}) => api.get('/accounting/payments', { params }),
  getPayment: (id) => api.get(`/accounting/payments/${encodeURIComponent(id)}`),
  createPayment: (data) => api.post('/accounting/payments', data),
  updatePayment: (id, data) => api.put(`/accounting/payments/${encodeURIComponent(id)}`, data),
  postPayment: (id) => api.post(`/accounting/payments/${encodeURIComponent(id)}/post`),
  voidPayment: (id) => api.post(`/accounting/payments/${encodeURIComponent(id)}/void`),
  getPaymentAllocations: (id) => api.get(`/accounting/payments/${encodeURIComponent(id)}/allocations`),
  setPaymentAllocations: (id, allocations) => api.post(`/accounting/payments/${encodeURIComponent(id)}/allocations`, { allocations }),

  // Payment Import/Export
  importPayments: (formData) => api.post('/accounting/payments/action/import', formData),
  exportPayments: () => api.get('/accounting/payments/export/data', { responseType: 'arraybuffer' }).then(r => r.data),
  getPaymentTemplate: () => api.get('/accounting/payments/template/download', { responseType: 'arraybuffer' }).then(r => r.data),
  // Bank reconciliation
  getBankStatements: () => api.get('/accounting/bank-statements'),
  createBankStatement: (data) => api.post('/accounting/bank-statements', data),
  getBankStatement: (id) => api.get(`/accounting/bank-statements/${encodeURIComponent(id)}`),
  addBankStatementLine: (id, data) => api.post(`/accounting/bank-statements/${encodeURIComponent(id)}/lines`, data),
  importBankStatement: (id, csv_text) => api.post(`/accounting/bank-statements/${encodeURIComponent(id)}/import`, { csv_text }),
  getUnmatchedBankLines: (id) => api.get(`/accounting/bank-statements/${encodeURIComponent(id)}/unmatched`),
  matchBankStatementLine: (id, payload) => api.post(`/accounting/bank-statements/${encodeURIComponent(id)}/match`, payload),

  // Bank Statement File Operations
  importBankStatements: (formData) => api.post('/accounting/bank-statements/action/import', formData),
  exportBankStatements: () => api.get('/accounting/bank-statements/export/data', { responseType: 'arraybuffer' }).then(r => r.data),
  getBankStatementTemplate: () => api.get('/accounting/bank-statements/template/download', { responseType: 'arraybuffer' }).then(r => r.data),
};

export const hrAPI = {
  // Employees
  getEmployees: (params = {}) => api.get('/hr/employees', { params }),
  createEmployee: (data) => api.post('/hr/employees', data),
  updateEmployee: (id, data) => api.put(`/hr/employees/${encodeURIComponent(id)}`, data),
  deleteEmployee: (id) => api.delete(`/hr/employees/${encodeURIComponent(id)}`),

  // Payroll
  getPayrollRuns: (params = {}) => api.get('/hr/payroll-runs', { params }),
  getPayrollRunItems: (id) => api.get(`/hr/payroll-runs/${encodeURIComponent(id)}/items`).then(r => r.data),
  createPayrollRun: (data) => api.post('/hr/payroll-runs', data),
  postPayrollRun: (id) => api.post(`/hr/payroll-runs/${encodeURIComponent(id)}/post`),

  // Attendance
  listAttendance: (params = {}) => api.get('/hr/attendance', { params }),
  importAttendanceCSV: (csv_text) => api.post('/hr/attendance/import', { csv_text }),

  // Time rules and overtime
  getTimeRules: (params = {}) => api.get('/hr/time-rules', { params }),
  upsertTimeRule: (payload) => api.post('/hr/time-rules', payload),
  calculateOvertime: (payload) => api.post('/hr/overtime/calculate', payload),

  // Leave requests
  listLeaveRequests: () => api.get('/hr/leave-requests'),
  createLeaveRequest: (payload) => api.post('/hr/leave-requests', payload),
  updateLeaveRequest: (id, payload) => api.put(`/hr/leave-requests/${encodeURIComponent(id)}`, payload),
  deleteLeaveRequest: (id) => api.delete(`/hr/leave-requests/${encodeURIComponent(id)}`),

  // Holidays
  listHolidays: () => api.get('/hr/holidays'),
  createHoliday: (payload) => api.post('/hr/holidays', payload),
  updateHoliday: (id, payload) => api.put(`/hr/holidays/${encodeURIComponent(id)}`, payload),
  deleteHoliday: (id) => api.delete(`/hr/holidays/${encodeURIComponent(id)}`),
  importHolidaysCSV: (csv_text) => api.post('/hr/holidays/import', { csv_text }),

  // Insurance
  listInsurance: () => api.get('/hr/insurance'),
  createInsurance: (payload) => api.post('/hr/insurance', payload),
  updateInsurance: (id, payload) => api.put(`/hr/insurance/${encodeURIComponent(id)}`, payload),
  deleteInsurance: (id) => api.delete(`/hr/insurance/${encodeURIComponent(id)}`),
  listInsuranceRenewals: (params = {}) => api.get('/hr/insurance/renewals', { params }),

  // Allowances
  listAllowances: () => api.get('/hr/allowances'),
  createAllowance: (payload) => api.post('/hr/allowances', payload),
  updateAllowance: (id, payload) => api.put(`/hr/allowances/${encodeURIComponent(id)}`, payload),
  deleteAllowance: (id) => api.delete(`/hr/allowances/${encodeURIComponent(id)}`),
};

// Generic upload API for attachments (e.g., medical notes)
export const uploadAPI = {
  uploadImage: async (file) => {
    const formData = new FormData();
    formData.append('image', file);
    return api.post('/upload/image', formData, { headers: { 'Content-Type': 'multipart/form-data' } });
  }
};

export const permissionsAPI = {
  getSchema: () => api.get('/permissions/schema').then(r => r.data),
  getMatrix: () => api.get('/permissions').then(r => r.data),
  updatePermission: (data) => api.put('/permissions', data),
  bulkUpdate: (data) => api.put('/permissions/bulk', data),
  copy: (data) => api.post('/permissions/copy', data),
  reset: (role) => api.post(`/permissions/reset/${role}`),

  // Role Management
  getRoles: () => api.get('/permissions/roles').then(r => r.data),
  createRole: (data) => api.post('/permissions/roles', data).then(r => r.data),
  deleteRole: (name) => api.delete(`/permissions/roles/${name}`).then(r => r.data)
};

export const messagesAPI = {
  getConversations: () => api.get('/messages/conversations').then(r => r.data),
  getMessages: (userId) => api.get(`/messages/${userId}`).then(r => r.data),
  sendMessage: (payload) => api.post('/messages', payload).then(r => r.data),
  sendMessageWithAttachment: (formData) => api.post('/messages/with-attachment', formData, {
    headers: { 'Content-Type': 'multipart/form-data' }
  }).then(r => r.data),
  markAsRead: (senderId) => api.put(`/messages/read/${senderId}`).then(r => r.data),
  broadcast: (content) => api.post('/messages/broadcast', { content }).then(r => r.data),
};

export const customersAPI = {
  getAll: (params = {}) => api.get('/customers', { params }).then(r => r.data),
  getById: (id) => api.get(`/customers/${id}`).then(r => r.data),
  create: (data) => api.post('/customers', data).then(r => r.data),
  update: (id, data) => api.put(`/customers/${id}`, data).then(r => r.data),
  delete: (id) => api.delete(`/customers/${id}`).then(r => r.data),
  getOrders: (id) => api.get(`/customers/${id}/orders`).then(r => r.data),
};

export const cacheAPI = {
  getStats: () => api.get('/cache/stats').then(r => r.data),
  clearAll: () => api.post('/cache/clear').then(r => r.data),
};

export const preferencesAPI = {
  get: (key) => api.get(`/preferences/${encodeURIComponent(key)}`).then(r => r.data),
  save: (key, value) => api.put(`/preferences/${encodeURIComponent(key)}`, { value }).then(r => r.data),
};

export const downloadFile = (data, filename) => {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  const mimeByExt = {
    pdf: 'application/pdf',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    csv: 'text/csv',
  };
  const type = mimeByExt[ext] || 'application/octet-stream';
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
};

export default api;
export { API_BASE_URL, API_ORIGIN };
