import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { superAdminApi as api } from '../../api';
import toast from 'react-hot-toast';
import OffboardingModal from './OffboardingModal';
import { Loading as SharedLoading, StatusBadge as SharedStatusBadge, formatDate } from './ui';
import {
  ArrowLeft, Building2, Users, BarChart3, Zap, Ticket,
  StickyNote, Settings, Activity, CreditCard, ExternalLink,
  Edit3, Save, X, RefreshCw, Ban, Trash2, Download, LogIn,
  Pin, PinOff, Plus, Loader2, CheckCircle, XCircle, Clock, FileUp, Database, Store
} from 'lucide-react';
import MarketplaceTab from './MarketplaceTab';
import MenuImportModal from '../Menu/MenuImportModal';

const TABS = [
  { id: 'overview', label: 'Overview', icon: Building2 },
  { id: 'usage', label: 'Usage', icon: BarChart3 },
  { id: 'features', label: 'Features', icon: Zap },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'activity', label: 'Activity', icon: Activity },
  { id: 'tickets', label: 'Tickets', icon: Ticket },
  { id: 'notes', label: 'Notes', icon: StickyNote },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'marketplace', label: 'Marketplace', icon: Store },
];

function TenantDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [tenant, setTenant] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [showOffboarding, setShowOffboarding] = useState(false);
  const [offboardingAction, setOffboardingAction] = useState(null);
  const [showMenuImport, setShowMenuImport] = useState(false);

  const loadTenant = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get(`/api/saas/tenants/${id}`);
      setTenant(res.data);
    } catch (err) {
      toast.error('Failed to load tenant');
      navigate('/super-admin/tenants');
    } finally {
      setLoading(false);
    }
  }, [id, navigate]);

  useEffect(() => { loadTenant(); }, [loadTenant]);

  const handleImpersonate = async () => {
    try {
      const res = await api.post(`/api/saas/tenants/${id}/impersonate`);
      const url = `${window.location.origin}/login?impersonate=${res.data.token}`;
      window.open(url, '_blank');
      toast.success('Impersonation session opened');
    } catch {
      toast.error('Failed to start impersonation');
    }
  };

  const [seedLoading, setSeedLoading] = useState(false);
  const handleImportSeedData = async () => {
    if (!window.confirm(
      'This will import comprehensive demo data (menu items, stock, recipes, tables, customers, orders, etc.) for this venue.\n\nThis action cannot be undone. Continue?'
    )) return;
    setSeedLoading(true);
    try {
      const res = await api.post(`/api/saas/tenants/${id}/import-seed-data`, {
        includeOrders: true,
        includeCustomers: true,
      });
      const s = res.data.summary;
      toast.success(
        `Seed data imported! ${s.menuItems || 0} menu items, ${s.stockItems || 0} stock items, ${s.producedItems || 0} prep items, ${s.orders || 0} orders, and more.`,
        { duration: 6000 }
      );
      loadTenant();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Seed data import failed');
    }
    setSeedLoading(false);
  };

  if (loading || !tenant) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <MenuImportModal
        isOpen={showMenuImport}
        onClose={() => setShowMenuImport(false)}
        mode="superAdmin"
        tenantId={id}
        onSuccess={loadTenant}
      />
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/super-admin/tenants')} className="p-2 hover:bg-gray-100 rounded-lg">
            <ArrowLeft size={18} />
          </button>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-gray-900">{tenant.name}</h1>
              <StatusBadge status={tenant.subscription_status} />
              <span className="px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-600 capitalize">{tenant.plan}</span>
            </div>
            <p className="text-sm text-gray-500 mt-0.5">{tenant.slug} &middot; Created {formatDate(tenant.created_at)}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleImportSeedData}
            disabled={seedLoading}
            className="px-3 py-1.5 text-sm border border-emerald-300 rounded-lg text-emerald-700 hover:bg-emerald-50 flex items-center gap-1.5 disabled:opacity-50"
          >
            {seedLoading ? <Loader2 size={14} className="animate-spin" /> : <Database size={14} />}
            {seedLoading ? 'Importing...' : 'Import Demo Data'}
          </button>
          <button
            type="button"
            onClick={() => setShowMenuImport(true)}
            className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 flex items-center gap-1.5"
          >
            <FileUp size={14} /> Import menu
          </button>
          <button onClick={handleImpersonate} className="px-3 py-1.5 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 flex items-center gap-1.5">
            <LogIn size={14} /> Login As
          </button>
          {tenant.subscription_status === 'active' || tenant.subscription_status === 'trial' ? (
            <button onClick={() => { setOffboardingAction('suspend'); setShowOffboarding(true); }} className="px-3 py-1.5 text-sm bg-amber-600 text-white rounded-lg hover:bg-amber-700 flex items-center gap-1.5">
              <Ban size={14} /> Suspend
            </button>
          ) : (
            <button onClick={() => { setOffboardingAction('reactivate'); setShowOffboarding(true); }} className="px-3 py-1.5 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 flex items-center gap-1.5">
              <RefreshCw size={14} /> Reactivate
            </button>
          )}
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="border-b border-gray-200">
        <nav className="flex gap-1 -mb-px">
          {TABS.map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === tab.id
                    ? 'border-indigo-500 text-indigo-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                <Icon size={15} />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && <OverviewTab tenant={tenant} onUpdate={loadTenant} />}
      {activeTab === 'usage' && <UsageTab tenantId={id} />}
      {activeTab === 'features' && <FeaturesTab tenantId={id} plan={tenant.plan} onPlanChanged={loadTenant} />}
      {activeTab === 'users' && <UsersTab tenantId={id} />}
      {activeTab === 'activity' && <ActivityTab tenantId={id} />}
      {activeTab === 'tickets' && <TicketsTab tenantId={id} tenantName={tenant.name} />}
      {activeTab === 'notes' && <NotesTab tenantId={id} />}
      {activeTab === 'settings' && <SettingsTab tenant={tenant} onUpdate={loadTenant} />}
      {activeTab === 'marketplace' && <MarketplaceTab tenant={tenant} />}

      {showOffboarding && (
        <OffboardingModal
          tenant={tenant}
          action={offboardingAction}
          onClose={() => setShowOffboarding(false)}
          onUpdate={loadTenant}
        />
      )}
    </div>
  );
}

