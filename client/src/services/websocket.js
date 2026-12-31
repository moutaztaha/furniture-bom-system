import { EventEmitter } from 'events';

const WS_URL = process.env.REACT_APP_WS_URL || `ws://${window.location.hostname}:3001/ws`;

class WebSocketService extends EventEmitter {
    constructor() {
        super();
        this.ws = null;
        this.userId = null;
        this.isConnected = false;
        this.reconnectInterval = 3000;
    }

    connect(userId) {
        if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
            if (this.userId !== userId) {
                this.identify(userId);
            }
            return;
        }

        this.userId = userId;
        this.ws = new WebSocket(WS_URL);

        this.ws.onopen = () => {
            console.log('WebSocket connected');
            this.isConnected = true;
            this.identify(userId);
            this.emit('connected');
        };

        this.ws.onmessage = (event) => {
            try {
                const message = JSON.parse(event.data);
                this.handleMessage(message);
            } catch (error) {
                console.error('Error parsing WebSocket message:', error);
            }
        };

        this.ws.onclose = () => {
            console.log('WebSocket disconnected');
            this.isConnected = false;
            this.emit('disconnected');
            setTimeout(() => this.connect(this.userId), this.reconnectInterval);
        };

        this.ws.onerror = (error) => {
            console.error('WebSocket error:', error);
        };
    }

    identify(userId) {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: 'identify', userId }));
        }
    }

    handleMessage(message) {
        switch (message.type) {
            case 'chat_message':
                this.emit('chat_message', message.message);
                break;
            case 'users':
                if (message.event === 'status_change') {
                    this.emit('user_status_change', message.data);
                }
                break;
            // Add other message types as needed
            default:
                // Handle generic updates if any
                if (message.type === 'update') {
                    this.emit('update', message);
                }
                break;
        }
    }

    disconnect() {
        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }
    }
}

const wsService = new WebSocketService();
export default wsService;
