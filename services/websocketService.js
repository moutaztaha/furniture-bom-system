/**
 * WebSocket Service for Real-time Updates
 * Provides live inventory and order updates to connected clients
 */

const WebSocket = require('ws');
const { getDatabase } = require('../database/init');

class WebSocketService {
    constructor() {
        this.wss = null;
        this.clients = new Map(); // client -> { id, userId, subscriptions }
    }

    /**
     * Initialize WebSocket server
     */
    initialize(server) {
        this.wss = new WebSocket.Server({
            server,
            path: '/ws'
        });

        this.wss.on('connection', (ws, req) => {
            const clientId = Date.now().toString(36) + Math.random().toString(36).substr(2);
            this.clients.set(ws, { id: clientId, subscriptions: new Set() });

            console.log(`[WebSocket] Client connected: ${clientId}`);

            // Send welcome message
            ws.send(JSON.stringify({
                type: 'connected',
                clientId,
                message: 'WebSocket connection established'
            }));

            ws.on('message', (data) => {
                try {
                    const message = JSON.parse(data);
                    this.handleMessage(ws, message);
                } catch (e) {
                    console.error('[WebSocket] Invalid message:', e);
                }
            });

            ws.on('close', () => {
                console.log(`[WebSocket] Client disconnected: ${clientId}`);
                this.clients.delete(ws);
            });

            ws.on('error', (err) => {
                console.error('[WebSocket] Client error:', err);
                this.clients.delete(ws);
            });
        });

        console.log('[WebSocket] Server initialized on /ws');
        return this;
    }

    /**
     * Handle incoming messages
     */
    handleMessage(ws, message) {
        const client = this.clients.get(ws);
        if (!client) return;

        switch (message.type) {
            case 'identify':
                if (message.userId) {
                    client.userId = message.userId;
                    console.log(`[WebSocket] Client identified as user ${message.userId}`);
                    this.sendToClient(client.id, { type: 'identified', userId: message.userId });
                    this.broadcastUserStatus(message.userId, 'online');
                }
                break;

            case 'subscribe':
                // Subscribe to channels: 'inventory', 'orders', 'cabinets', 'notifications'
                if (message.channels) {
                    message.channels.forEach(ch => client.subscriptions.add(ch));
                    ws.send(JSON.stringify({
                        type: 'subscribed',
                        channels: Array.from(client.subscriptions)
                    }));
                }
                break;

            case 'unsubscribe':
                if (message.channels) {
                    message.channels.forEach(ch => client.subscriptions.delete(ch));
                    ws.send(JSON.stringify({
                        type: 'unsubscribed',
                        channels: Array.from(client.subscriptions)
                    }));
                }
                break;

            case 'ping':
                ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
                break;

            default:
                console.log('[WebSocket] Unknown message type:', message.type);
        }
    }

    /**
     * Broadcast to all clients subscribed to a channel
     */
    broadcast(channel, event, data) {
        const message = JSON.stringify({
            type: 'update',
            channel,
            event,
            data,
            timestamp: Date.now()
        });

        this.clients.forEach((client, ws) => {
            if (client.subscriptions.has(channel) && ws.readyState === WebSocket.OPEN) {
                ws.send(message);
            }
        });
    }

    /**
     * Send to a specific client
     */
    sendToClient(clientId, message) {
        this.clients.forEach((client, ws) => {
            if (client.id === clientId && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify(message));
            }
        });
    }

    /**
     * Send to a specific user by ID
     */
    sendToUser(userId, message) {
        this.clients.forEach((client, ws) => {
            if (String(client.userId) === String(userId) && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify(message));
            }
        });
    }

    broadcastUserStatus(userId, status) {
        this.broadcast('users', 'status_change', { userId, status });
    }

    // Convenience methods for common broadcasts

    inventoryUpdated(materialId, newQuantity, changeAmount) {
        this.broadcast('inventory', 'quantity_changed', {
            materialId,
            newQuantity,
            changeAmount,
            timestamp: new Date().toISOString()
        });
    }

    orderStatusChanged(orderId, newStatus, previousStatus) {
        this.broadcast('orders', 'status_changed', {
            orderId,
            newStatus,
            previousStatus,
            timestamp: new Date().toISOString()
        });
    }

    cabinetCompleted(instanceId, instanceName) {
        this.broadcast('cabinets', 'completed', {
            instanceId,
            instanceName,
            timestamp: new Date().toISOString()
        });
    }

    notification(title, message, severity = 'info') {
        this.broadcast('notifications', 'alert', {
            title,
            message,
            severity, // 'info', 'warning', 'error', 'success'
            timestamp: new Date().toISOString()
        });
    }

    getConnectedClients() {
        return Array.from(this.clients.values()).map(c => ({
            id: c.id,
            subscriptions: Array.from(c.subscriptions)
        }));
    }
}

// Singleton instance
const wsService = new WebSocketService();

module.exports = wsService;