// ============ SUB-TAB COMPONENTS ============

function OverviewTab({ tenant, onUpdate }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: tenant.name });
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    try {
      setSaving(true);
      await api.put(`/api/saas/tenants/${tenant.id}`, form);
      toast.success('Tenant updated');
      setEditing(false);
      onUpdate();
    } catch { toast.error('Failed to update'); }
    finally { setSaving(false); }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 space-y-6">
        <Card title="Business Information" action={
          editing
            ? <div className="flex gap-1"><button onClick={handleSave} disabled={saving} className="text-xs bg-indigo-600 text-white px-2 py-1 rounded flex items-center gap-1">{saving ? <Loader2 size={10} className="animate-spin" /> : <Save size={10} />} Save</button><button onClick={() => setEditing(false)} className="text-xs text-gray-500 px-2 py-1 rounded hover:bg-gray-100"><X size={10} /></button></div>
            : <button onClick={() => setEditing(true)} className="text-xs text-indigo-600 flex items-center gap-1"><Edit3 size={10} /> Edit</button>
        }>
          <InfoGrid>
            <InfoItem label="Name" value={editing ? <input value={form.name} onChange={e => setForm({...form, name: e.target.value})} className="text-sm border px-2 py-1 rounded w-full" /> : tenant.name} />
            <InfoItem label="Slug" value={tenant.slug} />
            <InfoItem label="Type" value={tenant.business_type || 'restaurant'} />
            <InfoItem label="Email" value={tenant.contact_email || '-'} />
            <InfoItem label="Phone" value={tenant.phone || '-'} />
            <InfoItem label="Address" value={tenant.address || '-'} />
          </InfoGrid>
        </Card>

        <Card title="Subscription">
          <InfoGrid>
            <InfoItem label="Plan" value={<span className="capitalize font-medium">{tenant.plan}</span>} />
            <InfoItem label="Status" value={<StatusBadge status={tenant.subscription_status} />} />
            <InfoItem label="Trial Ends" value={formatDate(tenant.trial_ends_at)} />
            <InfoItem label="Subscription Ends" value={formatDate(tenant.subscription_ends_at)} />
          </InfoGrid>
        </Card>
      </div>

      <div className="space-y-6">
        <Card title="Key Metrics">
          <QuickUsage tenantId={tenant.id} />
        </Card>

        <Card title="Onboarding">
          <div className="text-sm">
            <p className="text-gray-500 mb-2">Status: <span className="font-medium text-gray-900 capitalize">{tenant.onboarding_status || 'pending_setup'}</span></p>
          </div>
        </Card>
      </div>
    </div>
  );
}

