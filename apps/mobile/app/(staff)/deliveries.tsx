import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
  TextInput,
  ScrollView,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApi } from '@/hooks/useApi';
import { useTheme, typography, spacing, radius } from '@/lib/theme';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Delivery {
  id: number;
  order_id: number;
  order_number: string;
  customer_name?: string;
  customer_phone?: string;
  address: string;
  status: 'pending' | 'assigned' | 'picked_up' | 'delivered' | 'cancelled';
  driver_id?: number;
  driver_name?: string;
  estimated_time?: string;
  notes?: string;
  created_at: string;
}

interface DeliveryZone {
  id: number;
  name: string;
  description?: string;
  delivery_fee: number;
  min_order_amount?: number;
  estimated_time?: string;
  is_active?: boolean;
}

interface Driver {
  id: number;
  username: string;
  role: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function DeliveriesScreen() {
  const theme = useTheme();
  const styles = createStyles(theme);

  const STATUS_CONFIG: Record<string, { label: string; color: string; icon: keyof typeof Ionicons.glyphMap }> = {
    pending: { label: 'Pending', color: theme.warning, icon: 'time' },
    assigned: { label: 'Assigned', color: theme.accent, icon: 'person' },
    picked_up: { label: 'Picked Up', color: '#2196f3', icon: 'bicycle' },
    delivered: { label: 'Delivered', color: theme.success, icon: 'checkmark-circle' },
    cancelled: { label: 'Cancelled', color: theme.error, icon: 'close-circle' },
  };
  const api = useApi();

  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'active' | 'zones'>('active');

  // Assign driver modal
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignDelivery, setAssignDelivery] = useState<Delivery | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState<number | null>(null);

