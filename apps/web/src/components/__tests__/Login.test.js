import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';

// Mock the auth context
const mockLogin = jest.fn();
jest.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({
    login: mockLogin,
    user: null,
    isAuthenticated: false,
  }),
}));

// Mock react-router-dom fully (v7 main entry is broken for Jest resolution)
const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

// Mock i18n
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key) => {
      const translations = {
        'auth.loginTitle': 'Login',
        'auth.loginSubtitle': 'Sign in to your account',
        'auth.username': 'Username',
        'auth.password': 'Password',
        'auth.loginButton': 'Sign In',
        'common.loading': 'Loading...',
        'auth.loginFailed': 'Login failed',
      };
      return translations[key] || key;
    },
    i18n: { language: 'en', changeLanguage: jest.fn() },
  }),
}));

// Mock LanguageSwitcher to avoid import issues
jest.mock('../ui/LanguageSwitcher', () => () => <div data-testid="language-switcher" />);

import Login from '../Login';

function getInputByLabelText(text) {
  return screen.getByText(text).closest('div').querySelector('input');
}

describe('Login Component', () => {
  beforeEach(() => {
    mockLogin.mockReset();
    mockNavigate.mockReset();
  });

  test('renders login form', () => {
    render(<Login />);
    expect(screen.getByText('Login')).toBeInTheDocument();
    expect(getInputByLabelText('Username')).toBeInTheDocument();
    expect(getInputByLabelText('Password')).toBeInTheDocument();
  });

  test('shows error on failed login', async () => {
    mockLogin.mockResolvedValue({ success: false, error: 'Invalid credentials' });

    render(<Login />);

    fireEvent.change(getInputByLabelText('Username'), { target: { value: 'baduser' } });
    fireEvent.change(getInputByLabelText('Password'), { target: { value: 'badpass' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByText('Invalid credentials')).toBeInTheDocument();
    });
  });

  test('navigates to dashboard on successful login', async () => {
    mockLogin.mockResolvedValue({ success: true });

    render(<Login />);

    fireEvent.change(getInputByLabelText('Username'), { target: { value: 'admin' } });
    fireEvent.change(getInputByLabelText('Password'), { target: { value: 'admin123' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/dashboard');
    });
  });

  test('disables button while loading', async () => {
    mockLogin.mockImplementation(() => new Promise(() => {})); // never resolves

    render(<Login />);

    fireEvent.change(getInputByLabelText('Username'), { target: { value: 'admin' } });
    fireEvent.change(getInputByLabelText('Password'), { target: { value: 'admin123' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole('button')).toBeDisabled();
    });
  });
});