function formatLimitVal(v) {
  if (v === -1 || v === 0) return 'Unlimited';
  return v;
}

function QuickUsage({ tenantId }) {
  const [usage, setUsage] = useState(null);
  useEffect(() => {
    api.get(`/api/saas/tenants/${tenantId}/usage`).then(r => setUsage(r.data)).catch(() => {});
  }, [tenantId]);

  if (!usage) return <p className="text-sm text-gray-400">Loading...</p>;
  return (
    <div className="space-y-2">
      <p className="text-[10px] text-gray-400 uppercase">Plan: <span className="capitalize text-gray-600">{usage.plan}</span></p>
      <MiniStat label="Orders (this month)" value={`${usage.orders_count}${usage.plan_limits?.max_orders_per_month > 0 ? ` / ${usage.plan_limits.max_orders_per_month}` : ''}`} />
      <MiniStat label="Users" value={`${usage.users_count}${usage.plan_limits?.max_users > 0 ? ` / ${usage.plan_limits.max_users}` : ''}`} />
      <MiniStat label="Menu Items" value={`${usage.menu_items_count}${usage.plan_limits?.max_menu_items > 0 ? ` / ${usage.plan_limits.max_menu_items}` : ''}`} />
      {usage.limit_warnings?.length > 0 && (
        <div className="mt-2 space-y-1 pt-2 border-t border-amber-100">
          {usage.limit_warnings.map((w) => (
            <p key={w.code} className="text-[11px] text-amber-900 bg-amber-50 border border-amber-100 rounded px-2 py-1">{w.message}</p>
          ))}
        </div>
      )}
    </div>
  );
}

function MiniStat({ label, value }) {
  return (
    <div className="flex justify-between text-sm">
      <span className="text-gray-500">{label}</span>
      <span className="font-medium text-gray-900">{value}</span>
    </div>
  );
}

