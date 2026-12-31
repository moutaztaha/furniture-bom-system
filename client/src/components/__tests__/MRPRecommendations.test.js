import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MRPRecommendations from '../MRPRecommendations';
import { api } from '../../services/api';

// Mock the API module
jest.mock('../../services/api', () => ({
  api: {
    get: jest.fn(),
    post: jest.fn()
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

describe('MRPRecommendations', () => {
  const mockRecommendations = [
    {
      id: 1,
      material_name: 'Material A',
      qty: 100,
      unit: 'pcs',
      due_date: '2024-01-15',
      supplier_name: 'Supplier A',
      status: 'draft'
    },
    {
      id: 2,
      material_name: 'Material B',
      qty: 50,
      unit: 'kg',
      due_date: '2024-01-20',
      supplier_name: 'Supplier B',
      status: 'draft'
    }
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    api.get.mockResolvedValue({ data: mockRecommendations });
  });

  test('renders recommendations table', async () => {
    render(<MRPRecommendations />);
    
    await waitFor(() => {
      expect(screen.getByText('Material A')).toBeInTheDocument();
      expect(screen.getByText('Material B')).toBeInTheDocument();
    });
  });

  test('loads recommendations on mount', async () => {
    render(<MRPRecommendations />);
    
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/mrp/recommendations');
    });
  });

  test('allows row selection', async () => {
    render(<MRPRecommendations />);
    
    await waitFor(() => {
      expect(screen.getByText('Material A')).toBeInTheDocument();
    });

    const checkboxes = screen.getAllByRole('checkbox');
    expect(checkboxes.length).toBeGreaterThan(0);
  });

  test('confirms selected recommendations', async () => {
    api.post.mockResolvedValue({ data: { confirmed: 2 } });
    
    render(<MRPRecommendations />);
    
    await waitFor(() => {
      expect(screen.getByText('Material A')).toBeInTheDocument();
    });

    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[1]); // Select first row
    fireEvent.click(checkboxes[2]); // Select second row

    const confirmButton = screen.getByRole('button', { name: /confirm selected/i });
    fireEvent.click(confirmButton);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/mrp/confirm', { recommendation_ids: '1,2' });
    });
  });

  test('disables confirm button when no selections', async () => {
    render(<MRPRecommendations />);
    
    await waitFor(() => {
      expect(screen.getByText('Material A')).toBeInTheDocument();
    });

    const confirmButton = screen.getByRole('button', { name: /confirm selected/i });
    expect(confirmButton).toBeDisabled();
  });

  test('shows reload functionality', async () => {
    render(<MRPRecommendations />);
    
    const reloadButton = screen.getByRole('button', { name: /reload/i });
    expect(reloadButton).toBeInTheDocument();

    fireEvent.click(reloadButton);

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledTimes(2); // Initial load + reload
    });
  });

  test('handles API errors gracefully', async () => {
    api.get.mockRejectedValue(new Error('Server error'));
    
    render(<MRPRecommendations />);
    
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/mrp/recommendations');
    });
  });

  test('displays empty state when no recommendations', async () => {
    api.get.mockResolvedValue({ data: [] });
    
    render(<MRPRecommendations />);
    
    await waitFor(() => {
      expect(screen.getByText('Material')).toBeInTheDocument(); // Table header
    });
  });
});
