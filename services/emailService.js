/**
 * Email Notification Service
 * Handles sending transactional emails for orders, inventory, and system notifications
 */

const nodemailer = require('nodemailer');
const path = require('path');

// Email configuration from environment or defaults
const EMAIL_CONFIG = {
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT || '587'),
    secure: process.env.SMTP_SECURE === 'true',
    auth: {
        user: process.env.SMTP_USER || '',
        pass: process.env.SMTP_PASS || ''
    },
    from: process.env.EMAIL_FROM || 'BOM System <noreply@bomsystem.local>'
};

/**
 * Email template types
 */
const TEMPLATES = {
    ORDER_CREATED: {
        subject: 'New Order Created - #{orderId}',
        template: 'order_created'
    },
    ORDER_STATUS_CHANGED: {
        subject: 'Order #{orderId} Status Update: {status}',
        template: 'order_status'
    },
    LOW_STOCK_ALERT: {
        subject: '⚠️ Low Stock Alert: {materialName}',
        template: 'low_stock'
    },
    PURCHASE_ORDER_APPROVED: {
        subject: 'Purchase Order #{poNumber} Approved',
        template: 'po_approved'
    },
    INVOICE_RECEIVED: {
        subject: 'Invoice {invoiceNo} Received for PO #{poNumber}',
        template: 'invoice_received'
    },
    PRODUCTION_COMPLETE: {
        subject: '✅ Production Complete: {cabinetName}',
        template: 'production_complete'
    },
    QUALITY_ISSUE: {
        subject: '🔴 Quality Issue Detected: {issueType}',
        template: 'quality_issue'
    }
};

class EmailService {
    constructor() {
        this.transporter = null;
        this.initialized = false;
        this.queue = [];
        this.processing = false;
    }

    /**
     * Initialize the email transporter
     */
    async initialize() {
        if (!EMAIL_CONFIG.auth.user || !EMAIL_CONFIG.auth.pass) {
            console.log('[Email] No SMTP credentials configured. Email sending disabled.');
            this.initialized = false;
            return this;
        }

        try {
            this.transporter = nodemailer.createTransport({
                host: EMAIL_CONFIG.host,
                port: EMAIL_CONFIG.port,
                secure: EMAIL_CONFIG.secure,
                auth: EMAIL_CONFIG.auth
            });

            // Verify connection
            await this.transporter.verify();
            this.initialized = true;
            console.log('[Email] Service initialized successfully');
        } catch (error) {
            console.error('[Email] Failed to initialize:', error.message);
            this.initialized = false;
        }

        return this;
    }

    /**
     * Send an email
     * @param {Object} options - Email options
     * @returns {Promise<Object>} Send result
     */
    async send(options) {
        const { to, subject, html, text, attachments = [] } = options;

        if (!this.initialized) {
            console.log('[Email] Service not initialized. Email queued:', subject);
            this.queue.push(options);
            return { queued: true, subject };
        }

        try {
            const result = await this.transporter.sendMail({
                from: EMAIL_CONFIG.from,
                to,
                subject,
                html,
                text,
                attachments
            });

            console.log('[Email] Sent:', subject, 'to', to);
            return { success: true, messageId: result.messageId };
        } catch (error) {
            console.error('[Email] Send failed:', error.message);
            return { success: false, error: error.message };
        }
    }

    /**
     * Send using a template
     * @param {string} templateName - Template key
     * @param {Object} data - Template data
     * @param {string} to - Recipient email
     * @returns {Promise<Object>}
     */
    async sendTemplate(templateName, data, to) {
        const template = TEMPLATES[templateName];
        if (!template) {
            return { success: false, error: 'Unknown template' };
        }

        const subject = this.interpolate(template.subject, data);
        const html = this.renderTemplate(template.template, data);
        const text = this.stripHtml(html);

        return this.send({ to, subject, html, text });
    }

