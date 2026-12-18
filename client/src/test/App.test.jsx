import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DataTable, StatusBadge } from '../components/ui/index.js';
import { LoginPage } from '../pages/auth/LoginPage.jsx';
import { ToastProvider } from '../context/ToastContext.jsx';
import { ThemeProvider } from '../context/ThemeContext.jsx';

const mockLogin = vi.fn();

vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({
    login: mockLogin,
    user: null,
    isAuthenticated: false,
    loading: false,
    hasPermission: () => false,
  }),
  AuthProvider: ({ children }) => children,
}));

function wrap(ui) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <ThemeProvider>
        <ToastProvider>
          <MemoryRouter>{ui}</MemoryRouter>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

describe('Enterprise UI Components & Auth Forms', () => {
  it('renders StatusBadge with formatted label', () => {
    render(<StatusBadge status="manager_approved" />);
    expect(screen.getByText('manager approved')).toBeInTheDocument();
  });

  it('renders DataTable rows, empty state, and error retry', () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <DataTable
        columns={[{ key: 'name', label: 'Name' }]}
        data={[{ _id: '1', name: 'Priya Sharma' }]}
      />
    );
    expect(screen.getByText('Priya Sharma')).toBeInTheDocument();

    rerender(<DataTable columns={[{ key: 'name', label: 'Name' }]} data={[]} emptyTitle="Nothing here" />);
    expect(screen.getByText('Nothing here')).toBeInTheDocument();

    rerender(<DataTable columns={[]} data={[]} error={{ message: 'Network error' }} onRetry={onRetry} />);
    fireEvent.click(screen.getByText('Try Again'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('validates LoginPage inputs and calls login on valid submission', async () => {
    mockLogin.mockResolvedValueOnce({ email: 'admin@acme.dev' });
    render(wrap(<LoginPage />));

    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    await waitFor(() => {
      expect(screen.getByText(/valid work email/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByPlaceholderText('name@company.com'), { target: { value: 'admin@acme.dev' } });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: 'Password@123' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith('admin@acme.dev', 'Password@123');
    });
  });
});
