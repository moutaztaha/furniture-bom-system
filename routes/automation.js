/**
 * Workflow Management Routes
 * API endpoints for managing automated workflows
 */

const express = require('express');
const router = express.Router();
const workflowEngine = require('../services/workflowEngine');
const emailService = require('../services/emailService');

// ==================== WORKFLOW ENDPOINTS ====================

// Get all workflows
router.get('/workflows', (req, res) => {
    const workflows = workflowEngine.getWorkflows();
    res.json(workflows);
});

// Get workflow by ID
router.get('/workflows/:id', (req, res) => {
    const workflow = workflowEngine.getWorkflow(req.params.id);
    if (!workflow) {
        return res.status(404).json({ error: 'Workflow not found' });
    }
    res.json(workflow);
});

// Get available trigger types
router.get('/triggers', (req, res) => {
    res.json(workflowEngine.TRIGGERS);
});

// Get available action types
router.get('/actions', (req, res) => {
    res.json(workflowEngine.ACTIONS);
});

// Create a new workflow
router.post('/workflows', (req, res) => {
    try {
        const { name, trigger, conditions = [], actions = [] } = req.body;

        if (!name || !trigger || !trigger.type) {
            return res.status(400).json({ error: 'name and trigger.type required' });
        }

        if (!actions || actions.length === 0) {
            return res.status(400).json({ error: 'At least one action required' });
        }

        const id = `wf_custom_${Date.now()}`;

        workflowEngine.registerWorkflow({
            id,
            name,
            trigger,
            conditions,
            actions
        });

        res.json({ id, name, registered: true });
    } catch (error) {
        console.error('Workflow create error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Delete/disable a workflow
router.delete('/workflows/:id', (req, res) => {
    const result = workflowEngine.disableWorkflow(req.params.id);
    if (!result) {
        return res.status(404).json({ error: 'Workflow not found' });
    }
    res.json({ id: req.params.id, disabled: true });
});

// Manually trigger a workflow event
router.post('/trigger', (req, res) => {
    try {
        const { eventType, data = {} } = req.body;

        if (!eventType) {
            return res.status(400).json({ error: 'eventType required' });
        }

        workflowEngine.trigger(eventType, data);
        res.json({ triggered: true, eventType });
    } catch (error) {
        console.error('Trigger error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Get execution log
router.get('/executions', (req, res) => {
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 50));
    const executions = workflowEngine.getExecutionLog(limit);
    res.json(executions);
});

// ==================== EMAIL ENDPOINTS ====================

// Get email service status
router.get('/email/status', (req, res) => {
    res.json(emailService.getStatus());
});

// Send a test email
router.post('/email/test', async (req, res) => {
    try {
        const { to, subject, message } = req.body;

        if (!to) {
            return res.status(400).json({ error: 'Recipient email (to) required' });
        }

        const result = await emailService.send({
            to,
            subject: subject || 'Test Email from BOM System',
            html: `
        <h2>Test Email</h2>
        <p>${message || 'This is a test email from the BOM Management System.'}</p>
        <p>If you received this, email notifications are working correctly!</p>
      `,
            text: message || 'This is a test email from the BOM Management System.'
        });

        res.json(result);
    } catch (error) {
        console.error('Test email error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Send email using template
router.post('/email/send', async (req, res) => {
    try {
        const { template, data, to } = req.body;

        if (!template || !to) {
            return res.status(400).json({ error: 'template and to required' });
        }

        const result = await emailService.sendTemplate(template, data || {}, to);
        res.json(result);
    } catch (error) {
        console.error('Send email error:', error);
        res.status(500).json({ error: error.message });
    }
});

// Get available email templates
router.get('/email/templates', (req, res) => {
    res.json([
        { id: 'ORDER_CREATED', name: 'Order Created', description: 'Sent when a new order is created' },
        { id: 'ORDER_STATUS_CHANGED', name: 'Order Status Changed', description: 'Sent when order status updates' },
        { id: 'LOW_STOCK_ALERT', name: 'Low Stock Alert', description: 'Sent when inventory is low' },
        { id: 'PURCHASE_ORDER_APPROVED', name: 'PO Approved', description: 'Sent when a PO is approved' },
        { id: 'INVOICE_RECEIVED', name: 'Invoice Received', description: 'Sent when invoice is logged' },
        { id: 'PRODUCTION_COMPLETE', name: 'Production Complete', description: 'Sent when cabinet is finished' },
        { id: 'QUALITY_ISSUE', name: 'Quality Issue', description: 'Sent when quality problem found' }
    ]);
});

module.exports = router;

