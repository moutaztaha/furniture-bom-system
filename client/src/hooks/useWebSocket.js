/**
 * useWebSocket Hook
 * Provides real-time updates from the server via WebSocket
 */

import { useEffect, useRef, useState, useCallback } from 'react';
import { message } from 'antd';

const WS_URL = process.env.REACT_APP_WS_URL || `ws://${window.location.hostname}:3001/ws`;

/**
 * WebSocket hook for real-time updates
 * @param {Object} options - Configuration options
 * @param {string[]} options.channels - Channels to subscribe to ('inventory', 'orders', 'cabinets', 'notifications')
 * @param {Function} options.onUpdate - Callback when update received
 * @param {boolean} options.showNotifications - Whether to show toast notifications
 */
export const useWebSocket = ({
    channels = [],
    onUpdate,
    showNotifications = true
} = {}) => {
    const wsRef = useRef(null);
    const reconnectTimeoutRef = useRef(null);
    const [isConnected, setIsConnected] = useState(false);
    const [lastMessage, setLastMessage] = useState(null);
    const [clientId, setClientId] = useState(null);

    // Connect to WebSocket
    const connect = useCallback(() => {
        try {
            wsRef.current = new WebSocket(WS_URL);

            wsRef.current.onopen = () => {
                console.log('[WebSocket] Connected');
                setIsConnected(true);

                // Subscribe to channels
                if (channels.length > 0) {
                    wsRef.current.send(JSON.stringify({
                        type: 'subscribe',
                        channels
                    }));
                }
            };

            wsRef.current.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    setLastMessage(data);

                    // Handle different message types
                    switch (data.type) {
                        case 'connected':
                            setClientId(data.clientId);
                            break;

                        case 'update':
                            // Call user's onUpdate callback
                            if (onUpdate) {
                                onUpdate(data.channel, data.event, data.data);
                            }

                            // Show notification for important updates
                            if (showNotifications) {
                                handleNotification(data);
                            }
                            break;

                        case 'subscribed':
                            console.log('[WebSocket] Subscribed to:', data.channels);
                            break;

                        default:
                            break;
                    }
                } catch (e) {
                    console.error('[WebSocket] Message parse error:', e);
                }
            };

            wsRef.current.onclose = () => {
                console.log('[WebSocket] Disconnected');
                setIsConnected(false);

                // Attempt to reconnect after 5 seconds
                reconnectTimeoutRef.current = setTimeout(() => {
                    console.log('[WebSocket] Attempting reconnect...');
                    connect();
                }, 5000);
            };

            wsRef.current.onerror = (error) => {
                console.error('[WebSocket] Error:', error);
            };
        } catch (e) {
            console.error('[WebSocket] Connection error:', e);
        }
    }, [channels, onUpdate, showNotifications]);

    // Handle showing notifications
    const handleNotification = (data) => {
        if (data.channel === 'notifications') {
            const { severity, title, message: msg } = data.data;
            switch (severity) {
                case 'success':
                    message.success(`${title}: ${msg}`);
                    break;
                case 'warning':
                    message.warning(`${title}: ${msg}`);
                    break;
                case 'error':
                    message.error(`${title}: ${msg}`);
                    break;
                default:
                    message.info(`${title}: ${msg}`);
            }
        } else if (data.channel === 'inventory' && data.event === 'quantity_changed') {
            message.info(`Inventory updated: Material ${data.data.materialId}`);
        } else if (data.channel === 'orders' && data.event === 'status_changed') {
            message.info(`Order #${data.data.orderId} status: ${data.data.newStatus}`);
        }
    };

    // Disconnect from WebSocket
    const disconnect = useCallback(() => {
        if (reconnectTimeoutRef.current) {
            clearTimeout(reconnectTimeoutRef.current);
        }
        if (wsRef.current) {
            wsRef.current.close();
            wsRef.current = null;
        }
        setIsConnected(false);
    }, []);

    // Subscribe to additional channels
    const subscribe = useCallback((newChannels) => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({
                type: 'subscribe',
                channels: newChannels
            }));
        }
    }, []);

    // Unsubscribe from channels
    const unsubscribe = useCallback((channelsToRemove) => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({
                type: 'unsubscribe',
                channels: channelsToRemove
            }));
        }
    }, []);

    // Send ping to keep connection alive
    const ping = useCallback(() => {
        if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'ping' }));
        }
    }, []);

    // Connect on mount, disconnect on unmount
    useEffect(() => {
        connect();

        // Keep connection alive with periodic pings
        const pingInterval = setInterval(ping, 30000);

        return () => {
            clearInterval(pingInterval);
            disconnect();
        };
    }, [connect, disconnect, ping]);

    return {
        isConnected,
        clientId,
        lastMessage,
        subscribe,
        unsubscribe,
        disconnect,
        reconnect: connect
    };
};

export default useWebSocket;
