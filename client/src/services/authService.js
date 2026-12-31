// Authentication Service
// Handles all API calls related to user authentication and management

// Resolve API base URL
const RAW_API_BASE_URL = (process.env.REACT_APP_API_URL || '/api');
const API_BASE_URL = RAW_API_BASE_URL.trim().replace(/\/+$/, '');

class AuthService {
  constructor() {
    this.baseURL = `${API_BASE_URL}/auth`;
  }

  // Helper method to get auth headers
  getAuthHeaders() {
    const token = localStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` })
    };
  }

  // Helper method to handle API responses
  async handleResponse(response) {
    const contentType = response.headers.get('content-type') || '';

    // Parse body safely based on content type
    let parsedBody = null;
    if (contentType.includes('application/json')) {
      try {
        parsedBody = await response.json();
      } catch (_) {
        parsedBody = null;
      }
    } else {
      // Fallback to text for non-JSON responses (e.g., dev proxy HTML errors)
      try {
        const text = await response.text();
        parsedBody = { error: text };
      } catch (_) {
        parsedBody = null;
      }
    }

    if (response.status === 401) {
      // Token expired, redirect to login
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/login';
      const msg = (parsedBody && parsedBody.error) ? parsedBody.error : 'Session expired. Please login again.';
      throw new Error(msg);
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

    // Successful response: return parsed JSON if available
    return parsedBody ?? {};
  }

  // Authentication methods
  async login(username, password) {
    const response = await fetch(`${this.baseURL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });

    return this.handleResponse(response);
  }

  async logout() {
    const response = await fetch(`${this.baseURL}/logout`, {
      method: 'POST',
      headers: this.getAuthHeaders()
    });

    return this.handleResponse(response);
  }

  async getCurrentUser() {
    const response = await fetch(`${this.baseURL}/me`, {
      headers: this.getAuthHeaders()
    });

    return this.handleResponse(response);
  }

  async getUserPermissions() {
    const response = await fetch(`${this.baseURL}/permissions`, {
      headers: this.getAuthHeaders()
    });

    return this.handleResponse(response);
  }

  async updateProfile(profileData) {
    const response = await fetch(`${this.baseURL}/profile`, {
      method: 'PUT',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(profileData)
    });

    return this.handleResponse(response);
  }

  async uploadAvatar(file) {
    const formData = new FormData();
    formData.append('avatar', file);

    const token = localStorage.getItem('token');
    const response = await fetch(`${this.baseURL}/avatar`, {
      method: 'POST',
      headers: {
        ...(token && { Authorization: `Bearer ${token}` })
        // Don't set Content-Type, let browser set it with boundary
      },
      body: formData
    });

    return this.handleResponse(response);
  }

  async changePassword(currentPassword, newPassword) {
    const response = await fetch(`${this.baseURL}/change-password`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ currentPassword, newPassword })
    });

    return this.handleResponse(response);
  }

  // User management methods (admin/production_manager only)
  async getUsers() {
    const response = await fetch(`${this.baseURL}/users`, {
      headers: this.getAuthHeaders()
    });

    return this.handleResponse(response);
  }

  async createUser(userData) {
    const response = await fetch(`${this.baseURL}/users`, {
      method: 'POST',
      headers: this.getAuthHeaders(),
      body: JSON.stringify(userData)
    });

    return this.handleResponse(response);
  }

  // Activity log methods (admin/production_manager only)
  async getActivityLog(params = {}) {
    const queryString = new URLSearchParams(params).toString();
    const url = `${this.baseURL}/activity${queryString ? `?${queryString}` : ''}`;

    const response = await fetch(url, {
      headers: this.getAuthHeaders()
    });

    return this.handleResponse(response);
  }

  // Get user activity for a specific user
  async getUserActivity(userId) {
    const response = await fetch(`${this.baseURL}/users/${userId}/activity`, {
      headers: this.getAuthHeaders()
    });

    return this.handleResponse(response);
  }

  // Change user password (admin only)
  async changeUserPassword(userId, newPassword) {
    const response = await fetch(`${this.baseURL}/users/${userId}/password`, {
      method: 'PUT',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ password: newPassword })
    });

    return this.handleResponse(response);
  }

  // Preferences API
  async getPreference(key) {
    const response = await fetch(`${this.baseURL}/preferences/${encodeURIComponent(key)}`, {
      headers: this.getAuthHeaders()
    });
    return this.handleResponse(response);
  }

  async setPreference(key, value) {
    const response = await fetch(`${this.baseURL}/preferences/${encodeURIComponent(key)}`, {
      method: 'PUT',
      headers: this.getAuthHeaders(),
      body: JSON.stringify({ value })
    });
    return this.handleResponse(response);
  }
}

export default new AuthService();
