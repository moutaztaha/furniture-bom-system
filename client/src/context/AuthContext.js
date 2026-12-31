import React, { createContext, useContext, useReducer, useEffect } from 'react';
import { message } from 'antd';

// Initial state
const initialState = {
  user: null,
  token: null,
  permissions: {},
  isAuthenticated: false,
  isLoading: true,
  error: null
};

// Action types
const AUTH_ACTIONS = {
  LOGIN_START: 'LOGIN_START',
  LOGIN_SUCCESS: 'LOGIN_SUCCESS',
  LOGIN_FAILURE: 'LOGIN_FAILURE',
  LOGOUT: 'LOGOUT',
  SET_LOADING: 'SET_LOADING',
  SET_PERMISSIONS: 'SET_PERMISSIONS',
  CLEAR_ERROR: 'CLEAR_ERROR',
  UPDATE_USER: 'UPDATE_USER'
};

// Reducer function
const authReducer = (state, action) => {
  switch (action.type) {
    case AUTH_ACTIONS.LOGIN_START:
      return {
        ...state,
        isLoading: true,
        error: null
      };

    case AUTH_ACTIONS.LOGIN_SUCCESS:
      return {
        ...state,
        user: action.payload.user,
        token: action.payload.token,
        isAuthenticated: true,
        isLoading: false,
        error: null
      };

    case AUTH_ACTIONS.LOGIN_FAILURE:
      return {
        ...state,
        user: null,
        token: null,
        isAuthenticated: false,
        isLoading: false,
        error: action.payload.error
      };

    case AUTH_ACTIONS.LOGOUT:
      return {
        ...initialState,
        isLoading: false
      };

    case AUTH_ACTIONS.SET_LOADING:
      return {
        ...state,
        isLoading: action.payload
      };

    case AUTH_ACTIONS.SET_PERMISSIONS:
      return {
        ...state,
        permissions: action.payload
      };

    case AUTH_ACTIONS.CLEAR_ERROR:
      return {
        ...state,
        error: null
      };

    case AUTH_ACTIONS.UPDATE_USER:
      return {
        ...state,
        user: { ...state.user, ...action.payload }
      };

    default:
      return state;
  }
};

// Create context
const AuthContext = createContext();

