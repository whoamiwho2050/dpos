import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { ShieldOff, LogOut, Mail } from 'lucide-react';

function SuspendedPage() {
  const { tenantStatus, logout, user } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isCancelled = tenantStatus === 'cancelled';

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-red-50 via-gray-50 to-red-50 p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-8 text-center">
        <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <ShieldOff className="w-8 h-8 text-red-600" />
        </div>

        <h1 className="text-2xl font-bold text-gray-900 mb-2">
          {isCancelled ? 'Account Cancelled' : 'Account Suspended'}
        </h1>

        <p className="text-gray-600 mb-6">
          {isCancelled
            ? 'Your subscription has been cancelled. If you believe this is an error, please contact our support team to restore your access.'
            : 'Your account has been temporarily suspended. This may be due to a billing issue or a policy violation. Please contact our support team to resolve this.'}
        </p>

        <div className="bg-gray-50 rounded-lg p-4 mb-6 text-left">
          <h3 className="text-sm font-semibold text-gray-700 mb-2">What you can do:</h3>
          <ul className="text-sm text-gray-600 space-y-1.5">
            <li className="flex items-start gap-2">
              <Mail className="w-4 h-4 text-gray-400 mt-0.5 flex-shrink-0" />
              Contact support at <strong className="text-primary-600">support@tkawa.com</strong>
            </li>
            <li className="flex items-start gap-2">
              <Mail className="w-4 h-4 text-gray-400 mt-0.5 flex-shrink-0" />
              Include your account name: <strong>{user?.username || 'N/A'}</strong>
            </li>
          </ul>
        </div>

        <button
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gray-900 text-white rounded-lg hover:bg-gray-800 transition-colors font-medium"
        >
          <LogOut className="w-4 h-4" />
          Back to Login
        </button>
      </div>
    </div>
  );
}

export default SuspendedPage;
