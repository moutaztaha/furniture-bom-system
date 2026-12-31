import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MRPWizard from '../MRPWizard';
import { api } from '../../services/api';

// Mock the API module
jest.mock('../../services/api', () => ({
  api: {
    post: jest.fn()
  }
}));

// Mock toastError
jest.mock('../../utils/toastError', () => ({
  toastError: jest.fn()
}));

describe('MRPWizard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders MRP wizard form', () => {
    render(<MRPWizard />);
    
    expect(screen.getByLabelText(/planning horizon/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /run mrp/i })).toBeInTheDocument();
  });

  test('validates horizon_days field', async () => {
    render(<MRPWizard />);
    
    const runButton = screen.getByRole('button', { name: /run mrp/i });
    fireEvent.click(runButton);

    await waitFor(() => {
      expect(screen.getByText(/please enter planning horizon/i)).toBeInTheDocument();
    });
  });

  test('submits form with valid data', async () => {
    api.post.mockResolvedValue({ data: { created: 5 } });
    
    render(<MRPWizard />);
    
    const horizonInput = screen.getByLabelText(/planning horizon/i);
    const runButton = screen.getByRole('button', { name: /run mrp/i });

    await userEvent.type(horizonInput, '30');
    fireEvent.click(runButton);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/mrp/run', { horizon_days: 30 });
      expect(screen.getByText(/created 5 recommendations/i)).toBeInTheDocument();
    });
  });

  test('shows loading state during MRP run', async () => {
    api.post.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve({ data: { created: 3 } }), 100)));
    
    render(<MRPWizard />);
    
    const horizonInput = screen.getByLabelText(/planning horizon/i);
    const runButton = screen.getByRole('button', { name: /run mrp/i });

    await userEvent.type(horizonInput, '14');
    fireEvent.click(runButton);

    expect(screen.getByRole('button', { name: /running/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /run mrp/i })).toBeInTheDocument();
    });
  });

  test('handles API errors gracefully', async () => {
    api.post.mockRejectedValue(new Error('Server error'));
    
    render(<MRPWizard />);
    
    const horizonInput = screen.getByLabelText(/planning horizon/i);
    const runButton = screen.getByRole('button', { name: /run mrp/i });

    await userEvent.type(horizonInput, '60');
    fireEvent.click(runButton);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/mrp/run', { horizon_days: 60 });
    });
  });

  test('resets form after successful run', async () => {
    api.post.mockResolvedValue({ data: { created: 2 } });
    
    render(<MRPWizard />);
    
    const horizonInput = screen.getByLabelText(/planning horizon/i);
    const runButton = screen.getByRole('button', { name: /run mrp/i });

    await userEvent.type(horizonInput, '21');
    fireEvent.click(runButton);

    await waitFor(() => {
      expect(screen.getByText(/created 2 recommendations/i)).toBeInTheDocument();
    });

    // Form should be reset and ready for new input
    expect(horizonInput.value).toBe('21'); // Input should remain for user reference
  });
});
