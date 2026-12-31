/**
 * Workflow Automation Service
 * Simple event-driven workflow engine for automating business processes
 */

const EventEmitter = require('events');
const { getDatabase } = require('../database/init');
const emailService = require('./emailService');
const wsService = require('./websocketService');

/**
 * Available trigger types
 */
const TRIGGER_TYPES = {
    ORDER_CREATED: 'order.created',
    ORDER_STATUS_CHANGED: 'order.status_changed',
    ORDER_COMPLETED: 'order.completed',
    INVENTORY_LOW: 'inventory.low_stock',
    INVENTORY_UPDATED: 'inventory.updated',
    PO_CREATED: 'purchase.po_created',
    PO_APPROVED: 'purchase.po_approved',
    PO_RECEIVED: 'purchase.goods_received',
    CABINET_COMPLETED: 'cabinet.completed',
    QUALITY_ISSUE: 'quality.issue_created',
    SCHEDULE: 'schedule.cron'
};

/**
 * Available action types
 */
const ACTION_TYPES = {
    SEND_EMAIL: 'email.send',
    SEND_NOTIFICATION: 'notification.send',
    UPDATE_STATUS: 'entity.update_status',
    CREATE_TASK: 'task.create',
    RUN_QUERY: 'database.query',
    CALL_WEBHOOK: 'webhook.call',
    LOG_EVENT: 'log.event'
};

class WorkflowEngine extends EventEmitter {
    constructor() {
        super();
        this.workflows = new Map();
        this.executionLog = [];
        this.maxLogSize = 1000;
        this.initialized = false;
    }

    /**
     * Initialize the workflow engine
     */
    async initialize() {
        // Load workflows from database
        try {
            const db = await getDatabase();
            let workflows = [];

            try {
                // Use the unified db.all() method which works for both SQLite and PostgreSQL
                workflows = await db.all(`SELECT * FROM workflows WHERE is_active = 1`, []);
            } catch (queryErr) {
                // Table doesn't exist, that's ok
                console.log('[Workflow] No workflows table found, using in-memory workflows only');
            } finally {
                db.release();
            }

            workflows.forEach(wf => {
                try {
                    this.registerWorkflow({
                        id: wf.id,
                        name: wf.name,
                        trigger: JSON.parse(wf.trigger_config || '{}'),
                        conditions: JSON.parse(wf.conditions || '[]'),
                        actions: JSON.parse(wf.actions || '[]')
                    });
                } catch (e) {
                    console.error(`[Workflow] Failed to load workflow ${wf.id}:`, e);
                }
            });

            if (workflows.length > 0) {
                console.log(`[Workflow] Loaded ${this.workflows.size} workflows`);
            }
        } catch (e) {
            console.log('[Workflow] Database not available, using in-memory workflows only');
        }

        // Register default workflows
        this.registerDefaultWorkflows();

        this.initialized = true;
        console.log('[Workflow] Engine initialized');
        return this;
    }

    /**
     * Register default system workflows
     */
    registerDefaultWorkflows() {
        // Low stock notification workflow
        this.registerWorkflow({
            id: 'wf_low_stock_alert',
            name: 'Low Stock Alert',
            trigger: { type: TRIGGER_TYPES.INVENTORY_LOW },
            conditions: [],
            actions: [
                {
                    type: ACTION_TYPES.SEND_NOTIFICATION,
                    config: {
                        channel: 'notifications',
                        severity: 'warning',
                        titleTemplate: 'Low Stock: {materialName}',
                        messageTemplate: '{materialName} is below reorder point ({currentStock} remaining)'
                    }
                }
            ]
        });

        // Order status notification workflow
        this.registerWorkflow({
            id: 'wf_order_status',
            name: 'Order Status Notification',
            trigger: { type: TRIGGER_TYPES.ORDER_STATUS_CHANGED },
            conditions: [],
            actions: [
                {
                    type: ACTION_TYPES.SEND_NOTIFICATION,
                    config: {
                        channel: 'orders',
                        severity: 'info',
                        titleTemplate: 'Order #{orderId} Updated',
                        messageTemplate: 'Status changed to {newStatus}'
                    }
                }
            ]
        });

        // Production complete notification
        this.registerWorkflow({
            id: 'wf_production_complete',
            name: 'Production Complete Notification',
            trigger: { type: TRIGGER_TYPES.CABINET_COMPLETED },
            conditions: [],
            actions: [
                {
                    type: ACTION_TYPES.SEND_NOTIFICATION,
                    config: {
                        channel: 'cabinets',
                        severity: 'success',
                        titleTemplate: 'Production Complete',
                        messageTemplate: '{cabinetName} has been completed'
                    }
                }
            ]
        });

        // Quality issue alert
        this.registerWorkflow({
            id: 'wf_quality_issue',
            name: 'Quality Issue Alert',
            trigger: { type: TRIGGER_TYPES.QUALITY_ISSUE },
            conditions: [],
            actions: [
                {
                    type: ACTION_TYPES.SEND_NOTIFICATION,
                    config: {
                        channel: 'notifications',
                        severity: 'error',
                        titleTemplate: 'Quality Issue: {issueType}',
                        messageTemplate: '{description}'
                    }
                }
            ]
        });
    }

