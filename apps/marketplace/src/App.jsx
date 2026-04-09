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
import DealClaim from './pages/DealClaim';
import QRScreen from './pages/QRScreen';
import Takeaway from './pages/Takeaway';
import OrderTracking from './pages/OrderTracking';
import OrderHistory from './pages/OrderHistory';
import Notifications from './pages/Notifications';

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
        <Route path="/venues/:slug/takeaway" element={<PrivateRoute><Takeaway /></PrivateRoute>} />
        <Route path="/deals" element={<Deals />} />
        <Route
          path="/deals/:dealId/claim"
          element={
            <PrivateRoute>
              <DealClaim />
            </PrivateRoute>
          }
        />
        <Route
          path="/my-deals/:claimId/qr"
          element={
            <PrivateRoute>
              <QRScreen />
            </PrivateRoute>
          }
        />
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
        <Route
          path="/orders"
          element={
            <PrivateRoute>
              <OrderHistory />
            </PrivateRoute>
          }
        />
        <Route
          path="/orders/:orderId"
          element={
            <PrivateRoute>
              <OrderTracking />
            </PrivateRoute>
          }
        />
        <Route
          path="/notifications"
          element={
            <PrivateRoute>
              <Notifications />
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
