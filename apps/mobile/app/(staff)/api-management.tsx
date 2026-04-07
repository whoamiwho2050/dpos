import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, Pressable, FlatList, TextInput, Modal, ScrollView, Switch,
  StyleSheet, SafeAreaView, RefreshControl, ActivityIndicator, Alert,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { useApi } from '@/hooks/useApi';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface ApiKey {
  id: number;
  name: string;
  key_prefix: string;
  key_masked: string;
  permissions: string[];
  created_at: string;
  last_used_at?: string;
  is_active: boolean;
}

interface Webhook {
  id: number;
  url: string;
  events: string[];
  is_active: boolean;
  secret_masked?: string;
  last_triggered_at?: string;
  failure_count: number;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e', card: '#16213e', accent: '#6c63ff', text: '#ffffff',
  textSecondary: '#8888aa', success: '#00c853', warning: '#ffa726',
  error: '#ef5350', border: '#2d2d44',
};

const PERMISSION_SCOPES = [
  'orders.read', 'orders.write', 'menu.read', 'menu.write',
  'stock.read', 'stock.write', 'customers.read', 'customers.write',
  'reports.read', 'staff.read', 'payments.read', 'settings.read',
];

const WEBHOOK_EVENTS = [
  'order.created', 'order.updated', 'order.completed', 'order.cancelled',
  'payment.received', 'payment.refunded',
  'stock.updated', 'stock.low',
  'customer.created', 'invoice.uploaded',
];

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
export default function ApiManagementScreen() {
  const api = useApi();
  const [activeTab, setActiveTab] = useState<'keys' | 'webhooks'>('keys');
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [webhooks, setWebhooks] = useState<Webhook[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create API key
  const [showCreateKey, setShowCreateKey] = useState(false);
  const [keyForm, setKeyForm] = useState({ name: '', permissions: [] as string[] });
  const [creatingKey, setCreatingKey] = useState(false);
  const [newKeyValue, setNewKeyValue] = useState<string | null>(null);

  // Create webhook
  const [showCreateWebhook, setShowCreateWebhook] = useState(false);
  const [webhookForm, setWebhookForm] = useState({ url: '', events: [] as string[] });
  const [creatingWebhook, setCreatingWebhook] = useState(false);
  const [testingWebhookId, setTestingWebhookId] = useState<number | null>(null);

  // --------------------------------------------------
  // Fetch
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [keysRes, webhooksRes] = await Promise.all([
        api.get('/api-keys').catch(() => ({ data: [] })),
        api.get('/webhooks').catch(() => ({ data: [] })),
      ]);
      setApiKeys(keysRes.data || []);
      setWebhooks(webhooksRes.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { fetchData(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // --------------------------------------------------
  // API Keys
  // --------------------------------------------------
  const togglePermission = (perm: string) => {
    setKeyForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  };

  const createApiKey = async () => {
    if (!keyForm.name.trim()) {
      Alert.alert('Error', 'Key name is required');
      return;
    }
    setCreatingKey(true);
    try {
      const res = await api.post('/api-keys', keyForm);
      setNewKeyValue(res.data.key || res.data.api_key || null);
      setShowCreateKey(false);
      setKeyForm({ name: '', permissions: [] });
      fetchData();
      if (res.data.key || res.data.api_key) {
        Alert.alert(
          'API Key Created',
          `Your key: ${res.data.key || res.data.api_key}\n\nCopy it now - it won't be shown again.`
        );
      }
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to create key');
    } finally {
      setCreatingKey(false);
    }
  };

  const revokeKey = (key: ApiKey) => {
    Alert.alert(
      'Revoke API Key',
      `Revoke "${key.name}"? Any integrations using this key will stop working.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke', style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/api-keys/${key.id}`);
              fetchData();
              Alert.alert('Revoked', 'API key has been revoked');
            } catch (err: any) {
              Alert.alert('Error', err.response?.data?.error || 'Failed to revoke key');
            }
          },
        },
      ]
    );
  };

  // --------------------------------------------------
  // Webhooks
  // --------------------------------------------------
  const toggleEvent = (event: string) => {
    setWebhookForm((prev) => ({
      ...prev,
      events: prev.events.includes(event)
        ? prev.events.filter((e) => e !== event)
        : [...prev.events, event],
    }));
  };

  const createWebhook = async () => {
    if (!webhookForm.url.trim()) {
      Alert.alert('Error', 'Webhook URL is required');
      return;
    }
    if (webhookForm.events.length === 0) {
      Alert.alert('Error', 'Select at least one event');
      return;
    }
    setCreatingWebhook(true);
    try {
      await api.post('/webhooks', webhookForm);
      setShowCreateWebhook(false);
      setWebhookForm({ url: '', events: [] });
      fetchData();
      Alert.alert('Success', 'Webhook created');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to create webhook');
    } finally {
      setCreatingWebhook(false);
    }
  };

  const deleteWebhook = (id: number) => {
    Alert.alert('Delete Webhook', 'Remove this webhook?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/webhooks/${id}`);
            fetchData();
          } catch (err: any) {
            Alert.alert('Error', err.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  const testWebhook = async (id: number) => {
    setTestingWebhookId(id);
    try {
      await api.post(`/webhooks/${id}/test`);
      Alert.alert('Success', 'Test event sent');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Test failed');
    } finally {
      setTestingWebhookId(null);
    }
  };

  const toggleWebhookActive = async (webhook: Webhook) => {
    try {
      await api.put(`/webhooks/${webhook.id}`, { is_active: !webhook.is_active });
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to update');
    }
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  const renderApiKey = ({ item }: { item: ApiKey }) => (
    <View style={styles.itemCard}>
      <View style={styles.itemHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.itemName}>{item.name}</Text>
          <Text style={styles.itemKey}>{item.key_masked || `${item.key_prefix}...`}</Text>
        </View>
        <View style={[styles.statusBadge, {
          backgroundColor: item.is_active ? COLORS.success + '22' : COLORS.error + '22',
        }]}>
          <Text style={[styles.statusText, {
            color: item.is_active ? COLORS.success : COLORS.error,
          }]}>
            {item.is_active ? 'Active' : 'Revoked'}
          </Text>
        </View>
      </View>
      <View style={styles.itemMeta}>
        <Text style={styles.itemMetaText}>
          Created: {new Date(item.created_at).toLocaleDateString()}
        </Text>
        {item.last_used_at && (
          <Text style={styles.itemMetaText}>
            Last used: {new Date(item.last_used_at).toLocaleDateString()}
          </Text>
        )}
      </View>
      {item.permissions && item.permissions.length > 0 && (
        <View style={styles.permissionsRow}>
          {item.permissions.slice(0, 4).map((p) => (
            <View key={p} style={styles.permChip}>
              <Text style={styles.permChipText}>{p}</Text>
            </View>
          ))}
          {item.permissions.length > 4 && (
            <Text style={styles.morePerms}>+{item.permissions.length - 4} more</Text>
          )}
        </View>
      )}
      {item.is_active && (
        <Pressable
          style={[styles.actionBtn, { backgroundColor: COLORS.error + '22' }]}
          onPress={() => revokeKey(item)}
        >
          <Text style={[styles.actionBtnText, { color: COLORS.error }]}>Revoke</Text>
        </Pressable>
      )}
    </View>
  );

  const renderWebhook = ({ item }: { item: Webhook }) => (
    <View style={styles.itemCard}>
      <View style={styles.itemHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.itemUrl} numberOfLines={1}>{item.url}</Text>
          <Text style={styles.itemMetaText}>
            {item.events.length} events | Failures: {item.failure_count}
          </Text>
        </View>
        <Switch
          value={item.is_active}
          onValueChange={() => toggleWebhookActive(item)}
          trackColor={{ false: COLORS.border, true: COLORS.accent + '88' }}
          thumbColor={item.is_active ? COLORS.accent : '#666'}
        />
      </View>
      <View style={styles.eventsRow}>
        {item.events.slice(0, 3).map((e) => (
          <View key={e} style={styles.eventChip}>
            <Text style={styles.eventChipText}>{e}</Text>
          </View>
        ))}
        {item.events.length > 3 && (
          <Text style={styles.morePerms}>+{item.events.length - 3} more</Text>
        )}
      </View>
      {item.last_triggered_at && (
        <Text style={styles.itemMetaText}>
          Last triggered: {new Date(item.last_triggered_at).toLocaleString()}
        </Text>
      )}
      <View style={styles.webhookActions}>
        <Pressable
          style={[styles.actionBtn, { backgroundColor: COLORS.accent + '22' }]}
          onPress={() => testWebhook(item.id)}
          disabled={testingWebhookId === item.id}
        >
          <Text style={[styles.actionBtnText, { color: COLORS.accent }]}>
            {testingWebhookId === item.id ? 'Testing...' : 'Test'}
          </Text>
        </Pressable>
        <Pressable
          style={[styles.actionBtn, { backgroundColor: COLORS.error + '22' }]}
          onPress={() => deleteWebhook(item.id)}
        >
          <Text style={[styles.actionBtnText, { color: COLORS.error }]}>Delete</Text>
        </Pressable>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* Tab Bar */}
      <View style={styles.tabBar}>
        {(['keys', 'webhooks'] as const).map((tab) => (
          <Pressable
            key={tab}
            style={[styles.tab, activeTab === tab && styles.tabActive]}
            onPress={() => setActiveTab(tab)}
          >
            <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
              {tab === 'keys' ? 'API Keys' : 'Webhooks'}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Action Button */}
      <View style={styles.actionBar}>
        <Pressable
          style={[styles.primaryBtn, { backgroundColor: COLORS.accent }]}
          onPress={() => activeTab === 'keys' ? setShowCreateKey(true) : setShowCreateWebhook(true)}
        >
          <Text style={styles.primaryBtnText}>
            {activeTab === 'keys' ? '+ Generate Key' : '+ Add Webhook'}
          </Text>
        </Pressable>
      </View>

      {/* List */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.accent} />
        </View>
      ) : error ? (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={fetchData}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={activeTab === 'keys' ? apiKeys : webhooks}
          keyExtractor={(item: any) => String(item.id)}
          renderItem={activeTab === 'keys' ? renderApiKey : renderWebhook}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>{activeTab === 'keys' ? 'AK' : 'WH'}</Text>
              <Text style={styles.emptyTitle}>
                {activeTab === 'keys' ? 'No API Keys' : 'No Webhooks'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {activeTab === 'keys' ? 'Generate a key for integrations' : 'Add a webhook endpoint'}
              </Text>
            </View>
          }
        />
      )}

      {/* ============ CREATE API KEY MODAL ============ */}
      <Modal visible={showCreateKey} animationType="slide" transparent={false}>
        <SafeAreaView style={styles.container}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ flex: 1 }}
          >
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setShowCreateKey(false)}>
                <Text style={styles.modalClose}>Cancel</Text>
              </Pressable>
              <Text style={styles.modalTitle}>Generate API Key</Text>
              <Pressable onPress={createApiKey} disabled={creatingKey}>
                <Text style={[styles.modalClose, { color: COLORS.accent }]}>
                  {creatingKey ? 'Creating...' : 'Create'}
                </Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.formContent}>
              <Text style={styles.formLabel}>Key Name *</Text>
              <TextInput
                style={styles.formInput}
                value={keyForm.name}
                onChangeText={(v) => setKeyForm((p) => ({ ...p, name: v }))}
                placeholder="e.g. POS Integration, Mobile App"
                placeholderTextColor={COLORS.textSecondary}
              />

              <Text style={styles.formLabel}>Permissions</Text>
              <Text style={styles.formHint}>
                Select which resources this key can access
              </Text>
              <View style={styles.permGrid}>
                {PERMISSION_SCOPES.map((perm) => (
                  <Pressable
                    key={perm}
                    style={[styles.permItem, keyForm.permissions.includes(perm) && styles.permItemActive]}
                    onPress={() => togglePermission(perm)}
                  >
                    <View style={[styles.checkbox, keyForm.permissions.includes(perm) && styles.checkboxActive]}>
                      {keyForm.permissions.includes(perm) && (
                        <Text style={styles.checkmark}>v</Text>
                      )}
                    </View>
                    <Text style={[styles.permItemText, keyForm.permissions.includes(perm) && styles.permItemTextActive]}>
                      {perm}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>

      {/* ============ CREATE WEBHOOK MODAL ============ */}
      <Modal visible={showCreateWebhook} animationType="slide" transparent={false}>
        <SafeAreaView style={styles.container}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ flex: 1 }}
          >
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setShowCreateWebhook(false)}>
                <Text style={styles.modalClose}>Cancel</Text>
              </Pressable>
              <Text style={styles.modalTitle}>Add Webhook</Text>
              <Pressable onPress={createWebhook} disabled={creatingWebhook}>
                <Text style={[styles.modalClose, { color: COLORS.accent }]}>
                  {creatingWebhook ? 'Creating...' : 'Create'}
                </Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={styles.formContent}>
              <Text style={styles.formLabel}>Webhook URL *</Text>
              <TextInput
                style={styles.formInput}
                value={webhookForm.url}
                onChangeText={(v) => setWebhookForm((p) => ({ ...p, url: v }))}
                placeholder="https://example.com/webhook"
                placeholderTextColor={COLORS.textSecondary}
                autoCapitalize="none"
                keyboardType="url"
              />

              <Text style={styles.formLabel}>Events</Text>
              <Text style={styles.formHint}>
                Select which events trigger this webhook
              </Text>
              <View style={styles.permGrid}>
                {WEBHOOK_EVENTS.map((event) => (
                  <Pressable
                    key={event}
                    style={[styles.permItem, webhookForm.events.includes(event) && styles.permItemActive]}
                    onPress={() => toggleEvent(event)}
                  >
                    <View style={[styles.checkbox, webhookForm.events.includes(event) && styles.checkboxActive]}>
                      {webhookForm.events.includes(event) && (
                        <Text style={styles.checkmark}>v</Text>
                      )}
                    </View>
                    <Text style={[styles.permItemText, webhookForm.events.includes(event) && styles.permItemTextActive]}>
                      {event}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  tabBar: {
    flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabActive: { borderBottomWidth: 2, borderBottomColor: COLORS.accent },
  tabText: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '600' },
  tabTextActive: { color: COLORS.accent },
  actionBar: { paddingHorizontal: 12, paddingVertical: 8 },
  primaryBtn: {
    paddingVertical: 12, borderRadius: 10, alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  listContent: { padding: 12, paddingBottom: 40 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  errorText: { color: COLORS.error, fontSize: 14, marginBottom: 12 },
  retryBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  retryBtnText: { color: '#fff', fontWeight: '600' },
  itemCard: {
    backgroundColor: COLORS.card, borderRadius: 12, padding: 14, marginBottom: 10,
    borderWidth: 1, borderColor: COLORS.border,
  },
  itemHeader: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 8 },
  itemName: { color: COLORS.text, fontSize: 15, fontWeight: '700' },
  itemKey: {
    color: COLORS.textSecondary, fontSize: 12, marginTop: 4,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  itemUrl: {
    color: COLORS.text, fontSize: 13, fontWeight: '600',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  statusText: { fontSize: 11, fontWeight: '700' },
  itemMeta: { flexDirection: 'row', gap: 16, marginBottom: 8 },
  itemMetaText: { color: COLORS.textSecondary, fontSize: 11 },
  permissionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  permChip: {
    backgroundColor: COLORS.accent + '22', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4,
  },
  permChipText: { color: COLORS.accent, fontSize: 10, fontWeight: '600' },
  morePerms: { color: COLORS.textSecondary, fontSize: 10, alignSelf: 'center' },
  eventsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  eventChip: {
    backgroundColor: COLORS.warning + '22', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4,
  },
  eventChipText: { color: COLORS.warning, fontSize: 10, fontWeight: '600' },
  actionBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 8, alignSelf: 'flex-start' },
  actionBtnText: { fontSize: 12, fontWeight: '700' },
  webhookActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyIcon: {
    fontSize: 28, fontWeight: '700', color: COLORS.accent,
    backgroundColor: COLORS.accent + '22', width: 56, height: 56,
    borderRadius: 28, textAlign: 'center', lineHeight: 56, marginBottom: 12,
  },
  emptyTitle: { color: COLORS.text, fontSize: 18, fontWeight: '700' },
  emptySubtitle: { color: COLORS.textSecondary, fontSize: 14, marginTop: 4 },
  // Modals
  modalHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  modalClose: { color: COLORS.error, fontSize: 15, fontWeight: '600' },
  modalTitle: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  formContent: { padding: 16, paddingBottom: 40 },
  formLabel: {
    color: COLORS.textSecondary, fontSize: 12, fontWeight: '700',
    textTransform: 'uppercase', marginTop: 16, marginBottom: 6,
  },
  formInput: {
    backgroundColor: COLORS.card, color: COLORS.text, borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 14,
    borderWidth: 1, borderColor: COLORS.border,
  },
  formHint: { color: COLORS.textSecondary, fontSize: 11, marginBottom: 8 },
  permGrid: { gap: 4 },
  permItem: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 10,
    paddingHorizontal: 12, borderRadius: 8,
    backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border,
  },
  permItemActive: { backgroundColor: COLORS.accent + '11', borderColor: COLORS.accent + '44' },
  checkbox: {
    width: 20, height: 20, borderRadius: 4, borderWidth: 2,
    borderColor: COLORS.border, marginRight: 10,
    justifyContent: 'center', alignItems: 'center',
  },
  checkboxActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  checkmark: { color: '#fff', fontSize: 12, fontWeight: '700' },
  permItemText: { color: COLORS.textSecondary, fontSize: 13 },
  permItemTextActive: { color: COLORS.text },
});
