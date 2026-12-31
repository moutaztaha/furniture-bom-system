import React, { createContext, useContext, useReducer, useCallback } from 'react';
import { CacheManager } from '../hooks/useCache';

// Initial state
const initialState = {
  // User preferences
  user: {
    preferences: {
      theme: 'light',
      pageSize: 10,
      currency: 'USD',
      dateFormat: 'MM/DD/YYYY'
    }
  },
  
  // Global loading states
  loading: {
    materials: false,
    boms: false,
    orders: false,
    categories: false
  },
  
  // Global data cache
  cache: {
    categories: null,
    subcategories: null,
    lastUpdated: null
  },
  
  // Notifications and messages
  notifications: [],
  
  // Global filters and search
  globalFilters: {
    dateRange: null,
    categories: [],
    costRange: [0, 1000]
  },
  
  // UI state
  ui: {
    sidebarCollapsed: false,
    activeTab: 'dashboard',
    accountingOpenEntryId: null,
    modals: {
      materialForm: false,
      bomForm: false,
      orderForm: false,
      profile: false,
      settings: false
    }
  }
};

// Action types
const ActionTypes = {
  // User actions
  SET_USER_PREFERENCE: 'SET_USER_PREFERENCE',
  SET_USER_PREFERENCES: 'SET_USER_PREFERENCES',
  
  // Loading actions
  SET_LOADING: 'SET_LOADING',
  SET_MULTIPLE_LOADING: 'SET_MULTIPLE_LOADING',
  
  // Cache actions
  SET_CACHE_DATA: 'SET_CACHE_DATA',
  CLEAR_CACHE: 'CLEAR_CACHE',
  CLEAR_ALL_CACHE: 'CLEAR_ALL_CACHE',
  
  // Notification actions
  ADD_NOTIFICATION: 'ADD_NOTIFICATION',
  REMOVE_NOTIFICATION: 'REMOVE_NOTIFICATION',
  CLEAR_NOTIFICATIONS: 'CLEAR_NOTIFICATIONS',
  
  // Filter actions
  SET_GLOBAL_FILTER: 'SET_GLOBAL_FILTER',
  CLEAR_GLOBAL_FILTERS: 'CLEAR_GLOBAL_FILTERS',
  
  // UI actions
  SET_UI_STATE: 'SET_UI_STATE',
  TOGGLE_SIDEBAR: 'TOGGLE_SIDEBAR',
  SET_ACTIVE_TAB: 'SET_ACTIVE_TAB',
  SET_MODAL_STATE: 'SET_MODAL_STATE'
};

// Reducer function
const appReducer = (state, action) => {
  switch (action.type) {
    case ActionTypes.SET_USER_PREFERENCE:
      return {
        ...state,
        user: {
          ...state.user,
          preferences: {
            ...state.user.preferences,
            [action.payload.key]: action.payload.value
          }
        }
      };
      
    case ActionTypes.SET_USER_PREFERENCES:
      return {
        ...state,
        user: {
          ...state.user,
          preferences: {
            ...state.user.preferences,
            ...action.payload
          }
        }
      };
      
    case ActionTypes.SET_LOADING:
      return {
        ...state,
        loading: {
          ...state.loading,
          [action.payload.key]: action.payload.value
        }
      };
      
    case ActionTypes.SET_MULTIPLE_LOADING:
      return {
        ...state,
        loading: {
          ...state.loading,
          ...action.payload
        }
      };
      
    case ActionTypes.SET_CACHE_DATA:
      return {
        ...state,
        cache: {
          ...state.cache,
          [action.payload.key]: action.payload.data,
          lastUpdated: new Date().toISOString()
        }
      };
      
    case ActionTypes.CLEAR_CACHE:
      return {
        ...state,
        cache: {
          ...state.cache,
          [action.payload.key]: null
        }
      };
      
    case ActionTypes.CLEAR_ALL_CACHE:
      return {
        ...state,
        cache: {
          categories: null,
          subcategories: null,
          lastUpdated: null
        }
      };
      
    case ActionTypes.ADD_NOTIFICATION:
      return {
        ...state,
        notifications: [
          ...state.notifications,
          {
            id: Date.now(),
            timestamp: new Date().toISOString(),
            ...action.payload
          }
        ]
      };
      
    case ActionTypes.REMOVE_NOTIFICATION:
      return {
        ...state,
        notifications: state.notifications.filter(
          notification => notification.id !== action.payload.id
        )
      };
      
    case ActionTypes.CLEAR_NOTIFICATIONS:
      return {
        ...state,
        notifications: []
      };
      
    case ActionTypes.SET_GLOBAL_FILTER:
      return {
        ...state,
        globalFilters: {
          ...state.globalFilters,
          [action.payload.key]: action.payload.value
        }
      };
      
    case ActionTypes.CLEAR_GLOBAL_FILTERS:
      return {
        ...state,
        globalFilters: {
          dateRange: null,
          categories: [],
          costRange: [0, 1000]
        }
      };
      
    case ActionTypes.SET_UI_STATE:
      return {
        ...state,
        ui: {
          ...state.ui,
          [action.payload.key]: action.payload.value
        }
      };
      
    case ActionTypes.TOGGLE_SIDEBAR:
      return {
        ...state,
        ui: {
          ...state.ui,
          sidebarCollapsed: !state.ui.sidebarCollapsed
        }
      };
      
    case ActionTypes.SET_ACTIVE_TAB:
      return {
        ...state,
        ui: {
          ...state.ui,
          activeTab: action.payload
        }
      };
      
    case ActionTypes.SET_MODAL_STATE:
      return {
        ...state,
        ui: {
          ...state.ui,
          modals: {
            ...state.ui.modals,
            [action.payload.modal]: action.payload.open
          }
        }
      };
      
    default:
      return state;
  }
};