function UsageTab({ tenantId }) {
  const [usage, setUsage] = useState(null);
  useEffect(() => {
    api.get(`/api/saas/tenants/${tenantId}/usage`).then(r => setUsage(r.data)).catch(() => {});
  }, [tenantId]);

  if (!usage) return <Loading />;
  const lim = usage.plan_limits || {};
  return (
    <div className="space-y-6">
      <Card title="Usage Metrics">
        <p className="text-xs text-gray-500 mb-4">Current plan: <span className="font-medium capitalize text-gray-800">{usage.plan}</span></p>
        <div className="grid grid-cols-3 gap-4">
          <StatCard label="Orders (this month)" value={usage.orders_count} color="bg-blue-50 text-blue-700" />
          <StatCard label="Total Users" value={usage.users_count} color="bg-emerald-50 text-emerald-700" />
          <StatCard label="Menu Items" value={usage.menu_items_count} color="bg-violet-50 text-violet-700" />
        </div>
      </Card>

      {usage.limit_warnings?.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <h4 className="text-sm font-semibold text-amber-900 mb-2">Limit warnings</h4>
          <ul className="space-y-2">
            {usage.limit_warnings.map((w) => (
              <li key={w.code} className="text-sm text-amber-900">{w.message}</li>
            ))}
          </ul>
        </div>
      )}

      <Card title="Plan limits">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          {Object.entries(lim).map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-gray-100 pb-2">
              <span className="text-gray-500 capitalize">{k.replace(/_/g, ' ')}</span>
              <span className="font-medium text-gray-900">{formatLimitVal(v)}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function FeaturesTab({ tenantId, plan, onPlanChanged }) {
  const [data, setData] = useState(null);
  const [newPlan, setNewPlan] = useState(plan);
  const [planReason, setPlanReason] = useState('');
  const [planSaving, setPlanSaving] = useState(false);

  const loadFeatures = useCallback(() => {
    api.get(`/api/saas/features/tenants/${tenantId}`).then(r => setData(r.data)).catch(() => {});
  }, [tenantId]);

  useEffect(() => {
    loadFeatures();
  }, [loadFeatures]);

  useEffect(() => {
    setNewPlan(plan);
  }, [plan]);

  const handlePlanSubmit = async (e) => {
    e.preventDefault();
    if (!newPlan || newPlan === plan) return;
    setPlanSaving(true);
    try {
      await api.put(`/api/saas/features/tenants/${tenantId}/plan`, {
        plan: newPlan,
        reason: planReason.trim() || undefined,
      });
      toast.success('Plan updated (audit logged)');
      setPlanReason('');
      onPlanChanged?.();
      loadFeatures();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to change plan');
    } finally {
      setPlanSaving(false);
    }
  };

  if (!data) return <Loading />;

  return (
    <div className="space-y-6">
      <Card title="Change subscription plan">
        <form onSubmit={handlePlanSubmit} className="space-y-4 max-w-lg">
          <p className="text-sm text-gray-500">
            Updates the tenant&apos;s plan for feature entitlements. Logged for compliance (audit trail).
          </p>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">New plan</label>
            <select
              value={newPlan}
              onChange={(e) => setNewPlan(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
            >
              <option value="basic">Basic</option>
              <option value="pro">Pro</option>
              <option value="enterprise">Enterprise</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Reason (optional)</label>
            <textarea
              value={planReason}
              onChange={(e) => setPlanReason(e.target.value)}
              rows={2}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
              placeholder="e.g. Customer upgraded after sales call"
            />
          </div>
          <button
            type="submit"
            disabled={planSaving || newPlan === plan}
            className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
          >
            {planSaving ? <Loader2 size={14} className="animate-spin" /> : null}
            Apply plan change
          </button>
        </form>
      </Card>

      <Card title={`Plan Features (${data.tenant?.plan || plan})`}>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
          {(data.plan_features || []).map(f => (
            <div key={f} className="flex items-center gap-2 p-2 bg-gray-50 rounded text-sm">
              <CheckCircle size={14} className="text-emerald-500" /> {f}
            </div>
          ))}
        </div>
      </Card>
      {data.overrides && data.overrides.length > 0 && (
        <Card title="Feature Overrides">
          {data.overrides.map(o => (
            <div key={o.id} className="flex items-center justify-between p-3 border-b last:border-0">
              <div className="flex items-center gap-2">
                {o.enabled ? <CheckCircle size={14} className="text-emerald-500" /> : <XCircle size={14} className="text-red-500" />}
                <span className="text-sm font-medium">{o.feature_key}</span>
              </div>
              <span className="text-xs text-gray-400">{o.reason}</span>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

function UsersTab({ tenantId }) {
  const [users, setUsers] = useState([]);
  useEffect(() => {
    api.get(`/api/saas/tenants/${tenantId}/users`).then(r => setUsers(r.data)).catch(() => {});
  }, [tenantId]);

  return (
    <Card title="Tenant Users">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-gray-500 uppercase">
            <th className="py-2 pr-4">User</th>
            <th className="py-2 pr-4">Role</th>
            <th className="py-2 pr-4">Owner</th>
            <th className="py-2">Joined</th>
          </tr>
        </thead>
        <tbody>
          {users.map(u => (
            <tr key={u.id} className="border-b last:border-0">
              <td className="py-2.5 pr-4">
                <p className="font-medium text-gray-900">{u.username}</p>
                <p className="text-xs text-gray-400">{u.email}</p>
              </td>
              <td className="py-2.5 pr-4 capitalize">{u.role}</td>
              <td className="py-2.5 pr-4">{u.is_owner ? <CheckCircle size={14} className="text-emerald-500" /> : '-'}</td>
              <td className="py-2.5 text-gray-500">{formatDate(u.created_at)}</td>
            </tr>
          ))}
          {users.length === 0 && (
            <tr><td colSpan={4} className="py-8 text-center text-gray-400">No users found</td></tr>
          )}
        </tbody>
      </table>
    </Card>
  );
}

function ActivityTab({ tenantId }) {
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api.get(`/api/saas/tenants/${tenantId}/activity`).then(r => { setActivities(r.data); setLoading(false); }).catch(() => setLoading(false));
  }, [tenantId]);

  if (loading) return <Loading />;

  const iconMap = { order: CreditCard, ticket: Ticket, admin_action: Settings };

  return (
    <Card title="Activity Timeline">
      <div className="space-y-0">
        {activities.map((a, i) => {
          const Icon = iconMap[a.type] || Activity;
          return (
            <div key={i} className="flex items-start gap-3 py-3 border-b last:border-0">
              <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
                <Icon size={14} className="text-gray-500" />
              </div>
              <div className="flex-1">
                <p className="text-sm text-gray-700">{a.description}</p>
                <p className="text-xs text-gray-400 mt-0.5">{formatDate(a.timestamp, 'datetime')}</p>
              </div>
            </div>
          );
        })}
        {activities.length === 0 && <p className="text-sm text-gray-400 text-center py-6">No activity yet</p>}
      </div>
    </Card>
  );
}

function TicketsTab({ tenantId, tenantName }) {
  const [tickets, setTickets] = useState([]);
  useEffect(() => {
    api.get('/api/saas/support/tickets', { params: { tenant_id: tenantId } }).then(r => setTickets(r.data)).catch(() => {});
  }, [tenantId]);

  return (
    <Card title={`Support Tickets for ${tenantName}`}>
      {tickets.length === 0 ? (
        <p className="text-sm text-gray-400 text-center py-6">No tickets</p>
      ) : (
        <div className="space-y-2">
          {tickets.map(t => (
            <div key={t.id} className="p-3 rounded-lg border border-gray-100 hover:bg-gray-50">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-sm font-medium text-gray-900">{t.title}</span>
                <PriorityBadge priority={t.priority} />
                <StatusBadge status={t.status} />
              </div>
              <p className="text-xs text-gray-500 line-clamp-1">{t.description}</p>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function NotesTab({ tenantId }) {
  const [notes, setNotes] = useState([]);
  const [newNote, setNewNote] = useState('');
  const [adding, setAdding] = useState(false);

  const loadNotes = useCallback(async () => {
    try {
      const res = await api.get(`/api/saas/tenants/${tenantId}/notes`);
      setNotes(res.data);
    } catch {}
  }, [tenantId]);

  useEffect(() => { loadNotes(); }, [loadNotes]);

  const handleAdd = async () => {
    if (!newNote.trim()) return;
    setAdding(true);
    try {
      await api.post(`/api/saas/tenants/${tenantId}/notes`, { content: newNote });
      setNewNote('');
      loadNotes();
    } catch { toast.error('Failed to add note'); }
    finally { setAdding(false); }
  };

  const handlePin = async (noteId, isPinned) => {
    try {
      await api.put(`/api/saas/tenants/${tenantId}/notes/${noteId}`, { is_pinned: !isPinned });
      loadNotes();
    } catch {}
  };

  const handleDelete = async (noteId) => {
    if (!window.confirm('Delete this note?')) return;
    try {
      await api.delete(`/api/saas/tenants/${tenantId}/notes/${noteId}`);
      loadNotes();
    } catch {}
  };

  return (
    <div className="space-y-4">
      {/* Add Note */}
      <Card>
        <div className="flex gap-2">
          <textarea
            value={newNote}
            onChange={e => setNewNote(e.target.value)}
            rows={2}
            className="flex-1 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            placeholder="Add an internal note..."
          />
          <button onClick={handleAdd} disabled={adding || !newNote.trim()} className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 disabled:opacity-50 self-end">
            {adding ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
          </button>
        </div>
      </Card>

      {/* Notes List */}
      {notes.map(note => (
        <div key={note.id} className={`bg-white rounded-xl border p-4 ${note.is_pinned ? 'border-indigo-200 bg-indigo-50/50' : 'border-gray-200'}`}>
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <p className="text-sm text-gray-700 whitespace-pre-wrap">{note.content}</p>
              <p className="text-xs text-gray-400 mt-2">
                {note.admin_username || 'Admin'} &middot; {formatDate(note.created_at, 'datetime')}
              </p>
            </div>
            <div className="flex items-center gap-1 ml-2">
              <button onClick={() => handlePin(note.id, note.is_pinned)} className="p-1 hover:bg-gray-100 rounded" title={note.is_pinned ? 'Unpin' : 'Pin'}>
                {note.is_pinned ? <PinOff size={14} className="text-indigo-500" /> : <Pin size={14} className="text-gray-400" />}
              </button>
              <button onClick={() => handleDelete(note.id)} className="p-1 hover:bg-red-50 rounded">
                <Trash2 size={14} className="text-gray-400 hover:text-red-500" />
              </button>
            </div>
          </div>
        </div>
      ))}
      {notes.length === 0 && <p className="text-sm text-gray-400 text-center py-6">No notes yet</p>}
    </div>
  );
}

function SettingsTab({ tenant, onUpdate }) {
  const [form, setForm] = useState({
    custom_domain: tenant.custom_domain || '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({ custom_domain: tenant.custom_domain || '' });
  }, [tenant.id, tenant.custom_domain]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.put(`/api/saas/tenants/${tenant.id}`, form);
      toast.success('Settings saved');
      onUpdate();
    } catch { toast.error('Failed to save'); }
    finally { setSaving(false); }
  };

  return (
    <Card title="Tenant Settings">
      <p className="text-sm text-gray-500 mb-4">
        Change subscription plan from the <strong>Features</strong> tab (audited). This section is for domain and technical settings.
      </p>
      <div className="space-y-4 max-w-md">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Custom Domain</label>
          <input type="text" value={form.custom_domain} onChange={e => setForm({...form, custom_domain: e.target.value})} className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg" placeholder="custom.domain.com" />
        </div>
        <button onClick={handleSave} disabled={saving} className="px-4 py-2 bg-indigo-600 text-white text-sm rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2">
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save Settings
        </button>
      </div>
    </Card>
  );
}

// ============ SHARED COMPONENTS ============

function Card({ title, children, action }) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-6">
      {title && (
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-gray-900 uppercase tracking-wider">{title}</h3>
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

function InfoGrid({ children }) {
  return <div className="grid grid-cols-2 gap-4">{children}</div>;
}

function InfoItem({ label, value }) {
  return (
    <div>
      <p className="text-xs text-gray-400">{label}</p>
      <div className="text-sm font-medium text-gray-900 mt-0.5">{value || '-'}</div>
    </div>
  );
}

function StatCard({ label, value, color }) {
  return (
    <div className={`p-4 rounded-lg ${color}`}>
      <p className="text-xs opacity-70 mb-1">{label}</p>
      <p className="text-2xl font-bold">{value}</p>
    </div>
  );
}

const StatusBadge = ({ status }) => <SharedStatusBadge status={status} size="xs" />;
const PriorityBadge = ({ priority }) => <SharedStatusBadge status={priority} size="xs" />;
const Loading = () => <SharedLoading size="sm" />;

export default TenantDetail;
