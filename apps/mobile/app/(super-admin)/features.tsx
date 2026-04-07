import React, { useState, useCallback, useEffect } from 'react';
import {
  View, Text, ScrollView, StyleSheet, SafeAreaView, Pressable, Switch,
  RefreshControl, ActivityIndicator, Alert, TextInput, Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useApi } from '@/hooks/useApi';
import {
  SA_COLORS, SA_PLAN_COLORS, formatDate,
} from '@/lib/superAdminTheme';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Feature {
  id: string;
  name: string;
  description: string;
  plans: Record<string, boolean>; // { basic: true, pro: true, enterprise: true }
}

interface FeatureOverride {
  id: number;
  tenant_id: number;
  tenant_name: string;
  tenant_slug: string;
  feature_id: string;
  feature_name: string;
  enabled: boolean;
  expires_at: string | null;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function FeatureManagementScreen() {
  const api = useApi();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [features, setFeatures] = useState<Feature[]>([]);
  const [overrides, setOverrides] = useState<FeatureOverride[]>([]);

  // Override form
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [tenantSearch, setTenantSearch] = useState('');
  const [tenantResults, setTenantResults] = useState<{ id: number; name: string; slug: string }[]>([]);
  const [selectedOverrideTenant, setSelectedOverrideTenant] = useState<{ id: number; name: string } | null>(null);
  const [selectedOverrideFeature, setSelectedOverrideFeature] = useState<string>('');
  const [overrideEnabled, setOverrideEnabled] = useState(true);
  const [overrideExpiry, setOverrideExpiry] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchAll = useCallback(async () => {
    try {
      const [featRes, overRes] = await Promise.all([
        api.get('/saas/features').catch(() => ({ data: [] })),
        api.get('/saas/features/overrides').catch(() => ({ data: [] })),
      ]);
      setFeatures(featRes.data || []);
      setOverrides(overRes.data || []);
    } catch {} finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { fetchAll(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  }, [fetchAll]);

  const toggleFeatureForPlan = useCallback(async (featureId: string, plan: string, enabled: boolean) => {
    try {
      await api.put(`/saas/features/${featureId}/plans`, { plan, enabled });
      setFeatures(prev => prev.map(f =>
        f.id === featureId
          ? { ...f, plans: { ...f.plans, [plan]: enabled } }
          : f
      ));
    } catch {
      Alert.alert('Error', 'Failed to update feature');
    }
  }, [api]);

  const searchTenants = useCallback(async (query: string) => {
    setTenantSearch(query);
    if (query.length < 2) { setTenantResults([]); return; }
    try {
      const res = await api.get('/saas/tenants', { params: { search: query } });
      setTenantResults((res.data || []).slice(0, 5).map((t: any) => ({ id: t.id, name: t.name, slug: t.slug })));
    } catch {
      setTenantResults([]);
    }
  }, [api]);

  const createOverride = useCallback(async () => {
    if (!selectedOverrideTenant || !selectedOverrideFeature) {
      Alert.alert('Validation', 'Select a tenant and feature');
      return;
    }
    setSaving(true);
    try {
      await api.post('/saas/features/overrides', {
        tenant_id: selectedOverrideTenant.id,
        feature_id: selectedOverrideFeature,
        enabled: overrideEnabled,
        expires_at: overrideExpiry || null,
      });
      setShowOverrideModal(false);
      resetOverrideForm();
      fetchAll();
      Alert.alert('Success', 'Override created');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to create override');
    } finally {
      setSaving(false);
    }
  }, [api, selectedOverrideTenant, selectedOverrideFeature, overrideEnabled, overrideExpiry, fetchAll]);

  const removeOverride = useCallback(async (overrideId: number) => {
    Alert.alert('Remove Override', 'Delete this feature override?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/saas/features/overrides/${overrideId}`);
            setOverrides(prev => prev.filter(o => o.id !== overrideId));
          } catch {
            Alert.alert('Error', 'Failed to remove override');
          }
        },
      },
    ]);
  }, [api]);

  const resetOverrideForm = () => {
    setTenantSearch('');
    setTenantResults([]);
    setSelectedOverrideTenant(null);
    setSelectedOverrideFeature('');
    setOverrideEnabled(true);
    setOverrideExpiry('');
  };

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
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={SA_COLORS.accent} />
        }
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Text style={styles.backBtnText}>{'<'} Back</Text>
          </Pressable>
        </View>
        <Text style={styles.screenTitle}>Feature Flags</Text>
        <Text style={styles.screenSub}>Manage features per plan and tenant overrides</Text>

        {/* Feature Flags per Plan */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Features by Plan</Text>
          {features.length === 0 ? (
            <Text style={styles.emptyText}>No features configured</Text>
          ) : (
            features.map(feature => (
              <View key={feature.id} style={styles.featureRow}>
                <View style={styles.featureInfo}>
                  <Text style={styles.featureName}>{feature.name}</Text>
                  {feature.description ? (
                    <Text style={styles.featureDesc}>{feature.description}</Text>
                  ) : null}
                </View>
                <View style={styles.planToggles}>
                  {['basic', 'pro', 'enterprise'].map(plan => {
                    const enabled = feature.plans?.[plan] ?? false;
                    const colors = SA_PLAN_COLORS[plan];
                    return (
                      <View key={plan} style={styles.planToggle}>
                        <Text style={[styles.planToggleLabel, { color: colors.text }]}>{plan[0].toUpperCase()}</Text>
                        <Switch
                          value={enabled}
                          onValueChange={(val) => toggleFeatureForPlan(feature.id, plan, val)}
                          trackColor={{ false: SA_COLORS.border, true: colors.text + '66' }}
                          thumbColor={enabled ? colors.text : SA_COLORS.textSecondary}
                          style={{ transform: [{ scaleX: 0.7 }, { scaleY: 0.7 }] }}
                        />
                      </View>
                    );
                  })}
                </View>
              </View>
            ))
          )}
        </View>

        {/* Overrides */}
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Tenant Overrides</Text>
            <Pressable style={styles.addOverrideBtn} onPress={() => setShowOverrideModal(true)}>
              <Text style={styles.addOverrideBtnText}>+ Add Override</Text>
            </Pressable>
          </View>
          {overrides.length === 0 ? (
            <Text style={styles.emptyText}>No active overrides</Text>
          ) : (
            overrides.map(o => (
              <View key={o.id} style={styles.overrideRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.overrideTenant}>{o.tenant_name}</Text>
                  <Text style={styles.overrideDetail}>
                    {o.feature_name} - {o.enabled ? 'Enabled' : 'Disabled'}
                    {o.expires_at ? ` (until ${formatDate(o.expires_at)})` : ''}
                  </Text>
                </View>
                <Pressable
                  style={styles.removeBtn}
                  onPress={() => removeOverride(o.id)}
                >
                  <Text style={styles.removeBtnText}>X</Text>
                </Pressable>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* Override Modal */}
      <Modal visible={showOverrideModal} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <ScrollView contentContainerStyle={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Override</Text>
              <Pressable style={styles.closeBtn} onPress={() => { setShowOverrideModal(false); resetOverrideForm(); }}>
                <Text style={styles.closeBtnText}>X</Text>
              </Pressable>
            </View>

            {/* Search Tenant */}
            <View style={styles.formGroup}>
              <Text style={styles.formLabel}>Search Tenant</Text>
              <TextInput
                style={styles.formInput}
                value={tenantSearch}
                onChangeText={searchTenants}
                placeholder="Type tenant name..."
                placeholderTextColor={SA_COLORS.textSecondary}
              />
              {tenantResults.map(t => (
                <Pressable
                  key={t.id}
                  style={[styles.searchResult, selectedOverrideTenant?.id === t.id && styles.searchResultActive]}
                  onPress={() => { setSelectedOverrideTenant({ id: t.id, name: t.name }); setTenantResults([]); }}
                >
                  <Text style={styles.searchResultText}>{t.name} ({t.slug})</Text>
                </Pressable>
              ))}
              {selectedOverrideTenant && (
                <View style={styles.selectedTenantChip}>
                  <Text style={styles.selectedTenantText}>Selected: {selectedOverrideTenant.name}</Text>
                </View>
              )}
            </View>

            {/* Feature Picker */}
            <View style={styles.formGroup}>
              <Text style={styles.formLabel}>Feature</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={styles.featurePicker}>
                  {features.map(f => (
                    <Pressable
                      key={f.id}
                      style={[styles.featureChip, selectedOverrideFeature === f.id && styles.featureChipActive]}
                      onPress={() => setSelectedOverrideFeature(f.id)}
                    >
                      <Text style={[styles.featureChipText, selectedOverrideFeature === f.id && styles.featureChipTextActive]}>
                        {f.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            </View>

            {/* Enable/Disable */}
            <View style={styles.formGroup}>
              <Text style={styles.formLabel}>Enable Feature</Text>
              <View style={styles.switchRow}>
                <Text style={styles.switchLabel}>{overrideEnabled ? 'Enabled' : 'Disabled'}</Text>
                <Switch
                  value={overrideEnabled}
                  onValueChange={setOverrideEnabled}
                  trackColor={{ false: SA_COLORS.border, true: SA_COLORS.accent + '66' }}
                  thumbColor={overrideEnabled ? SA_COLORS.accent : SA_COLORS.textSecondary}
                />
              </View>
            </View>

            {/* Expiration */}
            <View style={styles.formGroup}>
              <Text style={styles.formLabel}>Expiration Date (optional, YYYY-MM-DD)</Text>
              <TextInput
                style={styles.formInput}
                value={overrideExpiry}
                onChangeText={setOverrideExpiry}
                placeholder="2025-12-31"
                placeholderTextColor={SA_COLORS.textSecondary}
              />
            </View>

            <Pressable
              style={[styles.submitBtn, saving && { opacity: 0.6 }]}
              onPress={createOverride}
              disabled={saving}
            >
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>Create Override</Text>}
            </Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: SA_COLORS.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: 16, paddingBottom: 40 },

  headerRow: { marginBottom: 8 },
  backBtn: { alignSelf: 'flex-start' },
  backBtnText: { color: SA_COLORS.accent, fontSize: 14, fontWeight: '600' },

  screenTitle: { color: SA_COLORS.text, fontSize: 24, fontWeight: 'bold' },
  screenSub: { color: SA_COLORS.textSecondary, fontSize: 13, marginTop: 2, marginBottom: 16 },

  card: {
    backgroundColor: SA_COLORS.card, borderRadius: 12, padding: 16, marginBottom: 12,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  cardTitle: { color: SA_COLORS.text, fontSize: 15, fontWeight: '700', marginBottom: 12 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },

  emptyText: { color: SA_COLORS.textSecondary, fontSize: 13, textAlign: 'center', paddingVertical: 12 },

  featureRow: {
    paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: SA_COLORS.border,
  },
  featureInfo: { marginBottom: 8 },
  featureName: { color: SA_COLORS.text, fontSize: 14, fontWeight: '600' },
  featureDesc: { color: SA_COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  planToggles: { flexDirection: 'row', gap: 16 },
  planToggle: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  planToggleLabel: { fontSize: 12, fontWeight: '700' },

  addOverrideBtn: {
    backgroundColor: SA_COLORS.accentMuted, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6,
  },
  addOverrideBtnText: { color: SA_COLORS.accent, fontSize: 12, fontWeight: '700' },

  overrideRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: SA_COLORS.border,
  },
  overrideTenant: { color: SA_COLORS.text, fontSize: 13, fontWeight: '600' },
  overrideDetail: { color: SA_COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  removeBtn: {
    width: 28, height: 28, borderRadius: 14, backgroundColor: SA_COLORS.errorMuted,
    justifyContent: 'center', alignItems: 'center',
  },
  removeBtnText: { color: SA_COLORS.error, fontSize: 12, fontWeight: 'bold' },

  // Modal
  modalContainer: { flex: 1, backgroundColor: SA_COLORS.background },
  modalContent: { padding: 16, paddingBottom: 40 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { color: SA_COLORS.text, fontSize: 22, fontWeight: 'bold' },
  closeBtn: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: SA_COLORS.card,
    justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: SA_COLORS.border,
  },
  closeBtnText: { color: SA_COLORS.textSecondary, fontSize: 14, fontWeight: 'bold' },

  formGroup: { marginBottom: 16 },
  formLabel: { color: SA_COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6 },
  formInput: {
    backgroundColor: SA_COLORS.card, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10,
    color: SA_COLORS.text, fontSize: 14, borderWidth: 1, borderColor: SA_COLORS.border,
  },

  searchResult: {
    backgroundColor: SA_COLORS.card, padding: 10, borderRadius: 6, marginTop: 4,
    borderWidth: 1, borderColor: SA_COLORS.border,
  },
  searchResultActive: { borderColor: SA_COLORS.accent, backgroundColor: SA_COLORS.accentMuted },
  searchResultText: { color: SA_COLORS.text, fontSize: 13 },
  selectedTenantChip: {
    backgroundColor: SA_COLORS.accentMuted, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, marginTop: 8,
  },
  selectedTenantText: { color: SA_COLORS.accent, fontSize: 12, fontWeight: '600' },

  featurePicker: { flexDirection: 'row', gap: 8 },
  featureChip: {
    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8,
    backgroundColor: SA_COLORS.card, borderWidth: 1, borderColor: SA_COLORS.border,
  },
  featureChipActive: { backgroundColor: SA_COLORS.accentMuted, borderColor: SA_COLORS.accent },
  featureChipText: { color: SA_COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  featureChipTextActive: { color: SA_COLORS.accent },

  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  switchLabel: { color: SA_COLORS.text, fontSize: 14 },

  submitBtn: {
    backgroundColor: SA_COLORS.accent, paddingVertical: 14, borderRadius: 10, alignItems: 'center', marginTop: 8,
  },
  submitBtnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
});
