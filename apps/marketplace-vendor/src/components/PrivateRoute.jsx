import { Navigate } from 'react-router-dom';

export default function PrivateRoute({ children }) {
  // Handle token passed via URL (admin impersonation or POS SSO)
  const params = new URLSearchParams(window.location.search);
  const urlToken = params.get('admin_token');
  if (urlToken) {
    localStorage.setItem('vendor_token', urlToken);
    localStorage.setItem('admin_impersonation', 'true');
    window.history.replaceState({}, '', window.location.pathname);
  }

  const token = localStorage.getItem('vendor_token');
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return children;
}
