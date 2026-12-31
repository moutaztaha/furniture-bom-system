import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProcurementPlan from '../ProcurementPlan';
import { api } from '../../services/api';

// Mock the API module
jest.mock('../../services/api', () => ({
  api: {
    get: jest.fn()
  }
}));

// Mock toastError
jest.mock('../../utils/toastError', () => ({
  toastError: jest.fn()
}));

// Mock useSavedView hook
jest.mock('../../hooks/useSavedView', () => ({
  useSavedView: jest.fn(() => ({
    view: {},
    updateView: jest.fn()
  }))
}));

describe('ProcurementPlan', () => {
  const mockRecommendations = [
    {
      id: 1,
      material_name: 'Material A',
      qty: 100,
      unit: 'pcs',
      due_date: '2024-01-15',
      supplier_name: 'Supplier A'
    },
    {
      id: 2,
      material_name: 'Material A',
      qty: 50,
      unit: 'pcs',
      due_date: '2024-01-15',
      supplier_name: 'Supplier A'
    },
    {
      id: 3,
      material_name: 'Material B',
      qty: 75,
      unit: 'kg',
      due_date: '2024-01-20',
      supplier_name: 'Supplier B'
    }
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    api.get.mockResolvedValue({ data: mockRecommendations });
  });

  test('renders procurement plan table', async () => {
    render(<ProcurementPlan />);
    
    await waitFor(() => {
      expect(screen.getByText('Material A')).toBeInTheDocument();
      expect(screen.getByText('Material B')).toBeInTheDocument();
    });
  });

  test('aggregates recommendations by material and due date', async () => {
    render(<ProcurementPlan />);
    
    await waitFor(() => {
      // Material A should be aggregated (100 + 50 = 150)
      expect(screen.getByText('150')).toBeInTheDocument();
      // Material B should remain 75
      expect(screen.getByText('75')).toBeInTheDocument();
    });
  });

  test('loads recommendations on mount', async () => {
    render(<ProcurementPlan />);
    
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/mrp/recommendations');
    });
  });

  test('exports data to CSV', async () => {
    // Mock createObjectURL and revokeObjectURL
    global.URL.createObjectURL = jest.fn(() => 'blob:test');
    global.URL.revokeObjectURL = jest.fn();
    
    // Mock document.createElement and click
    const mockClick = jest.fn();
    const mockAnchor = { click: mockClick, href: '', download: '' };
    jest.spyOn(document, 'createElement').mockReturnValue(mockAnchor);

    render(<ProcurementPlan />);
    
    await waitFor(() => {
      expect(screen.getByText('Material A')).toBeInTheDocument();
    });

    const exportButton = screen.getByRole('button', { name: /export csv/i });
    fireEvent.click(exportButton);

    await waitFor(() => {
      expect(mockClick).toHaveBeenCalled();
      expect(document.createElement).toHaveBeenCalledWith('a');
    });
  });

  test('reloads data', async () => {
    render(<ProcurementPlan />);
    
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledTimes(1);
    });

    const reloadButton = screen.getByRole('button', { name: /reload/i });
    fireEvent.click(reloadButton);

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledTimes(2);
    });
  });

  test('handles empty recommendations', async () => {
    api.get.mockResolvedValue({ data: [] });
    
    render(<ProcurementPlan />);
    
    await waitFor(() => {
      expect(screen.getByText('Material')).toBeInTheDocument(); // Table header
    });
  });

  test('handles API errors gracefully', async () => {
    api.get.mockRejectedValue(new Error('Server error'));
    
    render(<ProcurementPlan />);
    
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/mrp/recommendations');
    });
  });

  test('groups by due date correctly', async () => {
    const mixedDateRecommendations = [
      {
        id: 1,
        material_name: 'Material A',
        qty: 100,
        unit: 'pcs',
        due_date: '2024-01-15T10:00:00Z',
        supplier_name: 'Supplier A'
      },
      {
        id: 2,
        material_name: 'Material A',
        qty: 50,
        unit: 'pcs',
        due_date: '2024-01-15T14:30:00Z',
        supplier_name: 'Supplier A'
      },
      {
        id: 3,
        material_name: 'Material A',
        qty: 75,
        unit: 'pcs',
        due_date: '2024-01-20T09:00:00Z',
        supplier_name: 'Supplier A'
      }
    ];

    api.get.mockResolvedValue({ data: mixedDateRecommendations });
    
    render(<ProcurementPlan />);
    
    await waitFor(() => {
      // Should have two groups: 2024-01-15 (150) and 2024-01-20 (75)
      expect(screen.getByText('150')).toBeInTheDocument();
      expect(screen.getByText('75')).toBeInTheDocument();
    });
  });
});
