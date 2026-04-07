import React from 'react';
import { render } from '@testing-library/react';
import '@testing-library/jest-dom';

jest.mock('./contexts/AuthContext', () => ({
  AuthProvider: ({ children }) => <div>{children}</div>,
  useAuth: () => ({
    user: null,
    isAuthenticated: false,
    loading: false,
    login: jest.fn(),
    logout: jest.fn(),
    hasPermission: jest.fn(() => false),
    hasAnyPermission: jest.fn(() => false),
  }),
}));

jest.mock('react-router-dom', () => ({
  BrowserRouter: ({ children }) => <div>{children}</div>,
  Routes: ({ children }) => <div>{children}</div>,
  Route: () => null,
  Navigate: () => null,
  useLocation: () => ({ pathname: '/login' }),
  useNavigate: () => jest.fn(),
}));

jest.mock('react-hot-toast', () => ({
  Toaster: () => null,
}));

jest.mock('./components/ui/ConnectionStatus', () => () => null);
jest.mock('./components/ErrorBoundary', () => ({ children }) => <div>{children}</div>);
jest.mock('./socket', () => ({ on: jest.fn(), emit: jest.fn(), off: jest.fn() }));

test('App renders without crashing', () => {
  const App = require('./App').default;
  const { container } = render(<App />);
  expect(container).toBeTruthy();
});
