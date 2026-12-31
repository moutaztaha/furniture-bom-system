/**
 * useTheme Hook
 * Manages dark/light theme with persistence and system preference detection
 */

import { useCallback, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';

/**
 * Custom hook for theme management
 * - Persists theme preference to localStorage
 * - Detects system color scheme preference
 * - Applies theme to document root
 */
export const useTheme = () => {
    const { state, actions } = useAppContext();
    const theme = state.user.preferences.theme || 'light';

    // Apply theme to document
    const applyTheme = useCallback((themeName) => {
        document.documentElement.setAttribute('data-theme', themeName);

        // Update meta theme-color for browser UI
        const metaThemeColor = document.querySelector('meta[name="theme-color"]');
        if (metaThemeColor) {
            metaThemeColor.setAttribute('content', themeName === 'dark' ? '#1f2937' : '#ffffff');
        }

        // Store preference
        localStorage.setItem('theme', themeName);
    }, []);

    // Toggle between light and dark
    const toggleTheme = useCallback(() => {
        const newTheme = theme === 'dark' ? 'light' : 'dark';
        actions.setUserPreference('theme', newTheme);
        applyTheme(newTheme);
    }, [theme, actions, applyTheme]);

    // Set specific theme
    const setTheme = useCallback((themeName) => {
        actions.setUserPreference('theme', themeName);
        applyTheme(themeName);
    }, [actions, applyTheme]);

    // Initialize theme on mount
    useEffect(() => {
        // Check for saved preference
        const savedTheme = localStorage.getItem('theme');

        if (savedTheme) {
            actions.setUserPreference('theme', savedTheme);
            applyTheme(savedTheme);
        } else {
            // Check system preference
            const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
            const systemTheme = prefersDark ? 'dark' : 'light';
            actions.setUserPreference('theme', systemTheme);
            applyTheme(systemTheme);
        }

        // Listen for system theme changes
        const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
        const handleChange = (e) => {
            // Only auto-switch if no explicit preference saved
            if (!localStorage.getItem('theme')) {
                const newTheme = e.matches ? 'dark' : 'light';
                actions.setUserPreference('theme', newTheme);
                applyTheme(newTheme);
            }
        };

        mediaQuery.addEventListener('change', handleChange);
        return () => mediaQuery.removeEventListener('change', handleChange);
    }, [actions, applyTheme]);

    return {
        theme,
        isDark: theme === 'dark',
        isLight: theme === 'light',
        toggleTheme,
        setTheme
    };
};

export default useTheme;
