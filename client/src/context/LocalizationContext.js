import React, { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react';
import en_data from '../locales/en.json';
import ar_data from '../locales/ar.json';

// Merge manual and auto-extracted strings.
// The new AST script stores extracted strings under .auto object
const en = en_data;
const ar = ar_data;

// Supported languages
export const LANGUAGES = {
    EN: 'en',
    AR: 'ar'
};

// Translation dictionaries
const translations = {
    en,
    ar
};

// Create context
const LocalizationContext = createContext();

// Get nested value from object using dot notation
const getNestedValue = (obj, path) => {
    return path.split('.').reduce((current, key) =>
        current && current[key] !== undefined ? current[key] : null, obj);
};

// LocalizationProvider component
export const LocalizationProvider = ({ children }) => {
    // Initialize language from localStorage or default to English
    const [language, setLanguageState] = useState(() => {
        const saved = localStorage.getItem('bom-language');
        return saved && Object.values(LANGUAGES).includes(saved) ? saved : LANGUAGES.EN;
    });

    // Persist language preference
    useEffect(() => {
        localStorage.setItem('bom-language', language);

        // Update HTML attributes for RTL support
        document.documentElement.lang = language;
        document.documentElement.dir = language === LANGUAGES.AR ? 'rtl' : 'ltr';

        // Add/remove RTL class for additional styling hooks
        if (language === LANGUAGES.AR) {
            document.body.classList.add('rtl');
        } else {
            document.body.classList.remove('rtl');
        }
    }, [language]);

    // Set language with validation
    const setLanguage = useCallback((lang) => {
        if (Object.values(LANGUAGES).includes(lang)) {
            setLanguageState(lang);
        } else {
            console.warn(`Unsupported language: ${lang}`);
        }
    }, []);

    // Toggle between English and Arabic
    const toggleLanguage = useCallback(() => {
        setLanguageState(prev => prev === LANGUAGES.EN ? LANGUAGES.AR : LANGUAGES.EN);
    }, []);

    // Translation function - supports nested keys like 'dashboard.title'
    const t = useCallback((key, params = {}) => {
        const dictionary = translations[language] || translations[LANGUAGES.EN];
        let text = getNestedValue(dictionary, key);

        // Extract defaultValue if provided in params
        const defaultValue = typeof params === 'object' ? params.defaultValue : undefined;
        const interpolationParams = typeof params === 'object' ? { ...params } : {};
        if (defaultValue !== undefined) delete interpolationParams.defaultValue;

        // Fallback to English if key not found in current language
        if (text === null) {
            text = getNestedValue(translations[LANGUAGES.EN], key);
        }

        // Return defaultValue or key if translation not found
        if (text === null) {
            if (defaultValue !== undefined) return defaultValue;
            console.warn(`Translation key not found: ${key}`);
            return key;
        }

        // Replace placeholders like {name} with actual values
        if (typeof text === 'string' && Object.keys(interpolationParams).length > 0) {
            Object.entries(interpolationParams).forEach(([paramKey, value]) => {
                text = text.replace(new RegExp(`\\{${paramKey}\\}`, 'g'), String(value));
            });
        }

        return text;
    }, [language]);

    // Computed values
    const isRTL = language === LANGUAGES.AR;
    const isArabic = language === LANGUAGES.AR;
    const isEnglish = language === LANGUAGES.EN;

    // Memoize context value to prevent unnecessary re-renders
    const value = useMemo(() => ({
        language,
        setLanguage,
        toggleLanguage,
        t,
        isRTL,
        isArabic,
        isEnglish,
        LANGUAGES,
        // Direction for Ant Design components
        direction: isRTL ? 'rtl' : 'ltr'
    }), [language, setLanguage, toggleLanguage, t, isRTL, isArabic, isEnglish]);

    return (
        <LocalizationContext.Provider value={value}>
            {children}
        </LocalizationContext.Provider>
    );
};

// Hook to use localization context
export const useLocalization = () => {
    const context = useContext(LocalizationContext);
    if (!context) {
        throw new Error('useLocalization must be used within a LocalizationProvider');
    }
    return context;
};

// Shorthand hook for just the translation function
export const useTranslation = () => {
    const { t, language, isRTL } = useLocalization();
    return { t, language, isRTL };
};

export default LocalizationContext;
