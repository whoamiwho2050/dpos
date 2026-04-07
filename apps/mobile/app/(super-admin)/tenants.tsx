import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View, Text, FlatList, StyleSheet, SafeAreaView, Pressable, TextInput,
  RefreshControl, ActivityIndicator, Alert, Modal, ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import { useApi } from '@/hooks/useApi';
import {
  SA_COLORS, SA_PLAN_COLORS, SA_STATUS_COLORS, formatDate, formatDateTime, daysUntil,
} from '@/lib/superAdminTheme';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Tenant {
  id: number;
  name: string;
  slug: string;
  plan: string;
  subscription_status: string;
  created_at: string;
  trial_ends_at: string | null;
  owner_email?: string;
  owner_phone?: string;
  health_score?: number;
  health_tier?: string;
  orders_this_month?: number;
  users_count?: number;
  menu_items_count?: number;
  storage_used_mb?: number;
  stripe_customer_id?: string;
  current_period_end?: string;
  tenant_notes?: string;
}

interface ActivityLog {
  action: string;
  created_at: string;
  admin_name?: string;
}

type SortKey = 'name' | 'created_at' | 'orders_this_month' | 'plan';
type StatusFilter = 'all' | 'active' | 'trial' | 'suspended' | 'cancelled';
type PlanFilter = 'all' | 'basic' | 'pro' | 'enterprise';

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function TenantManagementScreen() {
  const api = useApi();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [planFilter, setPlanFilter] = useState<PlanFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('created_at');

  // Detail modal
  const [selectedTenant, setSelectedTenant] = useState<Tenant | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [tenantActivity, setTenantActivity] = useState<ActivityLog[]>([]);
  const [editNotes, setEditNotes] = useState('');

  // Add tenant modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [addForm, setAddForm] = useState({ name: '', slug: '', owner_email: '', plan: 'basic', trial_days: '14' });
  const [addLoading, setAddLoading] = useState(false);

  const fetchTenants = useCallback(async () => {
    try {
      const params: Record<string, string> = { include_health: '1' };
      if (statusFilter !== 'all') params.status = statusFilter;
      if (planFilter !== 'all') params.plan = planFilter;
      if (search) params.search = search;
      const res = await api.get('/saas/tenants', { params });
      setTenants(res.data || []);
    } catch {
      Alert.alert('Error', 'Failed to load tenants');
    } finally {
      setLoading(false);
    }
  }, [api, statusFilter, planFilter, search]);

  useEffect(() => { fetchTenants(); }, [statusFilter, planFilter]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchTenants();
    setRefreshing(false);
  }, [fetchTenants]);

  // Sort and filter
  const filtered = tenants
    .filter(t => {
      if (!search) return true;
      const s = search.toLowerCase();
      return t.name.toLowerCase().includes(s) || t.slug.toLowerCase().includes(s);
    })
    .sort((a, b) => {
      switch (sortBy) {
        case 'name': return a.name.localeCompare(b.name);
        case 'created_at': return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        case 'orders_this_month': return (b.orders_this_month || 0) - (a.orders_this_month || 0);
        case 'plan': return a.plan.localeCompare(b.plan);
        default: return 0;
      }
    });

  // Open detail
  const openDetail = useCallback(async (tenant: Tenant) => {
    setSelectedTenant(tenant);
    setEditNotes(tenant.tenant_notes || '');
    setDetailLoading(true);
    try {
      const res = await api.get(`/saas/tenants/${tenant.id}/activity`).catch(() => ({ data: [] }));
      setTenantActivity(res.data || []);
    } catch {} finally {
      setDetailLoading(false);
    }
  }, [api]);

  // Tenant actions
  const changePlan = useCallback(async (tenantId: number, plan: string) => {
    try {
      await api.put(`/saas/tenants/${tenantId}`, { plan });
      Alert.alert('Success', `Plan changed to ${plan}`);
      setSelectedTenant(prev => prev ? { ...prev, plan } : null);
      fetchTenants();
    } catch {
      Alert.alert('Error', 'Failed to change plan');
    }
  }, [api, fetchTenants]);

  const toggleSuspend = useCallback(async (tenant: Tenant) => {
    const isSuspended = tenant.subscription_status === 'suspended';
    const action = isSuspended ? 'unsuspend' : 'suspend';
    Alert.alert(
      `${isSuspended ? 'Unsuspend' : 'Suspend'} Tenant`,
      `Are you sure you want to ${action} "${tenant.name}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isSuspended ? 'Unsuspend' : 'Suspend',
          style: isSuspended ? 'default' : 'destructive',
          onPress: async () => {
            try {
              await api.post(`/saas/tenants/${tenant.id}/${action}`);
              const newStatus = isSuspended ? 'active' : 'suspended';
              setSelectedTenant(prev => prev ? { ...prev, subscription_status: newStatus } : null);
              fetchTenants();
            } catch {
              Alert.alert('Error', `Failed to ${action} tenant`);
            }
          },
        },
      ]
    );
  }, [api, fetchTenants]);

  const deleteTenant = useCallback(async (tenant: Tenant) => {
    Alert.alert(
      'Delete Tenant',
      `This will permanently delete "${tenant.name}" and all associated data. This action cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Final Confirmation',
              `Type DELETE to confirm deletion of "${tenant.name}". This is irreversible.`,
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'I Understand, Delete',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await api.delete(`/saas/tenants/${tenant.id}`);
                      setSelectedTenant(null);
                      fetchTenants();
                      Alert.alert('Deleted', 'Tenant has been permanently deleted');
                    } catch {
                      Alert.alert('Error', 'Failed to delete tenant');
                    }
                  },
                },
              ]
            );
          },
        },
      ]
    );
  }, [api, fetchTenants]);

  const saveNotes = useCallback(async () => {
    if (!selectedTenant) return;
    try {
      await api.put(`/saas/tenants/${selectedTenant.id}`, { tenant_notes: editNotes });
      setSelectedTenant(prev => prev ? { ...prev, tenant_notes: editNotes } : null);
      Alert.alert('Saved', 'Notes updated');
    } catch {
      Alert.alert('Error', 'Failed to save notes');
    }
  }, [api, selectedTenant, editNotes]);

  const addTenant = useCallback(async () => {
    if (!addForm.name || !addForm.slug || !addForm.owner_email) {
      Alert.alert('Validation', 'Name, slug, and owner email are required');
      return;
    }
    setAddLoading(true);
    try {
      await api.post('/saas/tenants', {
        name: addForm.name,
        slug: addForm.slug,
        owner_email: addForm.owner_email,
        plan: addForm.plan,
        trial_days: parseInt(addForm.trial_days) || 14,
      });
      setShowAddModal(false);
      setAddForm({ name: '', slug: '', owner_email: '', plan: 'basic', trial_days: '14' });
      fetchTenants();
      Alert.alert('Success', 'Tenant created');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to create tenant');
    } finally {
      setAddLoading(false);
    }
  }, [api, addForm, fetchTenants]);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  const renderTenant = useCallback(({ item }: { item: Tenant }) => {
    const planColor = SA_PLAN_COLORS[item.plan] || SA_PLAN_COLORS.basic;
    const statusColor = SA_STATUS_COLORS[item.subscription_status] || SA_STATUS_COLORS.active;

    return (
      <Pressable
        style={({ pressed }) => [styles.tenantCard, pressed && { backgroundColor: SA_COLORS.cardHover }]}
        onPress={() => openDetail(item)}
      >
        <View style={styles.tenantHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.tenantName}>{item.name}</Text>
            <Text style={styles.tenantSlug}>{item.slug}</Text>
          </View>
          <View style={styles.badgeRow}>
            <View style={[styles.badge, { backgroundColor: planColor.bg }]}>
              <Text style={[styles.badgeText, { color: planColor.text }]}>{item.plan}</Text>
            </View>
            <View style={[styles.badge, { backgroundColor: statusColor.bg }]}>
              <Text style={[styles.badgeText, { color: statusColor.text }]}>{item.subscription_status}</Text>
            </View>
          </View>
        </View>
        <View style={styles.tenantMeta}>
          <Text style={styles.metaText}>Created {formatDate(item.created_at)}</Text>
          {item.orders_this_month != null && (
            <Text style={styles.metaText}>{item.orders_this_month} orders/mo</Text>
          )}
          {item.health_tier && (
            <View style={[styles.healthDot, {
              backgroundColor: item.health_tier === 'healthy' ? SA_COLORS.success
                : item.health_tier === 'watch' ? SA_COLORS.warning : SA_COLORS.error,
            }]} />
          )}
        </View>
      </Pressable>
    );
  }, [openDetail]);

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={SA_COLORS.accent} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.screenHeader}>
        <View>
          <Text style={styles.screenTitle}>Tenants</Text>
          <Text style={styles.screenSub}>{tenants.length} total</Text>
        </View>
        <Pressable style={styles.addBtn} onPress={() => setShowAddModal(true)}>
          <Text style={styles.addBtnText}>+ Add</Text>
        </Pressable>
      </View>

      {/* Search */}
      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search by name or slug..."
          placeholderTextColor={SA_COLORS.textSecondary}
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={fetchTenants}
          returnKeyType="search"
        />
      </View>

      {/* Filters */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filtersScroll} contentContainerStyle={styles.filtersContent}>
        {(['all', 'active', 'trial', 'suspended', 'cancelled'] as StatusFilter[]).map(s => (
          <Pressable
            key={s}
            style={[styles.filterChip, statusFilter === s && styles.filterChipActive]}
            onPress={() => setStatusFilter(s)}
          >
            <Text style={[styles.filterChipText, statusFilter === s && styles.filterChipTextActive]}>
              {s === 'all' ? 'All Status' : s}
            </Text>
          </Pressable>
        ))}
        <View style={styles.filterDivider} />
        {(['all', 'basic', 'pro', 'enterprise'] as PlanFilter[]).map(p => (
          <Pressable
            key={p}
            style={[styles.filterChip, planFilter === p && styles.filterChipActive]}
            onPress={() => setPlanFilter(p)}
          >
            <Text style={[styles.filterChipText, planFilter === p && styles.filterChipTextActive]}>
              {p === 'all' ? 'All Plans' : p}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Sort */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sortScroll} contentContainerStyle={styles.filtersContent}>
        <Text style={styles.sortLabel}>Sort:</Text>
        {([
          { key: 'created_at', label: 'Newest' },
          { key: 'name', label: 'Name' },
          { key: 'orders_this_month', label: 'Orders' },
          { key: 'plan', label: 'Plan' },
        ] as { key: SortKey; label: string }[]).map(s => (
          <Pressable
            key={s.key}
            style={[styles.filterChip, sortBy === s.key && styles.filterChipActive]}
            onPress={() => setSortBy(s.key)}
          >
            <Text style={[styles.filterChipText, sortBy === s.key && styles.filterChipTextActive]}>{s.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* List */}
      <FlatList
        data={filtered}
        keyExtractor={item => String(item.id)}
        renderItem={renderTenant}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={SA_COLORS.accent} />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyIcon}>T</Text>
            <Text style={styles.emptyText}>No tenants found</Text>
          </View>
        }
      />

      {/* Detail Modal */}
      <Modal visible={!!selectedTenant} animationType="slide" presentationStyle="pageSheet">
        {selectedTenant && (
          <SafeAreaView style={styles.modalContainer}>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
              <ScrollView contentContainerStyle={styles.modalContent}>
                {/* Modal Header */}
                <View style={styles.modalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalTitle}>{selectedTenant.name}</Text>
                    <Text style={styles.modalSlug}>{selectedTenant.slug}</Text>
                  </View>
                  <Pressable style={styles.closeBtn} onPress={() => setSelectedTenant(null)}>
                    <Text style={styles.closeBtnText}>X</Text>
                  </Pressable>
                </View>

                {/* Status badges */}
                <View style={styles.badgeRow}>
                  <View style={[styles.badge, { backgroundColor: (SA_PLAN_COLORS[selectedTenant.plan] || SA_PLAN_COLORS.basic).bg }]}>
                    <Text style={[styles.badgeText, { color: (SA_PLAN_COLORS[selectedTenant.plan] || SA_PLAN_COLORS.basic).text }]}>{selectedTenant.plan}</Text>
                  </View>
                  <View style={[styles.badge, { backgroundColor: (SA_STATUS_COLORS[selectedTenant.subscription_status] || SA_STATUS_COLORS.active).bg }]}>
                    <Text style={[styles.badgeText, { color: (SA_STATUS_COLORS[selectedTenant.subscription_status] || SA_STATUS_COLORS.active).text }]}>{selectedTenant.subscription_status}</Text>
                  </View>
                  {selectedTenant.health_tier && (
                    <View style={[styles.badge, {
                      backgroundColor: selectedTenant.health_tier === 'healthy' ? SA_COLORS.successMuted
                        : selectedTenant.health_tier === 'watch' ? SA_COLORS.warningMuted : SA_COLORS.errorMuted,
                    }]}>
                      <Text style={[styles.badgeText, {
                        color: selectedTenant.health_tier === 'healthy' ? SA_COLORS.success
                          : selectedTenant.health_tier === 'watch' ? SA_COLORS.warning : SA_COLORS.error,
                      }]}>
                        {selectedTenant.health_tier}{selectedTenant.health_score != null ? ` (${selectedTenant.health_score})` : ''}
                      </Text>
                    </View>
                  )}
                </View>

                {/* Info Section */}
                <View style={styles.detailSection}>
                  <Text style={styles.detailSectionTitle}>Tenant Info</Text>
                  <DetailRow label="Owner Email" value={selectedTenant.owner_email || '—'} />
                  <DetailRow label="Phone" value={selectedTenant.owner_phone || '—'} />
                  <DetailRow label="Created" value={formatDate(selectedTenant.created_at)} />
                  {selectedTenant.trial_ends_at && (
                    <DetailRow label="Trial Ends" value={`${formatDate(selectedTenant.trial_ends_at)} (${daysUntil(selectedTenant.trial_ends_at)}d)`} />
                  )}
                </View>

                {/* Usage Stats */}
                <View style={styles.detailSection}>
                  <Text style={styles.detailSectionTitle}>Usage</Text>
                  <View style={styles.usageGrid}>
                    <UsageStat label="Orders/mo" value={String(selectedTenant.orders_this_month ?? '—')} />
                    <UsageStat label="Users" value={String(selectedTenant.users_count ?? '—')} />
                    <UsageStat label="Menu Items" value={String(selectedTenant.menu_items_count ?? '—')} />
                    <UsageStat label="Storage" value={selectedTenant.storage_used_mb ? `${selectedTenant.storage_used_mb}MB` : '—'} />
                  </View>
                </View>

                {/* Subscription */}
                <View style={styles.detailSection}>
                  <Text style={styles.detailSectionTitle}>Subscription</Text>
                  <DetailRow label="Stripe ID" value={selectedTenant.stripe_customer_id ? `...${selectedTenant.stripe_customer_id.slice(-8)}` : '—'} />
                  <DetailRow label="Period End" value={formatDate(selectedTenant.current_period_end)} />
                </View>

                {/* Actions */}
                <View style={styles.detailSection}>
                  <Text style={styles.detailSectionTitle}>Actions</Text>
                  <View style={styles.actionBtnsRow}>
                    {['basic', 'pro', 'enterprise'].filter(p => p !== selectedTenant.plan).map(plan => (
                      <Pressable
                        key={plan}
                        style={[styles.actionBtnSmall, { backgroundColor: SA_COLORS.accentMuted }]}
                        onPress={() => changePlan(selectedTenant.id, plan)}
                      >
                        <Text style={[styles.actionBtnSmallText, { color: SA_COLORS.accent }]}>
                          Switch to {plan}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Pressable
                    style={[styles.actionBtnFull, {
                      backgroundColor: selectedTenant.subscription_status === 'suspended' ? SA_COLORS.successMuted : SA_COLORS.warningMuted,
                    }]}
                    onPress={() => toggleSuspend(selectedTenant)}
                  >
                    <Text style={[styles.actionBtnFullText, {
                      color: selectedTenant.subscription_status === 'suspended' ? SA_COLORS.success : SA_COLORS.warning,
                    }]}>
                      {selectedTenant.subscription_status === 'suspended' ? 'Unsuspend Tenant' : 'Suspend Tenant'}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.actionBtnFull, { backgroundColor: SA_COLORS.errorMuted }]}
                    onPress={() => deleteTenant(selectedTenant)}
                  >
                    <Text style={[styles.actionBtnFullText, { color: SA_COLORS.error }]}>Delete Tenant</Text>
                  </Pressable>
                </View>

                {/* Notes */}
                <View style={styles.detailSection}>
                  <Text style={styles.detailSectionTitle}>Notes</Text>
                  <TextInput
                    style={styles.notesInput}
                    multiline
                    numberOfLines={4}
                    value={editNotes}
                    onChangeText={setEditNotes}
                    placeholder="Add notes about this tenant..."
                    placeholderTextColor={SA_COLORS.textSecondary}
                  />
                  <Pressable style={styles.saveNotesBtn} onPress={saveNotes}>
                    <Text style={styles.saveNotesBtnText}>Save Notes</Text>
                  </Pressable>
                </View>

                {/* Activity Log */}
                <View style={styles.detailSection}>
                  <Text style={styles.detailSectionTitle}>Activity Log</Text>
                  {detailLoading ? (
                    <ActivityIndicator color={SA_COLORS.accent} style={{ marginVertical: 12 }} />
                  ) : tenantActivity.length === 0 ? (
                    <Text style={styles.emptyText}>No activity recorded</Text>
                  ) : (
                    tenantActivity.slice(0, 10).map((a, idx) => (
                      <View key={idx} style={styles.activityRow}>
                        <Text style={styles.activityAction}>{a.action}</Text>
                        <Text style={styles.activityDate}>{formatDateTime(a.created_at)}</Text>
                      </View>
                    ))
                  )}
                </View>
              </ScrollView>
            </KeyboardAvoidingView>
          </SafeAreaView>
        )}
      </Modal>

      {/* Add Tenant Modal */}
      <Modal visible={showAddModal} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
            <ScrollView contentContainerStyle={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>New Tenant</Text>
                <Pressable style={styles.closeBtn} onPress={() => setShowAddModal(false)}>
                  <Text style={styles.closeBtnText}>X</Text>
                </Pressable>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Name *</Text>
                <TextInput
                  style={styles.formInput}
                  value={addForm.name}
                  onChangeText={v => setAddForm(p => ({ ...p, name: v }))}
                  placeholder="Restaurant Name"
                  placeholderTextColor={SA_COLORS.textSecondary}
                />
              </View>
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Slug *</Text>
                <TextInput
                  style={styles.formInput}
                  value={addForm.slug}
                  onChangeText={v => setAddForm(p => ({ ...p, slug: v.toLowerCase().replace(/[^a-z0-9-]/g, '') }))}
                  placeholder="restaurant-name"
                  placeholderTextColor={SA_COLORS.textSecondary}
                  autoCapitalize="none"
                />
              </View>
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Owner Email *</Text>
                <TextInput
                  style={styles.formInput}
                  value={addForm.owner_email}
                  onChangeText={v => setAddForm(p => ({ ...p, owner_email: v }))}
                  placeholder="owner@example.com"
                  placeholderTextColor={SA_COLORS.textSecondary}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Plan</Text>
                <View style={styles.planPicker}>
                  {['basic', 'pro', 'enterprise'].map(p => (
                    <Pressable
                      key={p}
                      style={[styles.planOption, addForm.plan === p && styles.planOptionActive]}
                      onPress={() => setAddForm(prev => ({ ...prev, plan: p }))}
                    >
                      <Text style={[styles.planOptionText, addForm.plan === p && styles.planOptionTextActive]}>
                        {p}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <View style={styles.formGroup}>
                <Text style={styles.formLabel}>Trial Days</Text>
                <TextInput
                  style={styles.formInput}
                  value={addForm.trial_days}
                  onChangeText={v => setAddForm(p => ({ ...p, trial_days: v }))}
                  keyboardType="number-pad"
                />
              </View>

              <Pressable
                style={[styles.submitBtn, addLoading && { opacity: 0.6 }]}
                onPress={addTenant}
                disabled={addLoading}
              >
                {addLoading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.submitBtnText}>Create Tenant</Text>
                )}
              </Pressable>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------
function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

function UsageStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.usageStat}>
      <Text style={styles.usageValue}>{value}</Text>
      <Text style={styles.usageLabel}>{label}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SA_COLORS.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  screenHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8,
  },
  screenTitle: { color: SA_COLORS.text, fontSize: 24, fontWeight: 'bold' },
  screenSub: { color: SA_COLORS.textSecondary, fontSize: 13, marginTop: 2 },
  addBtn: {
    backgroundColor: SA_COLORS.accent, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8,
  },
  addBtnText: { color: '#fff', fontSize: 14, fontWeight: '700' },

  searchContainer: { paddingHorizontal: 16, marginBottom: 8 },
  searchInput: {
    backgroundColor: SA_COLORS.card, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10,
    color: SA_COLORS.text, fontSize: 14, borderWidth: 1, borderColor: SA_COLORS.border,
  },

  filtersScroll: { maxHeight: 40, marginBottom: 4 },
  filtersContent: { paddingHorizontal: 16, gap: 6, alignItems: 'center' },
  filterChip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16,
    backgroundColor: SA_COLORS.card, borderWidth: 1, borderColor: SA_COLORS.border,
  },
  filterChipActive: { backgroundColor: SA_COLORS.accentMuted, borderColor: SA_COLORS.accent },
  filterChipText: { color: SA_COLORS.textSecondary, fontSize: 12, fontWeight: '600', textTransform: 'capitalize' },
  filterChipTextActive: { color: SA_COLORS.accent },
  filterDivider: { width: 1, height: 20, backgroundColor: SA_COLORS.border },

  sortScroll: { maxHeight: 36, marginBottom: 8 },
  sortLabel: { color: SA_COLORS.textSecondary, fontSize: 12, fontWeight: '600', alignSelf: 'center' },

  listContent: { paddingHorizontal: 16, paddingBottom: 40 },

  tenantCard: {
    backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 14, marginBottom: 8,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  tenantHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  tenantName: { color: SA_COLORS.text, fontSize: 15, fontWeight: '700' },
  tenantSlug: { color: SA_COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  badgeRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 8 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  tenantMeta: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  metaText: { color: SA_COLORS.textSecondary, fontSize: 11 },
  healthDot: { width: 8, height: 8, borderRadius: 4 },

  emptyContainer: { alignItems: 'center', paddingVertical: 40 },
  emptyIcon: { color: SA_COLORS.textSecondary, fontSize: 40, fontWeight: 'bold', marginBottom: 8 },
  emptyText: { color: SA_COLORS.textSecondary, fontSize: 14, textAlign: 'center', paddingVertical: 12 },

  // Modal
  modalContainer: { flex: 1, backgroundColor: SA_COLORS.background },
  modalContent: { padding: 16, paddingBottom: 40 },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16,
  },
  modalTitle: { color: SA_COLORS.text, fontSize: 22, fontWeight: 'bold' },
  modalSlug: { color: SA_COLORS.textSecondary, fontSize: 13, marginTop: 2 },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: SA_COLORS.card,
    justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: SA_COLORS.border,
  },
  closeBtnText: { color: SA_COLORS.textSecondary, fontSize: 14, fontWeight: 'bold' },

  detailSection: {
    backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 14, marginBottom: 12,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  detailSectionTitle: { color: SA_COLORS.text, fontSize: 14, fontWeight: '700', marginBottom: 10 },
  detailRow: {
    flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8,
    borderBottomWidth: 1, borderBottomColor: SA_COLORS.border,
  },
  detailLabel: { color: SA_COLORS.textSecondary, fontSize: 13 },
  detailValue: { color: SA_COLORS.text, fontSize: 13, fontWeight: '600' },

  usageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  usageStat: {
    width: '47%', backgroundColor: SA_COLORS.background, borderRadius: 8, padding: 12, alignItems: 'center',
  },
  usageValue: { color: SA_COLORS.text, fontSize: 18, fontWeight: 'bold' },
  usageLabel: { color: SA_COLORS.textSecondary, fontSize: 11, marginTop: 2 },

  actionBtnsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 10 },
  actionBtnSmall: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  actionBtnSmallText: { fontSize: 12, fontWeight: '700', textTransform: 'capitalize' },
  actionBtnFull: {
    paddingVertical: 12, borderRadius: 10, alignItems: 'center', marginTop: 6,
  },
  actionBtnFullText: { fontSize: 14, fontWeight: '700' },

  notesInput: {
    backgroundColor: SA_COLORS.background, borderRadius: 8, padding: 12, color: SA_COLORS.text,
    fontSize: 13, minHeight: 80, textAlignVertical: 'top', borderWidth: 1, borderColor: SA_COLORS.border,
  },
  saveNotesBtn: {
    backgroundColor: SA_COLORS.accentMuted, paddingVertical: 10, borderRadius: 8, alignItems: 'center', marginTop: 8,
  },
  saveNotesBtnText: { color: SA_COLORS.accent, fontSize: 13, fontWeight: '700' },

  activityRow: {
    paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: SA_COLORS.border,
  },
  activityAction: { color: SA_COLORS.text, fontSize: 13 },
  activityDate: { color: SA_COLORS.textSecondary, fontSize: 11, marginTop: 2 },

  // Form
  formGroup: { marginBottom: 14 },
  formLabel: { color: SA_COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6 },
  formInput: {
    backgroundColor: SA_COLORS.card, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10,
    color: SA_COLORS.text, fontSize: 14, borderWidth: 1, borderColor: SA_COLORS.border,
  },
  planPicker: { flexDirection: 'row', gap: 8 },
  planOption: {
    flex: 1, paddingVertical: 10, borderRadius: 8, alignItems: 'center',
    backgroundColor: SA_COLORS.card, borderWidth: 1, borderColor: SA_COLORS.border,
  },
  planOptionActive: { backgroundColor: SA_COLORS.accentMuted, borderColor: SA_COLORS.accent },
  planOptionText: { color: SA_COLORS.textSecondary, fontSize: 13, fontWeight: '600', textTransform: 'capitalize' },
  planOptionTextActive: { color: SA_COLORS.accent },

  submitBtn: {
    backgroundColor: SA_COLORS.accent, paddingVertical: 14, borderRadius: 10, alignItems: 'center', marginTop: 8,
  },
  submitBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
