import { useState, useEffect } from 'react';

/**
 * Custom hook for debouncing values
 * Useful for search inputs to avoid excessive API calls
 * 
 * @param {any} value - The value to debounce
 * @param {number} delay - Delay in milliseconds (default: 300ms)
 * @returns {any} - The debounced value
 */
export const useDebounce = (value, delay = 300) => {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);

  return debouncedValue;
};

/**
 * Custom hook for debounced search with loading state
 * Provides additional functionality for search scenarios
 * 
 * @param {string} searchTerm - The search term to debounce
 * @param {function} onSearch - Callback function to execute when search term changes
 * @param {number} delay - Delay in milliseconds (default: 300ms)
 * @returns {object} - Object containing debouncedSearchTerm and isSearching state
 */
export const useDebouncedSearch = (searchTerm, onSearch, delay = 300) => {
  const [isSearching, setIsSearching] = useState(false);
  const debouncedSearchTerm = useDebounce(searchTerm, delay);

  useEffect(() => {
    if (searchTerm !== debouncedSearchTerm) {
      setIsSearching(true);
    }
  }, [searchTerm, debouncedSearchTerm]);

  useEffect(() => {
    if (onSearch && typeof onSearch === 'function') {
      onSearch(debouncedSearchTerm);
      setIsSearching(false);
    }
  }, [debouncedSearchTerm, onSearch]);

  return {
    debouncedSearchTerm,
    isSearching
  };
};

export default useDebounce;