  // Add/Edit zone modal
  const [showZoneModal, setShowZoneModal] = useState(false);
  const [editingZone, setEditingZone] = useState<DeliveryZone | null>(null);
  const [zoneForm, setZoneForm] = useState({
    name: '',
    description: '',
    delivery_fee: '',
    min_order_amount: '',
    estimated_time: '',
  });
  const [saving, setSaving] = useState(false);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [delRes, zonesRes, usersRes] = await Promise.all([
        api.get('/deliveries').catch(() => ({ data: [] })),
        api.get('/deliveries/zones').catch(() => ({ data: [] })),
        api.get('/users').catch(() => ({ data: [] })),
      ]);
      setDeliveries(Array.isArray(delRes.data) ? delRes.data : []);
      setZones(Array.isArray(zonesRes.data) ? zonesRes.data : []);
      const users = Array.isArray(usersRes.data) ? usersRes.data : usersRes.data?.users || [];
      setDrivers(users.filter((u: any) => u.is_active));
    } catch (err: any) {
      setError(err.message || 'Failed to load deliveries');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    fetchData();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // --------------------------------------------------
  // Assign driver
  // --------------------------------------------------
  const openAssignModal = (delivery: Delivery) => {
    setAssignDelivery(delivery);
    setSelectedDriverId(delivery.driver_id || null);
    setShowAssignModal(true);
  };

  const handleAssignDriver = async () => {
    if (!assignDelivery || !selectedDriverId) return;
    try {
      await api.put(`/deliveries/${assignDelivery.id}/assign`, { driver_id: selectedDriverId });
      setShowAssignModal(false);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to assign driver');
    }
  };

  // --------------------------------------------------
  // Status update
  // --------------------------------------------------
  const updateStatus = async (delivery: Delivery, newStatus: string) => {
    try {
      await api.put(`/deliveries/${delivery.id}/status`, { status: newStatus });
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to update status');
    }
  };

  // --------------------------------------------------
  // Zone CRUD
  // --------------------------------------------------
  const openAddZone = () => {
    setEditingZone(null);
    setZoneForm({ name: '', description: '', delivery_fee: '', min_order_amount: '', estimated_time: '' });
    setShowZoneModal(true);
  };

  const openEditZone = (zone: DeliveryZone) => {
    setEditingZone(zone);
    setZoneForm({
      name: zone.name,
      description: zone.description || '',
      delivery_fee: String(zone.delivery_fee),
      min_order_amount: zone.min_order_amount ? String(zone.min_order_amount) : '',
      estimated_time: zone.estimated_time || '',
    });
    setShowZoneModal(true);
  };

  const handleSaveZone = async () => {
    if (!zoneForm.name.trim()) {
      Alert.alert('Validation', 'Zone name is required');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: zoneForm.name,
        description: zoneForm.description || null,
        delivery_fee: parseFloat(zoneForm.delivery_fee) || 0,
        min_order_amount: zoneForm.min_order_amount ? parseFloat(zoneForm.min_order_amount) : null,
        estimated_time: zoneForm.estimated_time || null,
      };
      if (editingZone) {
        await api.put(`/deliveries/zones/${editingZone.id}`, payload);
      } else {
        await api.post('/deliveries/zones', payload);
      }
      setShowZoneModal(false);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to save zone');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteZone = (zone: DeliveryZone) => {
    Alert.alert('Delete Zone', `Delete "${zone.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/deliveries/zones/${zone.id}`);
            fetchData();
          } catch (err: any) {
            Alert.alert('Error', err.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text style={styles.loadingText}>Loading deliveries...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Ionicons name="alert-circle" size={48} color={theme.error} />
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.retryBtn} onPress={fetchData}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  const activeDeliveries = deliveries.filter((d) => !['delivered', 'cancelled'].includes(d.status));

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Deliveries</Text>
        {activeTab === 'zones' && (
          <Pressable style={styles.addBtn} onPress={openAddZone}>
            <Ionicons name="add" size={20} color="#fff" />
            <Text style={styles.addBtnText}>Add Zone</Text>
          </Pressable>
        )}
      </View>

      {/* Tabs */}
      <View style={styles.tabRow}>
        <Pressable
          style={[styles.tab, activeTab === 'active' && styles.tabActive]}
          onPress={() => setActiveTab('active')}
        >
          <Text style={[styles.tabText, activeTab === 'active' && styles.tabTextActive]}>
            Active ({activeDeliveries.length})
          </Text>
        </Pressable>
        <Pressable
          style={[styles.tab, activeTab === 'zones' && styles.tabActive]}
          onPress={() => setActiveTab('zones')}
        >
          <Text style={[styles.tabText, activeTab === 'zones' && styles.tabTextActive]}>
            Zones ({zones.length})
          </Text>
        </Pressable>
      </View>

      {activeTab === 'active' ? (
        <FlatList
          data={activeDeliveries}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="bicycle" size={48} color={theme.textSecondary} />
              <Text style={styles.emptyText}>No active deliveries</Text>
            </View>
          }
          renderItem={({ item }) => {
            const statusConf = STATUS_CONFIG[item.status] || STATUS_CONFIG.pending;
            const nextStatus =
              item.status === 'pending' ? 'assigned' :
              item.status === 'assigned' ? 'picked_up' :
              item.status === 'picked_up' ? 'delivered' : null;

            return (
              <View style={styles.deliveryCard}>
                <View style={styles.deliveryHeader}>
                  <View style={styles.deliveryOrderInfo}>
                    <Text style={styles.deliveryOrderNum}>#{item.order_number}</Text>
                    {item.customer_name && (
                      <Text style={styles.deliveryCustomer}>{item.customer_name}</Text>
                    )}
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: statusConf.color + '22' }]}>
                    <Ionicons name={statusConf.icon} size={12} color={statusConf.color} />
                    <Text style={[styles.statusText, { color: statusConf.color }]}>
                      {statusConf.label}
                    </Text>
                  </View>
                </View>

                <View style={styles.deliveryAddress}>
                  <Ionicons name="location" size={16} color={theme.textSecondary} />
                  <Text style={styles.deliveryAddressText}>{item.address}</Text>
                </View>

                {item.driver_name && (
                  <View style={styles.driverRow}>
                    <Ionicons name="person" size={14} color={theme.accent} />
                    <Text style={styles.driverName}>{item.driver_name}</Text>
                  </View>
                )}

                {item.estimated_time && (
                  <View style={styles.driverRow}>
                    <Ionicons name="time" size={14} color={theme.textSecondary} />
                    <Text style={styles.driverName}>ETA: {item.estimated_time}</Text>
                  </View>
                )}

                <View style={styles.deliveryActions}>
                  <Pressable
                    style={[styles.deliveryActionBtn, { backgroundColor: theme.accent + '22' }]}
                    onPress={() => openAssignModal(item)}
                  >
                    <Ionicons name="person-add" size={14} color={theme.accent} />
                    <Text style={[styles.deliveryActionText, { color: theme.accent }]}>
                      {item.driver_id ? 'Reassign' : 'Assign'}
                    </Text>
                  </Pressable>

                  {nextStatus && (
                    <Pressable
                      style={[styles.deliveryActionBtn, { backgroundColor: theme.success + '22' }]}
                      onPress={() => updateStatus(item, nextStatus)}
                    >
                      <Ionicons name="arrow-forward" size={14} color={theme.success} />
                      <Text style={[styles.deliveryActionText, { color: theme.success }]}>
                        {nextStatus === 'assigned' ? 'Assign' :
                         nextStatus === 'picked_up' ? 'Picked Up' :
                         'Delivered'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          }}
        />
      ) : (
        <FlatList
          data={zones}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
          }
          ListHeaderComponent={
            <View style={styles.mapPlaceholder}>
              <Ionicons name="map" size={36} color={theme.textSecondary} />
              <Text style={styles.mapPlaceholderText}>Zone Map View</Text>
              <Text style={styles.mapPlaceholderSub}>Visual zone map coming soon</Text>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="map" size={48} color={theme.textSecondary} />
              <Text style={styles.emptyText}>No delivery zones. Add zones to manage delivery areas.</Text>
            </View>
          }
          renderItem={({ item: zone }) => (
            <View style={styles.zoneCard}>
              <View style={styles.zoneHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.zoneName}>{zone.name}</Text>
                  {zone.description && (
                    <Text style={styles.zoneDesc}>{zone.description}</Text>
                  )}
                </View>
                <View style={styles.zoneActions}>
                  <Pressable onPress={() => openEditZone(zone)}>
                    <Ionicons name="pencil" size={16} color={theme.accent} />
                  </Pressable>
                  <Pressable onPress={() => handleDeleteZone(zone)}>
                    <Ionicons name="trash" size={16} color={theme.error} />
                  </Pressable>
                </View>
              </View>
              <View style={styles.zoneStats}>
                <View style={styles.zoneStat}>
                  <Text style={styles.zoneStatLabel}>Fee</Text>
                  <Text style={styles.zoneStatValue}>${zone.delivery_fee.toFixed(2)}</Text>
                </View>
                <View style={styles.zoneStat}>
                  <Text style={styles.zoneStatLabel}>Min Order</Text>
                  <Text style={styles.zoneStatValue}>
                    {zone.min_order_amount ? `$${zone.min_order_amount.toFixed(2)}` : '-'}
                  </Text>
                </View>
                <View style={styles.zoneStat}>
                  <Text style={styles.zoneStatLabel}>Est. Time</Text>
                  <Text style={styles.zoneStatValue}>{zone.estimated_time || '-'}</Text>
                </View>
              </View>
            </View>
          )}
        />
      )}

      {/* Assign Driver Modal */}
      <Modal visible={showAssignModal} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: 500 }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Assign Driver</Text>
              <Pressable onPress={() => setShowAssignModal(false)}>
                <Ionicons name="close" size={24} color={theme.text} />
              </Pressable>
            </View>
            <FlatList
              data={drivers}
              keyExtractor={(item) => String(item.id)}
              contentContainerStyle={{ padding: 16 }}
              renderItem={({ item }) => (
                <Pressable
                  style={[
                    styles.driverOption,
                    selectedDriverId === item.id && styles.driverOptionActive,
                  ]}
                  onPress={() => setSelectedDriverId(item.id)}
                >
                  <View style={[styles.driverDot, { borderColor: selectedDriverId === item.id ? theme.accent : theme.border }]}>
                    {selectedDriverId === item.id && (
                      <View style={styles.driverDotInner} />
                    )}
                  </View>
                  <View>
                    <Text style={styles.driverOptionName}>{item.username}</Text>
                    <Text style={styles.driverOptionRole}>{item.role}</Text>
                  </View>
                </Pressable>
              )}
              ListEmptyComponent={
                <Text style={styles.emptyText}>No available staff</Text>
              }
            />
            <View style={styles.modalFooter}>
              <Pressable style={[styles.footerBtn, styles.cancelBtn]} onPress={() => setShowAssignModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn, !selectedDriverId && { opacity: 0.5 }]}
                onPress={handleAssignDriver}
                disabled={!selectedDriverId}
              >
                <Text style={styles.saveBtnText}>Assign</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Zone Modal */}
      <Modal visible={showZoneModal} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingZone ? 'Edit Zone' : 'Add Delivery Zone'}
              </Text>
              <Pressable onPress={() => setShowZoneModal(false)}>
                <Ionicons name="close" size={24} color={theme.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Zone Name *</Text>
              <TextInput
                style={styles.input}
                value={zoneForm.name}
                onChangeText={(v) => setZoneForm({ ...zoneForm, name: v })}
                placeholder="e.g. Downtown"
                placeholderTextColor={theme.textSecondary}
              />

              <Text style={styles.fieldLabel}>Description</Text>
              <TextInput
                style={styles.input}
                value={zoneForm.description}
                onChangeText={(v) => setZoneForm({ ...zoneForm, description: v })}
                placeholder="Zone description"
                placeholderTextColor={theme.textSecondary}
              />

              <Text style={styles.fieldLabel}>Delivery Fee ($)</Text>
              <TextInput
                style={styles.input}
                value={zoneForm.delivery_fee}
                onChangeText={(v) => setZoneForm({ ...zoneForm, delivery_fee: v })}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor={theme.textSecondary}
              />

              <Text style={styles.fieldLabel}>Minimum Order ($)</Text>
              <TextInput
                style={styles.input}
                value={zoneForm.min_order_amount}
                onChangeText={(v) => setZoneForm({ ...zoneForm, min_order_amount: v })}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor={theme.textSecondary}
              />

              <Text style={styles.fieldLabel}>Estimated Delivery Time</Text>
              <TextInput
                style={styles.input}
                value={zoneForm.estimated_time}
                onChangeText={(v) => setZoneForm({ ...zoneForm, estimated_time: v })}
                placeholder="e.g. 30-45 min"
                placeholderTextColor={theme.textSecondary}
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable style={[styles.footerBtn, styles.cancelBtn]} onPress={() => setShowZoneModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={handleSaveZone}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>{editingZone ? 'Update' : 'Add Zone'}</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  centered: { flex: 1, backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center', padding: 20 },
  loadingText: { color: theme.textSecondary, marginTop: 12, fontSize: 14 },
  errorText: { color: theme.error, marginTop: 12, fontSize: 14, textAlign: 'center' },
  retryBtn: { marginTop: 16, paddingHorizontal: 24, paddingVertical: 10, backgroundColor: theme.accent, borderRadius: 8 },
  retryText: { color: '#fff', fontWeight: '600' },

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  headerTitle: { fontSize: 22, fontWeight: '700', color: theme.text },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: theme.accent, borderRadius: 8 },
  addBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },

  tabRow: { flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 10, gap: 8 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, alignItems: 'center' },
  tabActive: { backgroundColor: theme.accent + '33', borderColor: theme.accent },
  tabText: { color: theme.textSecondary, fontSize: 13, fontWeight: '500' },
  tabTextActive: { color: theme.accent },

  listContent: { paddingHorizontal: 16, paddingBottom: 40 },

  // Delivery card
  deliveryCard: { backgroundColor: theme.surface, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: theme.border },
  deliveryHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 },
  deliveryOrderInfo: {},
  deliveryOrderNum: { color: theme.text, fontSize: 16, fontWeight: '700' },
  deliveryCustomer: { color: theme.textSecondary, fontSize: 13, marginTop: 2 },
  statusBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  statusText: { fontSize: 12, fontWeight: '600' },
  deliveryAddress: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginBottom: 8 },
  deliveryAddressText: { color: theme.textSecondary, fontSize: 13, flex: 1 },
  driverRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  driverName: { color: theme.textSecondary, fontSize: 13 },
  deliveryActions: { flexDirection: 'row', gap: 8, marginTop: 8, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10 },
  deliveryActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  deliveryActionText: { fontSize: 12, fontWeight: '600' },

  // Zone card
  zoneCard: { backgroundColor: theme.surface, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: theme.border },
  zoneHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  zoneName: { color: theme.text, fontSize: 16, fontWeight: '600' },
  zoneDesc: { color: theme.textSecondary, fontSize: 13, marginTop: 2 },
  zoneActions: { flexDirection: 'row', gap: 12 },
  zoneStats: { flexDirection: 'row', gap: 10 },
  zoneStat: { flex: 1, backgroundColor: theme.background, borderRadius: 8, padding: 10, alignItems: 'center' },
  zoneStatLabel: { color: theme.textSecondary, fontSize: 10 },
  zoneStatValue: { color: theme.text, fontSize: 14, fontWeight: '600', marginTop: 2 },

  mapPlaceholder: { backgroundColor: theme.surface, borderRadius: 12, padding: 30, alignItems: 'center', marginBottom: 14, borderWidth: 1, borderColor: theme.border, borderStyle: 'dashed' },
  mapPlaceholderText: { color: theme.textSecondary, fontSize: 15, fontWeight: '600', marginTop: 8 },
  mapPlaceholderSub: { color: theme.textSecondary, fontSize: 12, marginTop: 4 },

  emptyState: { alignItems: 'center', paddingVertical: 40 },
  emptyText: { color: theme.textSecondary, fontSize: 14, marginTop: 12, textAlign: 'center' },

  // Driver option
  driverOption: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 10, borderWidth: 1, borderColor: theme.border, marginBottom: 8 },
  driverOptionActive: { backgroundColor: theme.accent + '22', borderColor: theme.accent },
  driverDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, justifyContent: 'center', alignItems: 'center' },
  driverDotInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.accent },
  driverOptionName: { color: theme.text, fontSize: 15, fontWeight: '500' },
  driverOptionRole: { color: theme.textSecondary, fontSize: 12 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: theme.border },
  modalTitle: { fontSize: 18, fontWeight: '700', color: theme.text },
  modalBody: { padding: 16 },
  modalFooter: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: theme.border },
  footerBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  cancelBtn: { backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border },
  cancelBtnText: { color: theme.textSecondary, fontWeight: '600' },
  saveBtn: { backgroundColor: theme.accent },
  saveBtnText: { color: '#fff', fontWeight: '600' },
  fieldLabel: { color: theme.textSecondary, fontSize: 13, fontWeight: '500', marginBottom: 6, marginTop: 12 },
  input: { backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: theme.text, fontSize: 15 },
});
