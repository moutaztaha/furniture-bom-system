import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import Dashboard from '../Dashboard';
import { useAppContext } from '../../context/AppContext';
import { materialsAPI, bomsAPI, ordersAPI, reportsAPI, healthAPI } from '../../services/api';

// Mock the AppContext
jest.mock('../../context/AppContext');

// Mock the API services
jest.mock('../../services/api', () => ({
    materialsAPI: { getAll: jest.fn() },
    bomsAPI: { getAll: jest.fn() },
    ordersAPI: { getAll: jest.fn() },
    reportsAPI: { getPurchaseOrders: jest.fn() },
    healthAPI: { check: jest.fn() }
}));

// Mock Chart.js components to avoid canvas issues in tests
jest.mock('react-chartjs-2', () => ({
    Bar: () => null,
    Line: () => null,
    Pie: () => null
}));

jest.mock('chart.js', () => ({
    Chart: { register: jest.fn() }
}));

describe('Dashboard Component', () => {
    beforeEach(() => {
        // Reset mocks
        jest.clearAllMocks();

        // Setup default mock implementations
        useAppContext.mockReturnValue({
            state: {},
            actions: { setActiveTab: jest.fn() }
        });

        healthAPI.check.mockResolvedValue({ data: { database: 'Connected', uptime: '1h' } });
        materialsAPI.getAll.mockResolvedValue({ data: [] });
        bomsAPI.getAll.mockResolvedValue({ data: [] });
        ordersAPI.getAll.mockResolvedValue({ data: [] });
        reportsAPI.getPurchaseOrders.mockResolvedValue({ data: [] });
    });

    test('renders loading state initially', () => {
        // Make promises pending to check loading state
        materialsAPI.getAll.mockImplementation(() => new Promise(() => { }));

        render(<Dashboard />);
        expect(screen.getByText(/Loading dashboard/i)).toBeInTheDocument();
    });

    test('renders dashboard content after data loads', async () => {
        // Mock data
        materialsAPI.getAll.mockResolvedValue({ data: [{ id: 1, name: 'Wood', current_cost: 10 }] });
        bomsAPI.getAll.mockResolvedValue({ data: [{ id: 1, name: 'Cabinet' }] });
        ordersAPI.getAll.mockResolvedValue({ data: [{ id: 1, status: 'OPEN', created_at: new Date().toISOString() }] });

        render(<Dashboard />);

        // Wait for loading to finish
        await waitFor(() => {
            expect(screen.queryByText(/Loading dashboard/i)).not.toBeInTheDocument();
        });

        // Check for main sections
        expect(screen.getByText(/Dashboard/i)).toBeInTheDocument();
        expect(screen.getByText(/Total Materials/i)).toBeInTheDocument();
        expect(screen.getByText(/Active BOMs/i)).toBeInTheDocument();
        expect(screen.getByText(/Total Orders/i)).toBeInTheDocument();
    });

    test('displays error message on API failure', async () => {
        healthAPI.check.mockRejectedValue(new Error('Network Error'));

        render(<Dashboard />);

        await waitFor(() => {
            expect(screen.getByText(/Failed to load dashboard data/i)).toBeInTheDocument();
        });
    });
});
