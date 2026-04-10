import React, { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import PinLogin, { ROLE_HOME } from './components/PinLogin';
import TerminalSetup from './components/TerminalSetup';
import { Toaster } from 'react-hot-toast';
import MenuManagement from './components/MenuManagement';
import ModifiersManagement from './components/ModifiersManagement';
import StockControl from './components/StockControl';
import POSInterface from './components/POSInterface';
import InvoiceUpload from './components/InvoiceUpload';
import InvoiceGenerate from './components/InvoiceGenerate';
import Dashboard from './components/Dashboard';
import OrderManagement from './components/OrderManagement';
import KitchenDisplay from './components/KitchenDisplay';
import Login from './components/Login';
import UserManagement from './components/UserManagement';
import StaffProfile from './components/StaffProfile';
import RolesPermissions from './components/RolesPermissions';
import CustomerManagement from './components/CustomerManagement';
import LoyaltyProgram from './components/LoyaltyProgram';
import Reports from './components/Reports';
import BackupRestore from './components/BackupRestore';
import SupplierManagement from './components/SupplierManagement';
import PrinterSetup from './components/PrinterSetup';
import TableManagement from './components/TableManagement';
import Settings from './components/Settings';
import TerminalManagement from './components/TerminalManagement';
import ShiftManagement from './components/ShiftManagement';
import StaffPerformance from './components/StaffPerformance';
import AuditLogs from './components/AuditLogs';
import MarketplaceRedemption from './components/MarketplaceRedemption';
import MarketplaceManager from './components/marketplace/MarketplaceManager';
import MarketplaceOrders from './components/MarketplaceOrders';
import MarketplaceAnalytics from './components/MarketplaceAnalytics';
import DeliveryManagement from './components/DeliveryManagement';
import GiftCardManagement from './components/GiftCardManagement';
import Waitlist from './components/Waitlist';
import ProtectedRoute from './components/ProtectedRoute';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import ConnectionStatus from './components/ui/ConnectionStatus';
// Online Ordering (public)
import PublicLayout from './components/OnlineOrdering/PublicLayout';
import PublicMenu from './components/OnlineOrdering/PublicMenu';
import OrderTracker from './components/OnlineOrdering/OrderTracker';
import OrderHistory from './components/OnlineOrdering/OrderHistory';
import GroupOrder from './components/OnlineOrdering/GroupOrder';
import PayMyShare from './components/OnlineOrdering/PayMyShare';
// Customer Display
import CustomerDisplay from './components/CustomerDisplay';
// Employee Scheduling
import EmployeeScheduling from './components/EmployeeScheduling';
// Campaigns
import Campaigns from './components/Campaigns';
// API Management
import APIManagement from './components/APIManagement';
import { CustomerAuthProvider } from './contexts/CustomerAuthContext';
import { CartProvider } from './contexts/CartContext';
import { OrderTypeProvider } from './contexts/OrderTypeContext';
import Signup from './components/Onboarding/Signup';
import PlanSelection from './components/Onboarding/PlanSelection';
import SupportTickets from './components/SupportTickets';
import TenantAnnouncements from './components/TenantAnnouncements';
import SuspendedPage from './components/SuspendedPage';
import RecipeManagement from './components/RecipeManagement';
import KitchenItemsManager from './components/KitchenItemsManager';
import PrepListManagement from './components/PrepListManagement';
import ChecklistTemplates from './components/ChecklistTemplates';
import ChecklistDaily from './components/ChecklistDaily';
import KitchenPrepDisplay from './components/KitchenPrepDisplay';
import FoodCostVariance from './components/FoodCostVariance';
import PurchaseOrders from './components/PurchaseOrders';
// New Management module (redesigned)
import ManagementHub from './components/management/ManagementHub';
import PurchasingDashboard from './components/purchasing/PurchasingDashboard';
import InventoryManager from './components/management/inventory/InventoryManager';
import AdminDashboard from './components/SaaS/AdminDashboard';
import SuperAdminDashboard from './components/SuperAdmin/Dashboard';
import SuperAdminLogin from './components/SuperAdmin/Login';
import SuperAdminLayout from './components/SuperAdmin/Layout';
import SuperAdminTenantManagement from './components/SuperAdmin/TenantManagement';
import SuperAdminSupportTickets from './components/SuperAdmin/SupportTickets';
import SuperAdminAnalytics from './components/SuperAdmin/Analytics';
import SuperAdminBilling from './components/SuperAdmin/Billing';
import SuperAdminSystemHealth from './components/SuperAdmin/SystemHealth';
import SuperAdminFeatureManagement from './components/SuperAdmin/FeatureManagement';
import SuperAdminBulkOperations from './components/SuperAdmin/BulkOperations';
import MarketplaceVenues from './components/SuperAdmin/MarketplaceVenues';
import MarketplaceVenueDetail from './components/SuperAdmin/MarketplaceVenueDetail';
import UpgradeWizard from './components/SuperAdmin/UpgradeWizard';
import { SuperAdminAuthProvider } from './contexts/SuperAdminAuthContext';
import { isSuperAdminSubdomain } from './utils/subdomain';
import ErrorBoundary from './components/ErrorBoundary';
import './index.css';

// Routes where we hide the sidebar and topbar (full-screen modes)
const FULLSCREEN_ROUTES = ['/', '/pos'];
const PUBLIC_PREFIXES = ['/order', '/customer-display'];

function AppContent() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const {
    isAuthenticated, isPinSession, loading,
    isTerminalMode, terminalToken, tenantName, onTerminalSetup, resetTerminal,
    pinLogin, pinLocked, bypassPinLock, globalToken, globalUser, logout,
  } = useAuth();

  // Public pages (no auth)
  // Check for exact prefix matches (not just startsWith) to avoid matching /orders with /order
  const isPublic = PUBLIC_PREFIXES.some(p => {
    if (location.pathname === p) return true;
    if (location.pathname.startsWith(p + '/')) return true;
    return false;
  });
  if (isPublic) {
    return (
      <CustomerAuthProvider>
        <CartProvider>
          <OrderTypeProvider>
            <Routes>
              <Route path="/order" element={<PublicLayout />}>
                <Route index element={<PublicMenu />} />
                <Route path="track/:orderNumber" element={<OrderTracker />} />
                <Route path="group" element={<GroupOrder />} />
                <Route path="group/:code" element={<GroupOrder />} />
                <Route path="profile" element={<OrderHistory />} />
                <Route path="history" element={<OrderHistory />} />
              </Route>
              <Route path="/pay/:orderId/:splitId" element={<PayMyShare />} />
              <Route path="/customer-display" element={<CustomerDisplay />} />
            </Routes>
          </OrderTypeProvider>
        </CartProvider>
      </CustomerAuthProvider>
    );
  }

  // Check if we're on super admin subdomain
  const isSuperAdminDomain = isSuperAdminSubdomain();
  
  // Hide chrome for POS, login, signup, onboarding, suspended, and super admin
  const isFullscreen = FULLSCREEN_ROUTES.includes(location.pathname) || 
                       location.pathname === '/login' || 
                       location.pathname === '/signup' || 
                       location.pathname === '/suspended' ||
                       location.pathname.startsWith('/onboarding') || 
                       location.pathname.startsWith('/super-admin') ||
                       isSuperAdminDomain;

  // Super Admin Routes (completely isolated)
  if (isSuperAdminDomain || location.pathname.startsWith('/super-admin')) {
    // Lazy-load heavy components only when their routes are hit
    const OnboardingWizard = React.lazy(() => import('./components/SuperAdmin/OnboardingWizard'));
    const TenantDetail = React.lazy(() => import('./components/SuperAdmin/TenantDetail'));
    const AdminManagement = React.lazy(() => import('./components/SuperAdmin/AdminManagement'));
    const AuditLog = React.lazy(() => import('./components/SuperAdmin/AuditLog'));
    const SettingsPage = React.lazy(() => import('./components/SuperAdmin/SettingsPage'));
    const Announcements = React.lazy(() => import('./components/SuperAdmin/Announcements'));
    const LazyFallback = (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full" />
      </div>
    );

    return (
      <SuperAdminAuthProvider>
        <React.Suspense fallback={LazyFallback}>
          <Routes>
            <Route path="/super-admin/login" element={<SuperAdminLogin />} />
            <Route path="/super-admin" element={<SuperAdminLayout><SuperAdminDashboard /></SuperAdminLayout>} />
            <Route path="/super-admin/tenants" element={<SuperAdminLayout><SuperAdminTenantManagement /></SuperAdminLayout>} />
            <Route path="/super-admin/tenants/new" element={<SuperAdminLayout><OnboardingWizard /></SuperAdminLayout>} />
            <Route path="/super-admin/tenants/:id/*" element={<SuperAdminLayout><TenantDetail /></SuperAdminLayout>} />
            <Route path="/super-admin/support" element={<SuperAdminLayout><SuperAdminSupportTickets /></SuperAdminLayout>} />
            <Route path="/super-admin/billing" element={<SuperAdminLayout><SuperAdminBilling /></SuperAdminLayout>} />
            <Route path="/super-admin/analytics" element={<SuperAdminLayout><SuperAdminAnalytics /></SuperAdminLayout>} />
            <Route path="/super-admin/system" element={<SuperAdminLayout><SuperAdminSystemHealth /></SuperAdminLayout>} />
            <Route path="/super-admin/features" element={<SuperAdminLayout><SuperAdminFeatureManagement /></SuperAdminLayout>} />
            <Route path="/super-admin/bulk" element={<SuperAdminLayout><SuperAdminBulkOperations /></SuperAdminLayout>} />
            <Route path="/super-admin/announcements" element={<SuperAdminLayout><Announcements /></SuperAdminLayout>} />
            <Route path="/super-admin/admins" element={<SuperAdminLayout><AdminManagement /></SuperAdminLayout>} />
            <Route path="/super-admin/audit" element={<SuperAdminLayout><AuditLog /></SuperAdminLayout>} />
            <Route path="/super-admin/settings" element={<SuperAdminLayout><SettingsPage /></SuperAdminLayout>} />
            <Route path="/super-admin/marketplace" element={<SuperAdminLayout><MarketplaceVenues /></SuperAdminLayout>} />
            <Route path="/super-admin/marketplace/venues/:id" element={<SuperAdminLayout><MarketplaceVenueDetail /></SuperAdminLayout>} />
            <Route path="/super-admin/marketplace/upgrade/:venueId" element={<SuperAdminLayout><div className="p-8 text-gray-500">Upgrade wizard — coming soon</div></SuperAdminLayout>} />
            <Route path="*" element={<Navigate to="/super-admin/login" replace />} />
          </Routes>
        </React.Suspense>
        <Toaster position="top-right" />
      </SuperAdminAuthProvider>
    );
  }

  // ── Terminal mode gate ────────────────────────────────────────────────────
  const skipPinPaths = ['/login', '/signup', '/suspended', '/onboarding'];
  const isProtectedPath = !isSuperAdminDomain && !isPublic &&
    !skipPinPaths.some(p => location.pathname.startsWith(p));

  if (!loading && isProtectedPath) {
    // Step 1: Terminal not set up → show one-time setup screen
    if (!isTerminalMode && !globalToken) {
      return (
        <>
          <TerminalSetup onComplete={onTerminalSetup} />
          <Toaster position="top-right" />
        </>
      );
    }

    // Step 2: Terminal set up but no staff PIN session → show PIN pad
    if (isTerminalMode && !isPinSession) {
      return (
        <>
          <PinLogin
            terminalToken={terminalToken}
            tenantName={tenantName}
            onSuccess={(t, u) => {
              pinLogin(t, u);
              navigate(ROLE_HOME[u.role] || '/dashboard', { replace: true });
            }}
            onResetTerminal={resetTerminal}
          />
          <Toaster position="top-right" />
        </>
      );
    }

    // Legacy mode: global session but no PIN session → show PIN screen
    if (!isTerminalMode && globalToken && pinLocked && !isPinSession) {
      return (
        <>
          <PinLogin
            terminalToken={null}
            tenantName={globalUser?.tenant_name || globalUser?.username}
            onSuccess={(t, u) => {
              pinLogin(t, u);
              navigate(ROLE_HOME[u.role] || '/dashboard', { replace: true });
            }}
            onResetTerminal={logout}
            onAdminBypass={() => {
              // Clear the PIN lock — admin already authenticated via username/password.
              bypassPinLock();
              navigate(ROLE_HOME[globalUser?.role] || '/dashboard', { replace: true });
            }}
          />
          <Toaster position="top-right" />
        </>
      );
    }
  }
  // ─────────────────────────────────────────────────────────────────────────

  if (isFullscreen) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="/suspended" element={<SuspendedPage />} />
          <Route path="/onboarding/plan" element={<PlanSelection />} />
          <Route path="/" element={<ProtectedRoute requiredPermission="pos.access"><POSInterface /></ProtectedRoute>} />
        </Routes>
        <Toaster position="top-right" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Sidebar onCollapseChange={setSidebarCollapsed} />
      <div 
        className={`flex flex-col min-h-screen transition-all duration-300 ${
          sidebarCollapsed ? 'lg:ml-16' : 'lg:ml-56'
        }`}
      >
        <TopBar />
        <main className="flex-1 p-6">
          <Routes>
            {/* Operations */}
            <Route path="/dashboard" element={<ProtectedRoute requiredPermission="dashboard.access"><Dashboard /></ProtectedRoute>} />
            <Route path="/tables" element={<ProtectedRoute requiredPermission="tables.access"><TableManagement /></ProtectedRoute>} />
            <Route path="/orders" element={<ProtectedRoute requiredPermission="orders.access"><OrderManagement /></ProtectedRoute>} />
            <Route path="/kitchen" element={<ProtectedRoute requiredPermission="kitchen.access"><KitchenDisplay /></ProtectedRoute>} />
            <Route path="/marketplace-redemption" element={<ProtectedRoute requiredPermission="pos.access"><MarketplaceRedemption /></ProtectedRoute>} />
            <Route path="/marketplace-settings" element={<ProtectedRoute requiredPermission="settings.access"><MarketplaceManager /></ProtectedRoute>} />
            <Route path="/marketplace-orders" element={<ProtectedRoute requiredPermission="pos.access"><MarketplaceOrders /></ProtectedRoute>} />
            <Route path="/marketplace-analytics" element={<ProtectedRoute requiredPermission="reports.access"><MarketplaceAnalytics /></ProtectedRoute>} />
            {/* Management — old routes now redirect (see /management/* block below) */}
            <Route path="/invoices" element={<ProtectedRoute requiredPermission="invoices.access"><InvoiceUpload /></ProtectedRoute>} />
            <Route path="/invoices/generate" element={<ProtectedRoute requiredPermission="invoices.access"><InvoiceGenerate /></ProtectedRoute>} />
            <Route path="/customers" element={<ProtectedRoute requiredPermission="customers.access"><CustomerManagement /></ProtectedRoute>} />
            <Route path="/loyalty" element={<ProtectedRoute requiredPermission="loyalty.access"><LoyaltyProgram /></ProtectedRoute>} />
            {/* Reports */}
            <Route path="/reports" element={<ProtectedRoute requiredPermission="reports.access"><Reports /></ProtectedRoute>} />
            <Route path="/staff-performance" element={<ProtectedRoute requiredPermission="reports.access"><StaffPerformance /></ProtectedRoute>} />
            <Route path="/audit-logs" element={<ProtectedRoute requiredPermission="reports.access"><AuditLogs /></ProtectedRoute>} />
            <Route path="/deliveries" element={<ProtectedRoute requiredPermission="orders.access"><DeliveryManagement /></ProtectedRoute>} />
            <Route path="/gift-cards" element={<ProtectedRoute requiredPermission="pos.apply_discount"><GiftCardManagement /></ProtectedRoute>} />
            <Route path="/waitlist" element={<ProtectedRoute requiredPermission="tables.access"><Waitlist /></ProtectedRoute>} />
            {/* Scheduling & CRM */}
            <Route path="/scheduling" element={<ProtectedRoute requiredPermission="users.manage"><EmployeeScheduling /></ProtectedRoute>} />
            <Route path="/campaigns" element={<ProtectedRoute requiredPermission="customers.access"><Campaigns /></ProtectedRoute>} />
            <Route path="/api-management" element={<ProtectedRoute requiredPermission="settings.access"><APIManagement /></ProtectedRoute>} />
            {/* Support */}
            <Route path="/support-tickets" element={<SupportTickets />} />
            <Route path="/announcements" element={<TenantAnnouncements />} />
            {/* People / Staff */}
            <Route path="/staff" element={<ProtectedRoute requiredPermission="users.manage"><UserManagement /></ProtectedRoute>} />
            <Route path="/staff/:id" element={<ProtectedRoute requiredPermission="users.manage"><StaffProfile /></ProtectedRoute>} />
            <Route path="/roles" element={<ProtectedRoute requiredPermission="settings.access"><RolesPermissions /></ProtectedRoute>} />
            <Route path="/users" element={<Navigate to="/staff" replace />} />
            {/* ─── NEW: Unified Management Module ─── */}
            <Route path="/management" element={<ProtectedRoute requiredPermission="stock.view"><ManagementHub /></ProtectedRoute>} />
            <Route path="/management/inventory" element={<ProtectedRoute requiredPermission="stock.view"><InventoryManager /></ProtectedRoute>} />
            <Route path="/management/menu" element={<ProtectedRoute requiredPermission="menu.view"><MenuManagement /></ProtectedRoute>} />
            <Route path="/management/purchasing" element={<ProtectedRoute requiredPermission="inventory.manage"><PurchasingDashboard /></ProtectedRoute>} />
            <Route path="/management/prep" element={<ProtectedRoute requiredPermission="inventory.manage"><PrepListManagement /></ProtectedRoute>} />
            <Route path="/management/checklists" element={<ProtectedRoute><ChecklistDaily /></ProtectedRoute>} />

            {/* ─── Old routes redirect to new ─── */}
            <Route path="/stock" element={<Navigate to="/management/inventory?type=purchased" replace />} />
            <Route path="/kitchen-items" element={<Navigate to="/management/inventory" replace />} />
            <Route path="/recipes" element={<Navigate to="/management/inventory?type=produced" replace />} />
            <Route path="/suppliers" element={<Navigate to="/management/purchasing?tab=suppliers" replace />} />
            <Route path="/purchase-orders" element={<Navigate to="/management/purchasing" replace />} />
            <Route path="/prep-lists" element={<Navigate to="/management/prep" replace />} />
            <Route path="/waste-log" element={<Navigate to="/management/prep?tab=waste" replace />} />
            <Route path="/checklist-templates" element={<Navigate to="/management/checklists" replace />} />
            <Route path="/menu" element={<Navigate to="/management/menu" replace />} />

            {/* ─── Kitchen ops (still active) ─── */}
            <Route path="/kitchen/prep" element={<ProtectedRoute><KitchenPrepDisplay /></ProtectedRoute>} />
            <Route path="/reports/food-cost-variance" element={<ProtectedRoute requiredPermission="reports.access"><FoodCostVariance /></ProtectedRoute>} />
            <Route path="/checklists" element={<ProtectedRoute><ChecklistDaily /></ProtectedRoute>} />
            {/* Admin */}
            <Route path="/settings" element={<ProtectedRoute requiredPermission="settings.access"><Settings /></ProtectedRoute>} />
            <Route path="/shifts" element={<ProtectedRoute requiredPermission="shifts.manage"><ShiftManagement /></ProtectedRoute>} />
            <Route path="/printer-setup" element={<ProtectedRoute requiredPermission="printers.manage"><PrinterSetup /></ProtectedRoute>} />
            <Route path="/backup" element={<ProtectedRoute requiredPermission="backup.manage"><BackupRestore /></ProtectedRoute>} />
            <Route path="/terminals" element={<ProtectedRoute requiredPermission="settings.access"><TerminalManagement /></ProtectedRoute>} />
            {/* SaaS Admin Dashboard - Only accessible to super admins */}
            <Route path="/admin" element={<ProtectedRoute requireRole="admin"><AdminDashboard /></ProtectedRoute>} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </main>
      </div>
      <Toaster position="top-right" />
    </div>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <Router>
          <AppContent />
          <ConnectionStatus />
        </Router>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