    /**
     * Register a workflow
     * @param {Object} workflow - Workflow definition
     */
    registerWorkflow(workflow) {
        const { id, name, trigger, conditions = [], actions = [] } = workflow;

        this.workflows.set(id, {
            id,
            name,
            trigger,
            conditions,
            actions,
            executionCount: 0,
            lastExecuted: null
        });

        // Subscribe to trigger event
        if (trigger && trigger.type) {
            this.on(trigger.type, (data) => this.executeWorkflow(id, data));
        }

        console.log(`[Workflow] Registered: ${name} (${id})`);
    }

    /**
     * Trigger a workflow event
     * @param {string} eventType - Event type from TRIGGER_TYPES
     * @param {Object} data - Event data
     */
    trigger(eventType, data = {}) {
        console.log(`[Workflow] Event triggered: ${eventType}`);
        this.emit(eventType, { ...data, _timestamp: Date.now(), _eventType: eventType });
    }

    /**
     * Execute a workflow
     * @param {string} workflowId - Workflow ID
     * @param {Object} data - Event data
     */
    async executeWorkflow(workflowId, data) {
        const workflow = this.workflows.get(workflowId);
        if (!workflow) {
            console.error(`[Workflow] Unknown workflow: ${workflowId}`);
            return;
        }

        // Check conditions
        if (!this.evaluateConditions(workflow.conditions, data)) {
            console.log(`[Workflow] ${workflow.name}: Conditions not met, skipping`);
            return;
        }

        console.log(`[Workflow] Executing: ${workflow.name}`);

        const executionId = `exec_${Date.now()}`;
        const results = [];

        // Execute each action
        for (const action of workflow.actions) {
            try {
                const result = await this.executeAction(action, data);
                results.push({ action: action.type, success: true, result });
            } catch (error) {
                console.error(`[Workflow] Action ${action.type} failed:`, error);
                results.push({ action: action.type, success: false, error: error.message });
            }
        }

        // Update execution stats
        workflow.executionCount++;
        workflow.lastExecuted = new Date().toISOString();

        // Log execution
        this.logExecution({
            executionId,
            workflowId,
            workflowName: workflow.name,
            trigger: data._eventType,
            timestamp: new Date().toISOString(),
            results
        });

        return results;
    }

    /**
     * Evaluate workflow conditions
     */
    evaluateConditions(conditions, data) {
        if (!conditions || conditions.length === 0) return true;

        return conditions.every(condition => {
            const { field, operator, value } = condition;
            const fieldValue = this.getNestedValue(data, field);

            switch (operator) {
                case 'equals':
                    return fieldValue === value;
                case 'not_equals':
                    return fieldValue !== value;
                case 'greater_than':
                    return fieldValue > value;
                case 'less_than':
                    return fieldValue < value;
                case 'contains':
                    return String(fieldValue).includes(value);
                case 'in':
                    return Array.isArray(value) && value.includes(fieldValue);
                default:
                    return true;
            }
        });
    }

    /**
     * Get nested value from object using dot notation
     */
    getNestedValue(obj, path) {
        return path.split('.').reduce((acc, part) => acc && acc[part], obj);
    }