// Auth provider component
export const AuthProvider = ({ children }) => {
  const [state, dispatch] = useReducer(authReducer, initialState);

  // API base URL
  const RAW_API_BASE_URL = (process.env.REACT_APP_API_URL || '/api');
  const API_BASE_URL = RAW_API_BASE_URL.trim().replace(/\/+$/, '');

  // Feature flag: allow restoring session from localStorage on app load
  // Default is disabled to require explicit login each time.
  const ENABLE_AUTO_LOGIN = (process.env.REACT_APP_ENABLE_AUTO_LOGIN || 'false').toLowerCase() === 'true';

  // Helper function to make authenticated API calls
  const apiCall = async (endpoint, options = {}) => {
    const token = localStorage.getItem('token') || state.token;

    const config = {
      headers: {
        'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
        ...options.headers
      },
      ...options
    };

    const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const response = await fetch(`${API_BASE_URL}${normalizedEndpoint}`, config);

    if (response.status === 401) {
      // Token expired or invalid
      logout();
      throw new Error('Session expired. Please login again.');
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`);
    }

    return response.json();
  };

  // Login function
  const login = async (username, password) => {
    try {
      dispatch({ type: AUTH_ACTIONS.LOGIN_START });

      const endpoints = [
        `${API_BASE_URL}/auth/login`,
        'http://localhost:3001/api/auth/login',
        'http://127.0.0.1:3001/api/auth/login'
      ];
      let data = null;
      let ok = false;
      for (const url of endpoints) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 8000);
          const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password }),
            signal: controller.signal
          });
          clearTimeout(timeoutId);
          if (response.ok) {
            const ct = response.headers.get('content-type') || '';
            data = ct.includes('application/json') ? await response.json() : { token: null, user: null };
            ok = true;
            break;
          }
        } catch (_) { }
      }

      if (!ok || !data) {
        throw new Error('Backend not reachable. Check dev proxy/port and that the API is running.');
      }

      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));

      dispatch({
        type: AUTH_ACTIONS.LOGIN_SUCCESS,
        payload: { user: data.user, token: data.token }
      });

      await fetchPermissions();

      message.success('Login successful!');
      return { success: true, user: data.user };
    } catch (error) {
      if (error?.name === 'AbortError') {
        error = new Error('Login request timed out. Please check your network or backend server.');
      }
      console.error('Login error:', error);
      dispatch({ type: AUTH_ACTIONS.LOGIN_FAILURE, payload: { error: error.message } });
      message.error(error.message);
      return { success: false, error: error.message };
    }
  };

  // Logout function
  const logout = async () => {
    try {
      // Call logout API if token exists
      if (state.token || localStorage.getItem('token')) {
        await apiCall('/auth/logout', { method: 'POST' });
      }
    } catch (error) {
      console.error('Logout API error:', error);
      // Continue with logout even if API call fails
    } finally {
      // Clear local storage
      localStorage.removeItem('token');
      localStorage.removeItem('user');

      dispatch({ type: AUTH_ACTIONS.LOGOUT });
      message.success('Logged out successfully');
    }
  };

  // Fetch user permissions
  const fetchPermissions = async () => {
    try {
      const data = await apiCall('/auth/permissions');
      dispatch({
        type: AUTH_ACTIONS.SET_PERMISSIONS,
        payload: data.permissions
      });
    } catch (error) {
      console.error('Failed to fetch permissions:', error);
    }
  };

  // Check if user has permission
  const hasPermission = (resource, action) => {
    if (!state.isAuthenticated || !state.permissions) {
      return false;
    }
    if (state.user?.role === 'admin' || state.user?.role === 'production_manager') {
      return true;
    }
    const alias = String(resource || '').toLowerCase();
    if (action == null) {
      const map = {
        manage_users: [{ resource: 'users', action: 'read' }, { resource: 'users', action: 'update' }, { resource: 'users', action: 'create' }],
        manage_materials: [{ resource: 'materials', action: 'read' }, { resource: 'materials', action: 'update' }, { resource: 'materials', action: 'create' }],
        manage_inventory: [{ resource: 'inventory', action: 'update' }, { resource: 'inventory', action: 'create' }],
        manage_purchasing: [{ resource: 'purchase_requests', action: 'create' }, { resource: 'purchase_orders', action: 'create' }, { resource: 'receipts', action: 'create' }],
        manage_requisitions: [{ resource: 'requisitions', action: 'create' }, { resource: 'requisitions', action: 'update' }],
        mrp: [{ resource: 'mrp', action: 'read' }, { resource: 'mrp', action: 'run' }, { resource: 'mrp', action: 'confirm' }],
        eco: [{ resource: 'eco', action: 'read' }, { resource: 'eco', action: 'update' }, { resource: 'eco', action: 'approve' }]
      };
      const combos = map[alias];
      if (Array.isArray(combos)) {
        return combos.some(({ resource: r, action: a }) => {
          const perms = state.permissions[r];
          return perms && perms.includes(a);
        });
      }
    }
    const resourcePermissions = state.permissions[resource];
    return resourcePermissions && resourcePermissions.includes(action);
  };

  // Check if user has any of the specified roles
  const hasRole = (roles) => {
    if (!state.isAuthenticated || !state.user) {
      return false;
    }

    const userRole = state.user.role;
    return Array.isArray(roles) ? roles.includes(userRole) : roles === userRole;
  };

  // Get current user info
  const getCurrentUser = async () => {
    try {
      const data = await apiCall('/auth/me');
      dispatch({
        type: AUTH_ACTIONS.UPDATE_USER,
        payload: data.user
      });
      return data.user;
    } catch (error) {
      console.error('Failed to get current user:', error);
      return null;
    }
  };

  // Change password
  const changePassword = async (currentPassword, newPassword) => {
    try {
      await apiCall('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword })
      });

      message.success('Password changed successfully');
      return { success: true };
    } catch (error) {
      console.error('Password change error:', error);
      message.error(error.message);
      return { success: false, error: error.message };
    }
  };

  // Initialize auth state from localStorage (optional)
  useEffect(() => {
    const initializeAuth = async () => {
      try {
        if (!ENABLE_AUTO_LOGIN) {
          // Do not restore sessions automatically; require explicit login
          dispatch({ type: AUTH_ACTIONS.SET_LOADING, payload: false });
          return;
        }

        const token = localStorage.getItem('token');
        const userStr = localStorage.getItem('user');

        if (token && userStr) {
          const user = JSON.parse(userStr);

          // Verify token is still valid
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 15000);
          let response;
          try {
            response = await fetch(`${API_BASE_URL}/auth/me`, {
              headers: {
                Authorization: `Bearer ${token}`
              },
              signal: controller.signal
            });
          } finally {
            clearTimeout(timeoutId);
          }

          if (response.ok) {
            const data = await response.json();
            dispatch({
              type: AUTH_ACTIONS.LOGIN_SUCCESS,
              payload: {
                user: data.user,
                token
              }
            });

            // Fetch permissions (non-blocking)
            fetchPermissions().catch(err => {
              console.error('Permissions fetch error:', err);
            });
          } else {
            // Token is invalid, clear storage
            localStorage.removeItem('token');
            localStorage.removeItem('user');
          }
        }
      } catch (error) {
        console.error('Auth initialization error:', error);
        // Clear invalid data
        localStorage.removeItem('token');
        localStorage.removeItem('user');
      } finally {
        dispatch({ type: AUTH_ACTIONS.SET_LOADING, payload: false });
      }
    };

    initializeAuth();
  }, []);

  // Clear error function
  const clearError = () => {
    dispatch({ type: AUTH_ACTIONS.CLEAR_ERROR });
  };

  // Context value
  const value = {
    // State
    ...state,

    // Actions
    login,
    logout,
    hasPermission,
    hasRole,
    getCurrentUser,
    changePassword,
    clearError,
    apiCall,
    updateUser: (userData) => {
      dispatch({ type: AUTH_ACTIONS.UPDATE_USER, payload: userData });
      const currentUser = JSON.parse(localStorage.getItem('user') || '{}');
      localStorage.setItem('user', JSON.stringify({ ...currentUser, ...userData }));
    },

    // Helper functions
    isAdmin: () => hasRole(['admin']),
    isProductionManager: () => hasRole(['production_manager']),
    isProductionEngineer: () => hasRole(['production_engineer']),
    isAccountant: () => hasRole(['accountant']),
    canManageUsers: () => hasPermission('users', 'create') || hasRole(['admin', 'production_manager']),
    canManageMaterials: () => hasPermission('materials', 'create'),
    canManageBOMs: () => hasPermission('boms', 'create'),
    canViewReports: () => hasPermission('reports', 'read'),
    canExportData: () => hasPermission('reports', 'export')
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

// Custom hook to use auth context
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

// HOC for protected routes
export const withAuth = (Component, requiredPermissions = null) => {
  return function AuthenticatedComponent(props) {
    const { isAuthenticated, isLoading, hasPermission } = useAuth();

    if (isLoading) {
      return <div>Loading...</div>;
    }

    if (!isAuthenticated) {
      return <div>Please login to access this page.</div>;
    }

    if (requiredPermissions) {
      const { resource, action } = requiredPermissions;
      if (!hasPermission(resource, action)) {
        return <div>You don't have permission to access this page.</div>;
      }
    }

    return <Component {...props} />;
  };
};

export default AuthContext;
