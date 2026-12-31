/**
 * API Service
 * Centralized API service for making HTTP requests to the backend
 */

// Resolve API base URL
const RAW_API_BASE_URL = (process.env.REACT_APP_API_URL || '/api');
const API_BASE_URL = RAW_API_BASE_URL.trim().replace(/\/+$/, '');

class ApiService {
    constructor() {
        this.baseURL = API_BASE_URL;
    }

    async request(endpoint, options = {}) {
        const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
        const url = `${this.baseURL}${normalizedEndpoint}`;
        const config = {
            headers: {
                'Content-Type': 'application/json',
                ...options.headers,
            },
            ...options,
        };

        try {
            const response = await fetch(url, config);
            const contentType = response.headers.get('content-type') || '';

            // Safely parse response body
            let parsedBody = null;
            if (contentType.includes('application/json')) {
                try {
                    parsedBody = await response.json();
                } catch (_) {
                    parsedBody = null;
                }
            } else {
                try {
                    const text = await response.text();
                    parsedBody = { error: text };
                } catch (_) {
                    parsedBody = null;
                }
            }

            if (!response.ok) {
                const rawMessage = (parsedBody && parsedBody.error)
                    ? parsedBody.error
                    : `HTTP ${response.status}: ${response.statusText}`;
                const friendly = rawMessage && rawMessage.startsWith('Proxy error')
                    ? 'Backend not reachable. Check dev proxy/port and that the API is running.'
                    : rawMessage;
                throw new Error(friendly);
            }

            return parsedBody ?? {};
        } catch (error) {
            console.error('API request failed:', error);
            throw error;
        }
    }

    async get(endpoint, params = {}) {
        const queryString = new URLSearchParams(params).toString();
        const normalized = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
        const url = queryString ? `${normalized}?${queryString}` : normalized;
        return this.request(url, { method: 'GET' });
    }

    async post(endpoint, data = {}) {
        const normalized = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
        return this.request(normalized, {
            method: 'POST',
            body: JSON.stringify(data),
        });
    }

    async put(endpoint, data = {}) {
        const normalized = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
        return this.request(normalized, {
            method: 'PUT',
            body: JSON.stringify(data),
        });
    }

    async delete(endpoint) {
        const normalized = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
        return this.request(normalized, { method: 'DELETE' });
    }

    // Performance monitoring endpoints
    async getPerformanceMetrics() {
        return this.get('/analytics/performance');
    }

    async getDashboardData() {
        return this.get('/analytics/dashboard');
    }

    // Inventory endpoints
    async getInventory() {
        return this.get('/materials');
    }

    async updateInventory(id, data) {
        return this.put(`/materials/${id}`, data);
    }

    // Reorder endpoints
    async getReorderSuggestions() {
        return this.get('/reorder/suggestions');
    }

    async createReorderRequest(data) {
        return this.post('/reorder', data);
    }
}

const apiServiceInstance = new ApiService();
export const apiService = apiServiceInstance;
export default apiServiceInstance;