// Create context
const AppContext = createContext();

// Context provider component
export const AppProvider = ({ children }) => {
  const [state, dispatch] = useReducer(appReducer, initialState);

  // Action creators
  const actions = {
    // User preference actions
    setUserPreference: useCallback((key, value) => {
      dispatch({
        type: ActionTypes.SET_USER_PREFERENCE,
        payload: { key, value }
      });
    }, []),

    setUserPreferences: useCallback((preferences) => {
      dispatch({
        type: ActionTypes.SET_USER_PREFERENCES,
        payload: preferences
      });
    }, []),

    // Loading actions
    setLoading: useCallback((key, value) => {
      dispatch({
        type: ActionTypes.SET_LOADING,
        payload: { key, value }
      });
    }, []),

    setMultipleLoading: useCallback((loadingStates) => {
      dispatch({
        type: ActionTypes.SET_MULTIPLE_LOADING,
        payload: loadingStates
      });
    }, []),

    // Cache actions
    setCacheData: useCallback((key, data) => {
      dispatch({
        type: ActionTypes.SET_CACHE_DATA,
        payload: { key, data }
      });
    }, []),

    clearCache: useCallback((key) => {
      dispatch({
        type: ActionTypes.CLEAR_CACHE,
        payload: { key }
      });
    }, []),

    clearAllCache: useCallback(() => {
      dispatch({ type: ActionTypes.CLEAR_ALL_CACHE });
      CacheManager.clearAll();
    }, []),

    // Notification actions
    addNotification: useCallback((notification) => {
      dispatch({
        type: ActionTypes.ADD_NOTIFICATION,
        payload: notification
      });
    }, []),

    removeNotification: useCallback((id) => {
      dispatch({
        type: ActionTypes.REMOVE_NOTIFICATION,
        payload: { id }
      });
    }, []),

    clearNotifications: useCallback(() => {
      dispatch({ type: ActionTypes.CLEAR_NOTIFICATIONS });
    }, []),

    // Filter actions
    setGlobalFilter: useCallback((key, value) => {
      dispatch({
        type: ActionTypes.SET_GLOBAL_FILTER,
        payload: { key, value }
      });
    }, []),

    clearGlobalFilters: useCallback(() => {
      dispatch({ type: ActionTypes.CLEAR_GLOBAL_FILTERS });
    }, []),

    // UI actions
    setUIState: useCallback((key, value) => {
      dispatch({
        type: ActionTypes.SET_UI_STATE,
        payload: { key, value }
      });
    }, []),

    toggleSidebar: useCallback(() => {
      dispatch({ type: ActionTypes.TOGGLE_SIDEBAR });
    }, []),

    setActiveTab: useCallback((tab) => {
      dispatch({
        type: ActionTypes.SET_ACTIVE_TAB,
        payload: tab
      });
    }, []),

    setModalState: useCallback((modal, open) => {
      dispatch({
        type: ActionTypes.SET_MODAL_STATE,
        payload: { modal, open }
      });
    }, []),

    // Convenience: open specific journal entry in Accounting and set active tab
    openAccountingJournalEntry: useCallback((entryId) => {
      dispatch({ type: ActionTypes.SET_ACTIVE_TAB, payload: 'accounting' });
      dispatch({ type: ActionTypes.SET_UI_STATE, payload: { key: 'accountingOpenEntryId', value: entryId } });
    }, [])
  };

  const value = {
    state,
    actions,
    // Computed values
    isLoading: Object.values(state.loading).some(loading => loading),
    hasNotifications: state.notifications.length > 0,
    cacheStats: CacheManager.getStats()
  };

  return (
    <AppContext.Provider value={value}>
      {children}
    </AppContext.Provider>
  );
};

// Custom hook to use the app context
export const useAppContext = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useAppContext must be used within an AppProvider');
  }
  return context;
};

// Selector hooks for specific parts of state
export const useUserPreferences = () => {
  const { state } = useAppContext();
  return state.user.preferences;
};

export const useLoadingState = (key) => {
  const { state } = useAppContext();
  return key ? state.loading[key] : state.loading;
};

export const useGlobalFilters = () => {
  const { state } = useAppContext();
  return state.globalFilters;
};

export const useUIState = () => {
  const { state } = useAppContext();
  return state.ui;
};

export const useNotifications = () => {
  const { state } = useAppContext();
  return state.notifications;
};

export default AppContext;