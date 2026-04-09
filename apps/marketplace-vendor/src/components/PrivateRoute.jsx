import { Navigate } from 'react-router-dom';

export default function PrivateRoute({ children }) {
  const token = localStorage.getItem('vendor_token');
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return children;
}
