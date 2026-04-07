import { Routes, Route, Navigate } from 'react-router-dom';
import { getMarketplaceToken } from './api';
import AppShell from './components/AppShell';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Venues from './pages/Venues';
import VenueDetail from './pages/VenueDetail';
import Wallet from './pages/Wallet';
import Deals from './pages/Deals';
import Profile from './pages/Profile';
import MyDeals from './pages/MyDeals';
import Favourites from './pages/Favourites';

function PrivateRoute({ children }) {
  return getMarketplaceToken() ? children : <Navigate to="/login" replace />;
}

function AppRoutes() {
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/venues" element={<Venues />} />
        <Route path="/venues/:slug" element={<VenueDetail />} />
        <Route path="/deals" element={<Deals />} />
        <Route
          path="/wallet"
          element={
            <PrivateRoute>
              <Wallet />
            </PrivateRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <PrivateRoute>
              <Profile />
            </PrivateRoute>
          }
        />
        <Route
          path="/my-deals"
          element={
            <PrivateRoute>
              <MyDeals />
            </PrivateRoute>
          }
        />
        <Route
          path="/favourites"
          element={
            <PrivateRoute>
              <Favourites />
            </PrivateRoute>
          }
        />
      </Routes>
    </AppShell>
  );
}

export default function App() {
  return <AppRoutes />;
}