    /**
     * Execute a single action
     */
    async executeAction(action, data) {
        const { type, config } = action;

        switch (type) {
            case ACTION_TYPES.SEND_EMAIL:
                return this.actionSendEmail(config, data);

            case ACTION_TYPES.SEND_NOTIFICATION:
                return this.actionSendNotification(config, data);

            case ACTION_TYPES.UPDATE_STATUS:
                return this.actionUpdateStatus(config, data);

            case ACTION_TYPES.LOG_EVENT:
                return this.actionLogEvent(config, data);

            case ACTION_TYPES.CALL_WEBHOOK:
                return this.actionCallWebhook(config, data);

            default:
                console.warn(`[Workflow] Unknown action type: ${type}`);
                return { skipped: true, reason: 'Unknown action type' };
        }
    }

    // ==================== ACTION IMPLEMENTATIONS ====================

    async actionSendEmail(config, data) {
        const { template, to, toField } = config;
        const recipient = toField ? this.getNestedValue(data, toField) : to;

        if (!recipient) {
            return { skipped: true, reason: 'No recipient' };
        }

        return emailService.sendTemplate(template, data, recipient);
    }

    async actionSendNotification(config, data) {
        const { channel, severity, titleTemplate, messageTemplate } = config;

        const title = this.interpolate(titleTemplate, data);
        const message = this.interpolate(messageTemplate, data);

        wsService.notification(title, message, severity);
        return { sent: true, channel, title };
    }

    async actionUpdateStatus(config, data) {
        const { entity, entityIdField, statusField, newStatus } = config;
        const entityId = this.getNestedValue(data, entityIdField);

        if (!entityId) {
            return { skipped: true, reason: 'No entity ID' };
        }

        const db = await getDatabase();
        const tableName = this.getTableForEntity(entity);

        return new Promise((resolve, reject) => {
            db.run(
                `UPDATE ${tableName} SET ${statusField} = ? WHERE id = ?`,
                [newStatus, entityId],
                function (err) {
                    if (err) reject(err);
                    else resolve({ updated: true, entity, entityId, newStatus });
                }
            );
        });
    }

    async actionLogEvent(config, data) {
        const { message, level = 'info' } = config;
        const logMessage = this.interpolate(message, data);
        console[level](`[Workflow Log] ${logMessage}`);
        return { logged: true, message: logMessage };
    }

    async actionCallWebhook(config, data) {
        const { url, method = 'POST', headers = {} } = config;

        try {
            const response = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json', ...headers },
                body: JSON.stringify(data)
            });
            return { success: response.ok, status: response.status };
        } catch (error) {
            return { success: false, error: error.message };
        }
    }

    // ==================== HELPER METHODS ====================

    interpolate(template, data) {
        if (!template) return '';
        return template.replace(/\{(\w+(?:\.\w+)*)\}/g, (match, path) => {
            const value = this.getNestedValue(data, path);
            return value !== undefined ? value : match;
        });
    }

    getTableForEntity(entity) {
        const tables = {
            'order': 'orders',
            'material': 'materials',
            'cabinet': 'cabinet_instances',
            'purchase_order': 'purchase_orders'
        };
        return tables[entity] || entity;
    }

    logExecution(execution) {
        this.executionLog.unshift(execution);
        if (this.executionLog.length > this.maxLogSize) {
            this.executionLog.pop();
        }
    }

    // ==================== PUBLIC API ====================

    /**
     * Get all registered workflows
     */
    getWorkflows() {
        return Array.from(this.workflows.values()).map(wf => ({
            id: wf.id,
            name: wf.name,
            trigger: wf.trigger,
            actionCount: wf.actions.length,
            executionCount: wf.executionCount,
            lastExecuted: wf.lastExecuted
        }));
    }

    /**
     * Get recent execution log
     */
    getExecutionLog(limit = 50) {
        return this.executionLog.slice(0, limit);
    }

    /**
     * Get workflow by ID
     */
    getWorkflow(id) {
        return this.workflows.get(id);
    }

    /**
     * Disable a workflow
     */
    disableWorkflow(id) {
        const workflow = this.workflows.get(id);
        if (workflow) {
            this.removeAllListeners(workflow.trigger.type);
            this.workflows.delete(id);
            return true;
        }
        return false;
    }
}

// Singleton instance
const workflowEngine = new WorkflowEngine();

// Export triggers and actions for external use
workflowEngine.TRIGGERS = TRIGGER_TYPES;
workflowEngine.ACTIONS = ACTION_TYPES;

module.exports = workflowEngine;
