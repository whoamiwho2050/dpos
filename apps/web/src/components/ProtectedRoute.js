import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import Spinner from './ui/Spinner';

function ProtectedRoute({ children, requiredRole, requiredPermission }) {
  const { isAuthenticated, user, loading, hasPermission } = useAuth();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Spinner size="xl" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  // Check permission-based access (new system)
  if (requiredPermission && !hasPermission(requiredPermission)) {
    return (
      <div className="max-w-lg mx-auto mt-12 p-6 bg-red-50 border border-red-200 rounded-xl text-center">
        <h3 className="text-lg font-semibold text-red-800 mb-2">Access Denied</h3>
        <p className="text-sm text-red-600">You don't have permission to access this page.</p>
        <p className="text-xs text-red-400 mt-2">Required: {requiredPermission}</p>
      </div>
    );
  }

  // Legacy role-based check (backwards compatibility)
  if (requiredRole && user?.role !== requiredRole && user?.role !== 'admin') {
    return (
      <div className="max-w-lg mx-auto mt-12 p-6 bg-red-50 border border-red-200 rounded-xl text-center">
        <h3 className="text-lg font-semibold text-red-800 mb-2">Access Denied</h3>
        <p className="text-sm text-red-600">You don't have permission to access this page.</p>
      </div>
    );
  }

  return children;
}

export default ProtectedRoute;
