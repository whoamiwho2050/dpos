import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import PrivateRoute from './components/PrivateRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import MenuManager from './pages/MenuManager';
import Offers from './pages/Offers';
import Orders from './pages/Orders';
import Redemptions from './pages/Redemptions';
import Analytics from './pages/Analytics';
import VenueProfile from './pages/VenueProfile';
import Reviews from './pages/Reviews';
import Team from './pages/Team';
import Billing from './pages/Billing';
import Settings from './pages/Settings';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route
        path="/"
        element={
          <PrivateRoute>
            <Layout />
          </PrivateRoute>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="menu" element={<MenuManager />} />
        <Route path="offers" element={<Offers />} />
        <Route path="orders" element={<Orders />} />
        <Route path="redemptions" element={<Redemptions />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="venue" element={<VenueProfile />} />
        <Route path="reviews" element={<Reviews />} />
        <Route path="team" element={<Team />} />
        <Route path="billing" element={<Billing />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
