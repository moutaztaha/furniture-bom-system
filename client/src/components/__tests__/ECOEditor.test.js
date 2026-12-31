import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ECOEditor from '../ECOEditor';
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

// Mock useAuth hook
jest.mock('../../context/AuthContext', () => ({
  useAuth: jest.fn(() => ({
    hasPermission: jest.fn((resource, action) => true)
  }))
}));

describe('ECOEditor', () => {
  const mockBOMs = [
    { id: 1, name: 'Test BOM A', revision: 'A' },
    { id: 2, name: 'Test BOM B', revision: 'B' }
  ];

  const mockItems = [
    { id: 1, material_name: 'Material A', qty: 10, unit: 'pcs', ref_des: 'R1' },
    { id: 2, material_name: 'Material B', qty: 5, unit: 'kg', ref_des: 'R2' }
  ];

  const mockHistory = [
    { id: 1, version: 2, description: t("auto.eco_1"), reason: 'Reason 1', status: 'proposed', created_at: '2024-01-01' }
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url === '/boms') {
        return Promise.resolve({ data: mockBOMs });
      } else if (url.includes('/items')) {
        return Promise.resolve({ data: mockItems });
      } else if (url.includes('/eco/history')) {
        return Promise.resolve({ data: mockHistory });
      }
      return Promise.resolve({ data: [] });
    });
  });

  test('renders ECO editor', async () => {
    render(<ECOEditor />);
    
    await waitFor(() => {
      expect(screen.getByText('ECO Editor')).toBeInTheDocument();
    });
  });

  test('loads BOMs on mount', async () => {
    render(<ECOEditor />);
    
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/boms');
    });
  });

  test('selects BOM and loads items', async () => {
    render(<ECOEditor />);
    
    await waitFor(() => {
      expect(screen.getByText('Test BOM A')).toBeInTheDocument();
    });

    const select = screen.getByRole('combobox');
    fireEvent.mouseDown(select);

    const option = screen.getByText('Test BOM A (A)');
    fireEvent.click(option);

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/boms/1/items');
      expect(api.get).toHaveBeenCalledWith('/boms/1/eco/history');
    });
  });

  test('adds new ECO item', async () => {
    render(<ECOEditor />);
    
    await waitFor(() => {
      expect(screen.getByText('Test BOM A')).toBeInTheDocument();
    });

    // Select BOM first
    const select = screen.getByRole('combobox');
    fireEvent.mouseDown(select);
    const option = screen.getByText('Test BOM A (A)');
    fireEvent.click(option);

    await waitFor(() => {
      expect(screen.getByText('Material A')).toBeInTheDocument();
    });

    const addButton = screen.getByRole('button', { name: /add item/i });
    fireEvent.click(addButton);

    // Should have 3 items now (2 existing + 1 new)
    const materialInputs = screen.getAllByPlaceholderText('Material name');
    expect(materialInputs.length).toBe(3);
  });

  test('proposes ECO with changes', async () => {
    api.post.mockResolvedValue({ data: { id: 1 } });
    
    render(<ECOEditor />);
    
    await waitFor(() => {
      expect(screen.getByText('Test BOM A')).toBeInTheDocument();
    });

    // Select BOM
    const select = screen.getByRole('combobox');
    fireEvent.mouseDown(select);
    const option = screen.getByText('Test BOM A (A)');
    fireEvent.click(option);

    await waitFor(() => {
      expect(screen.getByText('Material A')).toBeInTheDocument();
    });

    // Fill form
    const descriptionInput = screen.getByPlaceholderText('Describe the change');
    const reasonInput = screen.getByPlaceholderText('Why is this change needed?');

    await userEvent.type(descriptionInput, 'Test ECO Description');
    await userEvent.type(reasonInput, 'Test ECO Reason');

    // Propose ECO
    const proposeButton = screen.getByRole('button', { name: /propose eco/i });
    fireEvent.click(proposeButton);

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/boms/1/eco/propose', expect.objectContaining({
        bom_id: 1,
        description: t("auto.test_eco_description"),
        reason: 'Test ECO Reason'
      }));
    });
  });

  test('shows validation errors for required fields', async () => {
    render(<ECOEditor />);
    
    await waitFor(() => {
      expect(screen.getByText('Test BOM A')).toBeInTheDocument();
    });

    // Select BOM
    const select = screen.getByRole('combobox');
    fireEvent.mouseDown(select);
    const option = screen.getByText('Test BOM A (A)');
    fireEvent.click(option);

    // Try to propose without filling required fields
    const proposeButton = screen.getByRole('button', { name: /propose eco/i });
    fireEvent.click(proposeButton);

    await waitFor(() => {
      expect(screen.getByText(/please enter description/i)).toBeInTheDocument();
    });
  });

  test('exports ECO items to CSV', async () => {
    // Mock createObjectURL and revokeObjectURL
    global.URL.createObjectURL = jest.fn(() => 'blob:test');
    global.URL.revokeObjectURL = jest.fn();
    
    // Mock document.createElement and click
    const mockClick = jest.fn();
    const mockAnchor = { click: mockClick, href: '', download: '' };
    jest.spyOn(document, 'createElement').mockReturnValue(mockAnchor);

    render(<ECOEditor />);
    
    await waitFor(() => {
      expect(screen.getByText('Test BOM A')).toBeInTheDocument();
    });

    // Select BOM
    const select = screen.getByRole('combobox');
    fireEvent.mouseDown(select);
    const option = screen.getByText('Test BOM A (A)');
    fireEvent.click(option);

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

  test('shows ECO history modal', async () => {
    render(<ECOEditor />);
    
    await waitFor(() => {
      expect(screen.getByText('Test BOM A')).toBeInTheDocument();
    });

    // Select BOM
    const select = screen.getByRole('combobox');
    fireEvent.mouseDown(select);
    const option = screen.getByText('Test BOM A (A)');
    fireEvent.click(option);

    await waitFor(() => {
      expect(screen.getByText('Material A')).toBeInTheDocument();
    });

    const historyButton = screen.getByRole('button', { name: /view history/i });
    fireEvent.click(historyButton);

    await waitFor(() => {
      expect(screen.getByText('ECO History')).toBeInTheDocument();
      expect(screen.getByText('ECO 1')).toBeInTheDocument();
    });
  });

  test('compares BOM versions', async () => {
    api.get.mockImplementation((url) => {
      if (url.includes('/eco/compare')) {
        return Promise.resolve({
          data: {
            current_version: 1,
            proposed_version: 2,
            changes_count: 3,
            impact_level: 'medium'
          }
        });
      }
      return Promise.resolve({ data: [] });
    });
    
    render(<ECOEditor />);
    
    await waitFor(() => {
      expect(screen.getByText('Test BOM A')).toBeInTheDocument();
    });

    // Select BOM
    const select = screen.getByRole('combobox');
    fireEvent.mouseDown(select);
    const option = screen.getByText('Test BOM A (A)');
    fireEvent.click(option);

    await waitFor(() => {
      expect(screen.getByText('Material A')).toBeInTheDocument();
    });

    const compareButton = screen.getByRole('button', { name: /compare versions/i });
    fireEvent.click(compareButton);

    await waitFor(() => {
      expect(screen.getByText('ECO History')).toBeInTheDocument();
      expect(screen.getByText('v1')).toBeInTheDocument();
      expect(screen.getByText('v2')).toBeInTheDocument();
      expect(screen.getByText('3')).toBeInTheDocument(); // changes_count
    });
  });
});
