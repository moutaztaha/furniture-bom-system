import { useState, useEffect } from 'react';

// Breakpoint definitions
const BREAKPOINTS = {
  xs: 0,
  sm: 576,
  md: 768,
  lg: 992,
  xl: 1200,
  xxl: 1600
};

const useResponsive = () => {
  const [screenSize, setScreenSize] = useState({
    width: window.innerWidth,
    height: window.innerHeight
  });

  const [breakpoint, setBreakpoint] = useState('lg');
  const [isMobile, setIsMobile] = useState(false);
  const [isTablet, setIsTablet] = useState(false);
  const [isDesktop, setIsDesktop] = useState(true);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    // Detect touch device
    const checkTouchDevice = () => {
      return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    };

    setIsTouchDevice(checkTouchDevice());

    const handleResize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;

      setScreenSize({ width, height });

      // Determine breakpoint
      let currentBreakpoint = 'xs';
      Object.entries(BREAKPOINTS).forEach(([key, value]) => {
        if (width >= value) {
          currentBreakpoint = key;
        }
      });
      setBreakpoint(currentBreakpoint);

      // Set device type flags
      setIsMobile(width <= BREAKPOINTS.md);
      setIsTablet(width > BREAKPOINTS.md && width <= BREAKPOINTS.lg);
      setIsDesktop(width > BREAKPOINTS.lg);
    };

    handleResize(); // Initial check
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  // Utility functions
  const isBreakpoint = (bp) => {
    const bpValue = BREAKPOINTS[bp];
    return screenSize.width >= bpValue;
  };

  const isBreakpointDown = (bp) => {
    const bpValue = BREAKPOINTS[bp];
    return screenSize.width < bpValue;
  };

  const isBreakpointBetween = (minBp, maxBp) => {
    const minValue = BREAKPOINTS[minBp];
    const maxValue = BREAKPOINTS[maxBp];
    return screenSize.width >= minValue && screenSize.width < maxValue;
  };

  // Get responsive column configuration for Ant Design Grid
  const getResponsiveColumns = (config) => {
    const defaultConfig = {
      xs: 24,
      sm: 12,
      md: 8,
      lg: 6,
      xl: 4,
      xxl: 3
    };

    return { ...defaultConfig, ...config };
  };

  // Get responsive table scroll configuration
  const getTableScroll = (minWidth = 800) => {
    if (isMobile) {
      return { x: 'max-content', y: 400 };
    }
    if (isTablet) {
      return { x: minWidth, y: 500 };
    }
    return { x: minWidth };
  };

  // Get responsive pagination configuration
  const getPaginationConfig = (total, defaultPageSize = 10) => {
    const pageSize = isMobile ? 5 : isTablet ? 8 : defaultPageSize;
    
    return {
      total,
      pageSize,
      showSizeChanger: !isMobile,
      showQuickJumper: !isMobile,
      showTotal: (total, range) => 
        isMobile 
          ? `${range[0]}-${range[1]} of ${total}`
          : `${range[0]}-${range[1]} of ${total} items`,
      size: isMobile ? 'small' : 'default'
    };
  };

  // Get responsive modal configuration
  const getModalConfig = () => {
    if (isMobile) {
      return {
        width: '95vw',
        style: { top: 20 },
        bodyStyle: { padding: '16px' }
      };
    }
    if (isTablet) {
      return {
        width: '80vw',
        style: { top: 50 },
        bodyStyle: { padding: '20px' }
      };
    }
    return {
      width: 800,
      bodyStyle: { padding: '24px' }
    };
  };

  // Get responsive form layout
  const getFormLayout = () => {
    if (isMobile) {
      return {
        layout: 'vertical',
        labelCol: { span: 24 },
        wrapperCol: { span: 24 }
      };
    }
    return {
      layout: 'horizontal',
      labelCol: { span: 6 },
      wrapperCol: { span: 18 }
    };
  };

  // Get responsive button size
  const getButtonSize = () => {
    return isMobile ? 'large' : 'middle';
  };

  // Get responsive space size
  const getSpaceSize = () => {
    return isMobile ? 'small' : 'middle';
  };

  // Get responsive card size
  const getCardSize = () => {
    return isMobile ? 'small' : 'default';
  };

  return {
    // Screen information
    screenSize,
    breakpoint,
    
    // Device type flags
    isMobile,
    isTablet,
    isDesktop,
    isTouchDevice,
    
    // Utility functions
    isBreakpoint,
    isBreakpointDown,
    isBreakpointBetween,
    
    // Component configuration helpers
    getResponsiveColumns,
    getTableScroll,
    getPaginationConfig,
    getModalConfig,
    getFormLayout,
    getButtonSize,
    getSpaceSize,
    getCardSize,
    
    // Constants
    BREAKPOINTS
  };
};

export default useResponsive;