    /**
     * Interpolate variables in a string
     */
    interpolate(str, data) {
        return str.replace(/\{(\w+)\}/g, (match, key) => data[key] || match)
            .replace(/#\{(\w+)\}/g, (match, key) => data[key] || match);
    }

    /**
     * Render an HTML template
     */
    renderTemplate(templateName, data) {
        const templates = {
            order_created: this.orderCreatedTemplate(data),
            order_status: this.orderStatusTemplate(data),
            low_stock: this.lowStockTemplate(data),
            po_approved: this.poApprovedTemplate(data),
            invoice_received: this.invoiceReceivedTemplate(data),
            production_complete: this.productionCompleteTemplate(data),
            quality_issue: this.qualityIssueTemplate(data)
        };

        return templates[templateName] || this.genericTemplate(data);
    }

    /**
     * Strip HTML tags for plain text version
     */
    stripHtml(html) {
        return html.replace(/<[^>]*>/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    // ==================== EMAIL TEMPLATES ====================

    baseTemplate(content, title) {
        return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; margin: 0; padding: 0; background: #f5f5f5; }
    .container { max-width: 600px; margin: 20px auto; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
    .header { background: linear-gradient(135deg, #2563eb, #4f46e5); color: white; padding: 24px; text-align: center; }
    .header h1 { margin: 0; font-size: 24px; }
    .content { padding: 24px; color: #333; line-height: 1.6; }
    .footer { background: #f8f9fa; padding: 16px 24px; text-align: center; font-size: 12px; color: #666; }
    .btn { display: inline-block; padding: 12px 24px; background: #2563eb; color: white; text-decoration: none; border-radius: 6px; margin: 16px 0; }
    .alert { padding: 12px 16px; border-radius: 6px; margin: 16px 0; }
    .alert-warning { background: #fef3cd; border: 1px solid #ffc107; color: #856404; }
    .alert-success { background: #d4edda; border: 1px solid #28a745; color: #155724; }
    .alert-error { background: #f8d7da; border: 1px solid #dc3545; color: #721c24; }
    .table { width: 100%; border-collapse: collapse; margin: 16px 0; }
    .table th, .table td { padding: 12px; text-align: left; border-bottom: 1px solid #eee; }
    .table th { background: #f8f9fa; font-weight: 600; }
  </style>
</head>
<body>
  <div class="container">
    ${content}
    <div class="footer">
      BOM Management System &bull; This is an automated message
    </div>
  </div>
</body>
</html>`;
    }

    orderCreatedTemplate(data) {
        return this.baseTemplate(`
      <div class="header">
        <h1>📦 New Order Created</h1>
      </div>
      <div class="content">
        <p>A new order has been created in the system.</p>
        <table class="table">
          <tr><th>Order ID</th><td>#${data.orderId}</td></tr>
          <tr><th>Customer</th><td>${data.customerName || 'N/A'}</td></tr>
          <tr><th>Due Date</th><td>${data.dueDate || 'Not set'}</td></tr>
          <tr><th>Items</th><td>${data.itemCount || 0} items</td></tr>
          <tr><th>Total Value</th><td>${data.totalValue || 'TBD'}</td></tr>
        </table>
        <a href="${data.orderUrl || '#'}" class="btn">View Order</a>
      </div>
    `, 'New Order Created');
    }

    orderStatusTemplate(data) {
        const statusColors = {
            'PENDING': '#ffc107',
            'IN_PROGRESS': '#17a2b8',
            'COMPLETED': '#28a745',
            'CANCELLED': '#dc3545'
        };
        const color = statusColors[data.status] || '#666';

        return this.baseTemplate(`
      <div class="header">
        <h1>📋 Order Status Update</h1>
      </div>
      <div class="content">
        <p>Order <strong>#${data.orderId}</strong> status has been updated.</p>
        <div class="alert" style="background: ${color}20; border-color: ${color}; color: ${color};">
          <strong>New Status:</strong> ${data.status}
        </div>
        ${data.previousStatus ? `<p>Previous status: ${data.previousStatus}</p>` : ''}
        ${data.notes ? `<p><strong>Notes:</strong> ${data.notes}</p>` : ''}
        <a href="${data.orderUrl || '#'}" class="btn">View Order</a>
      </div>
    `, 'Order Status Update');
    }

    lowStockTemplate(data) {
        return this.baseTemplate(`
      <div class="header" style="background: linear-gradient(135deg, #f59e0b, #ef4444);">
        <h1>⚠️ Low Stock Alert</h1>
      </div>
      <div class="content">
        <div class="alert alert-warning">
          <strong>${data.materialName}</strong> stock is below the reorder point!
        </div>
        <table class="table">
          <tr><th>Material</th><td>${data.materialName}</td></tr>
          <tr><th>Current Stock</th><td><strong style="color: #dc3545;">${data.currentStock} ${data.unit || 'units'}</strong></td></tr>
          <tr><th>Reorder Point</th><td>${data.reorderPoint} ${data.unit || 'units'}</td></tr>
          <tr><th>Suggested Order Qty</th><td>${data.suggestedQty || 'N/A'}</td></tr>
        </table>
        <a href="${data.reorderUrl || '#'}" class="btn">Create Purchase Order</a>
      </div>
    `, 'Low Stock Alert');
    }

    poApprovedTemplate(data) {
        return this.baseTemplate(`
      <div class="header" style="background: linear-gradient(135deg, #10b981, #059669);">
        <h1>✅ Purchase Order Approved</h1>
      </div>
      <div class="content">
        <div class="alert alert-success">
          Purchase Order <strong>#${data.poNumber}</strong> has been approved.
        </div>
        <table class="table">
          <tr><th>PO Number</th><td>#${data.poNumber}</td></tr>
          <tr><th>Supplier</th><td>${data.supplierName}</td></tr>
          <tr><th>Total Amount</th><td>${data.totalAmount}</td></tr>
          <tr><th>Approved By</th><td>${data.approvedBy}</td></tr>
          <tr><th>Expected Delivery</th><td>${data.expectedDelivery || 'TBD'}</td></tr>
        </table>
        <a href="${data.poUrl || '#'}" class="btn">View Purchase Order</a>
      </div>
    `, 'Purchase Order Approved');
    }

    invoiceReceivedTemplate(data) {
        return this.baseTemplate(`
      <div class="header">
        <h1>📄 Invoice Received</h1>
      </div>
      <div class="content">
        <p>A new invoice has been received from <strong>${data.supplierName}</strong>.</p>
        <table class="table">
          <tr><th>Invoice No.</th><td>${data.invoiceNo}</td></tr>
          <tr><th>PO Reference</th><td>#${data.poNumber}</td></tr>
          <tr><th>Amount</th><td>${data.amount}</td></tr>
          <tr><th>Due Date</th><td>${data.dueDate || 'Not specified'}</td></tr>
        </table>
        <a href="${data.invoiceUrl || '#'}" class="btn">View Invoice</a>
      </div>
    `, 'Invoice Received');
    }

    productionCompleteTemplate(data) {
        return this.baseTemplate(`
      <div class="header" style="background: linear-gradient(135deg, #10b981, #059669);">
        <h1>✅ Production Complete</h1>
      </div>
      <div class="content">
        <div class="alert alert-success">
          Cabinet production has been completed successfully.
        </div>
        <table class="table">
          <tr><th>Cabinet</th><td>${data.cabinetName}</td></tr>
          <tr><th>Order</th><td>#${data.orderId}</td></tr>
          <tr><th>Completion Time</th><td>${data.completionTime || new Date().toLocaleString()}</td></tr>
          <tr><th>Quality Check</th><td>${data.qualityStatus || 'Pending'}</td></tr>
        </table>
      </div>
    `, 'Production Complete');
    }

    qualityIssueTemplate(data) {
        return this.baseTemplate(`
      <div class="header" style="background: linear-gradient(135deg, #ef4444, #dc2626);">
        <h1>🔴 Quality Issue Detected</h1>
      </div>
      <div class="content">
        <div class="alert alert-error">
          A quality issue has been detected and requires attention.
        </div>
        <table class="table">
          <tr><th>Issue Type</th><td>${data.issueType}</td></tr>
          <tr><th>Severity</th><td>${data.severity || 'Medium'}</td></tr>
          <tr><th>Location</th><td>${data.location || 'N/A'}</td></tr>
          <tr><th>Reported By</th><td>${data.reportedBy || 'System'}</td></tr>
          <tr><th>Description</th><td>${data.description || 'No description provided'}</td></tr>
        </table>
        <a href="${data.issueUrl || '#'}" class="btn" style="background: #dc3545;">View Issue</a>
      </div>
    `, 'Quality Issue');
    }

    genericTemplate(data) {
        return this.baseTemplate(`
      <div class="header">
        <h1>${data.title || 'Notification'}</h1>
      </div>
      <div class="content">
        <p>${data.message || 'You have a new notification from the BOM System.'}</p>
        ${data.actionUrl ? `<a href="${data.actionUrl}" class="btn">${data.actionText || 'View Details'}</a>` : ''}
      </div>
    `, data.title || 'Notification');
    }

    // ==================== CONVENIENCE METHODS ====================

    async notifyOrderCreated(orderData, recipients) {
        return this.sendTemplate('ORDER_CREATED', orderData, recipients);
    }

    async notifyOrderStatusChanged(orderData, recipients) {
        return this.sendTemplate('ORDER_STATUS_CHANGED', orderData, recipients);
    }

    async notifyLowStock(materialData, recipients) {
        return this.sendTemplate('LOW_STOCK_ALERT', materialData, recipients);
    }

    async notifyPOApproved(poData, recipients) {
        return this.sendTemplate('PURCHASE_ORDER_APPROVED', poData, recipients);
    }

    async notifyProductionComplete(cabinetData, recipients) {
        return this.sendTemplate('PRODUCTION_COMPLETE', cabinetData, recipients);
    }

    async notifyQualityIssue(issueData, recipients) {
        return this.sendTemplate('QUALITY_ISSUE', issueData, recipients);
    }

    /**
     * Get service status
     */
    getStatus() {
        return {
            initialized: this.initialized,
            queueLength: this.queue.length,
            config: {
                host: EMAIL_CONFIG.host,
                port: EMAIL_CONFIG.port,
                from: EMAIL_CONFIG.from,
                hasCredentials: !!EMAIL_CONFIG.auth.user
            }
        };
    }
}

// Singleton instance
const emailService = new EmailService();

module.exports = emailService;
