import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  Modal,
  FlatList,
  StyleSheet,
  SafeAreaView,
  RefreshControl,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useApi } from '@/hooks/useApi';
import { useSocketEvent } from '@/hooks/useSocket';
import { OfflineBanner } from '@/components/common/OfflineBanner';
import { useTheme, typography, spacing, radius } from '@/lib/theme';
import { useIsTablet } from '@/lib/useDeviceType';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type TableStatus = 'available' | 'occupied' | 'reserved' | 'blocked' | 'cleaning';

interface Table {
  id: number;
  table_number: string;
  capacity: number;
  status: TableStatus;
  area_id?: number;
  area_name?: string;
  current_order_id?: number;
  current_order_number?: string;
  covers?: number;
  guest_name?: string;
  seated_at?: string;
}

interface Area {
  id: number | string;
  name: string;
}

interface WaitlistEntry {
  id: number;
  name: string;
  party_size: number;
  phone?: string;
  estimated_wait?: number;
  created_at: string;
}

interface Reservation {
  id: number;
  customer_name: string;
  party_size: number;
  time: string;
  table_number?: string;
  status: string;
  phone?: string;
  notes?: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------


const STATUS_LABELS: Record<TableStatus, string> = {
  available: 'Available',
  occupied: 'Occupied',
  reserved: 'Reserved',
  blocked: 'Blocked',
  cleaning: 'Cleaning',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function getTimeSinceSeated(seatedAt?: string): string {
  if (!seatedAt) return '';
  const mins = Math.floor((Date.now() - new Date(seatedAt).getTime()) / 60000);
  if (mins < 1) return 'Just sat';
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

function formatTime(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function TablesScreen() {
  const theme = useTheme();
  const isTablet = useIsTablet();
  const styles = createStyles(theme);

  const STATUS_COLORS: Record<TableStatus, string> = {
    available: theme.success,
    occupied: theme.error,
    reserved: theme.warning,
    blocked: '#555555',
    cleaning: theme.textSecondary,
  };
  const api = useApi();
  const router = useRouter();
  const [tables, setTables] = useState<Table[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [selectedArea, setSelectedArea] = useState<string | number>('all');
  const [selectedTable, setSelectedTable] = useState<Table | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Waitlist & reservations
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [showWaitlist, setShowWaitlist] = useState(false);
  const [showReservations, setShowReservations] = useState(false);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchTables = useCallback(async () => {
    try {
      setError(null);
      const [tablesRes, areasRes] = await Promise.all([
        api.get('/tables'),
        api.get('/areas').catch(() => ({ data: [] })),
      ]);

      if (tablesRes.data && Array.isArray(tablesRes.data)) {
        setTables(tablesRes.data);
      }
      if (areasRes.data && Array.isArray(areasRes.data)) {
        setAreas(areasRes.data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load tables');
    } finally {
      setLoading(false);
    }
  }, [api]);

  const fetchWaitlist = useCallback(async () => {
    try {
      const res = await api.get('/waitlist');
      setWaitlist(res.data || []);
    } catch {
      // Waitlist may not exist
    }
  }, [api]);

  const fetchReservations = useCallback(async () => {
    try {
      const res = await api.get('/reservations?date=today');
      setReservations(res.data || []);
    } catch {
      // Reservations may not exist
    }
  }, [api]);

  useEffect(() => {
    fetchTables();
    fetchWaitlist();
    fetchReservations();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchTables(), fetchWaitlist(), fetchReservations()]);
    setRefreshing(false);
  }, [fetchTables, fetchWaitlist, fetchReservations]);

  // Socket
  useSocketEvent('tables:updated', useCallback(() => fetchTables(), [fetchTables]));

  // --------------------------------------------------
  // Derived data
  // --------------------------------------------------
  const allAreas = useMemo<Area[]>(() => {
    const base: Area[] = [{ id: 'all', name: 'All Areas' }];
    if (areas.length > 0) return [...base, ...areas];
    // Derive from tables
    const uniqueAreas = new Map<number, string>();
    tables.forEach((t) => {
      if (t.area_id && t.area_name) uniqueAreas.set(t.area_id, t.area_name);
    });
    uniqueAreas.forEach((name, id) => base.push({ id, name }));
    return base;
  }, [areas, tables]);

  const filteredTables = useMemo(() => {
    if (selectedArea === 'all') return tables;
    return tables.filter((t) => String(t.area_id) === String(selectedArea));
  }, [tables, selectedArea]);

  const statusCounts = useMemo(() => {
    const counts: Partial<Record<TableStatus, number>> = {};
    tables.forEach((t) => {
      counts[t.status] = (counts[t.status] || 0) + 1;
    });
    return counts;
  }, [tables]);

  // --------------------------------------------------
  // Actions
  // --------------------------------------------------
  const handleTablePress = useCallback((table: Table) => {
    setSelectedTable(table);
  }, []);

  const updateTableStatus = useCallback(
    async (tableId: number, status: string) => {
      try {
        await api.put(`/tables/${tableId}/status`, { status });
        setSelectedTable(null);
        fetchTables();
      } catch (err: any) {
        Alert.alert('Error', err.message || 'Failed to update table');
      }
    },
    [api, fetchTables]
  );

  const handleNewOrder = useCallback(
    (table: Table) => {
      setSelectedTable(null);
      router.push({
        pathname: '/(staff)/pos',
        params: { table_id: String(table.id), table_number: table.table_number },
      });
    },
    [router]
  );

  const handleBlockToggle = useCallback(
    (table: Table) => {
      const newStatus = table.status === 'blocked' ? 'available' : 'blocked';
      Alert.alert(
        newStatus === 'blocked' ? 'Block Table' : 'Unblock Table',
        `${newStatus === 'blocked' ? 'Block' : 'Unblock'} table ${table.table_number}?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Confirm',
            onPress: () => updateTableStatus(table.id, newStatus),
          },
        ]
      );
    },
    [updateTableStatus]
  );

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  if (loading && tables.length === 0) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={styles.loadingText}>Loading tables...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <OfflineBanner />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Tables</Text>
        <View style={styles.headerActions}>
          <Pressable
            style={styles.headerActionBtn}
            onPress={() => setShowWaitlist(!showWaitlist)}
          >
            <Text style={styles.headerActionText}>
              Waitlist {waitlist.length > 0 ? `(${waitlist.length})` : ''}
            </Text>
          </Pressable>
          <Pressable
            style={styles.headerActionBtn}
            onPress={() => setShowReservations(!showReservations)}
          >
            <Text style={styles.headerActionText}>
              Reservations {reservations.length > 0 ? `(${reservations.length})` : ''}
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Status Summary Bar */}
      <View style={styles.statusBar}>
        {(Object.keys(STATUS_COLORS) as TableStatus[]).map((status) => (
          <View key={status} style={styles.statusItem}>
            <View style={[styles.statusDot, { backgroundColor: STATUS_COLORS[status] }]} />
            <Text style={styles.statusLabel}>{STATUS_LABELS[status]}</Text>
            <Text style={styles.statusCount}>{statusCounts[status] || 0}</Text>
          </View>
        ))}
      </View>

      {/* Area tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.areaBar}
        contentContainerStyle={styles.areaContent}
      >
        {allAreas.map((area) => {
          const isActive = String(selectedArea) === String(area.id);
          return (
            <Pressable
              key={String(area.id)}
              style={[styles.areaTab, isActive && styles.areaTabActive]}
              onPress={() => setSelectedArea(area.id)}
            >
              <Text style={[styles.areaText, isActive && styles.areaTextActive]}>
                {area.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Error */}
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={fetchTables}>
            <Text style={styles.errorRetry}>Retry</Text>
          </Pressable>
        </View>
      )}

      {/* Waitlist collapsible */}
      {showWaitlist && (
        <View style={styles.collapsibleSection}>
          <Text style={styles.sectionTitle}>Waitlist</Text>
          {waitlist.length === 0 ? (
            <Text style={styles.emptySection}>No one waiting</Text>
          ) : (
            waitlist.map((entry) => (
              <View key={entry.id} style={styles.waitlistRow}>
                <View>
                  <Text style={styles.waitlistName}>{entry.name}</Text>
                  <Text style={styles.waitlistInfo}>
                    Party of {entry.party_size}
                    {entry.estimated_wait ? ` - ~${entry.estimated_wait}min` : ''}
                  </Text>
                </View>
                {entry.phone && (
                  <Text style={styles.waitlistPhone}>{entry.phone}</Text>
                )}
              </View>
            ))
          )}
        </View>
      )}

      {/* Reservations collapsible */}
      {showReservations && (
        <View style={styles.collapsibleSection}>
          <Text style={styles.sectionTitle}>Today's Reservations</Text>
          {reservations.length === 0 ? (
            <Text style={styles.emptySection}>No reservations today</Text>
          ) : (
            reservations.map((res) => (
              <View key={res.id} style={styles.reservationRow}>
                <View>
                  <Text style={styles.resName}>{res.customer_name}</Text>
                  <Text style={styles.resInfo}>
                    Party of {res.party_size} at {formatTime(res.time)}
                    {res.table_number ? ` - T${res.table_number}` : ''}
                  </Text>
                  {res.notes && <Text style={styles.resNotes}>{res.notes}</Text>}
                </View>
                <View style={[styles.resStatusBadge, {
                  backgroundColor:
                    res.status === 'confirmed' ? theme.success + '22' :
                    res.status === 'seated' ? theme.accent + '22' :
                    theme.warning + '22',
                }]}>
                  <Text style={[styles.resStatusText, {
                    color:
                      res.status === 'confirmed' ? theme.success :
                      res.status === 'seated' ? theme.accent :
                      theme.warning,
                  }]}>
                    {res.status}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>
      )}

      {/* Floor Plan Grid */}
      <ScrollView
        contentContainerStyle={[styles.floorPlan, isTablet && { paddingBottom: 12 }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
        }
      >
        <View style={styles.tableGrid}>
          {filteredTables.map((table) => {
            const statusColor = STATUS_COLORS[table.status] || theme.textSecondary;
            const isOccupied = table.status === 'occupied';
            const isBlocked = table.status === 'blocked';

            return (
              <Pressable
                key={table.id}
                style={({ pressed }) => [
                  styles.tableCell,
                  { borderColor: statusColor },
                  isTablet && { width: '18%' },
                  pressed && !isBlocked && styles.tableCellPressed,
                  isBlocked && { opacity: 0.4 },
                ]}
                onPress={() => handleTablePress(table)}
              >
                <Text style={styles.tableNumber}>T{table.table_number}</Text>
                <View style={[styles.tableIndicator, { backgroundColor: statusColor }]} />
                <Text style={styles.tableCapacity}>{table.capacity} seats</Text>
                {isOccupied && table.covers != null && (
                  <Text style={styles.tableCovers}>{table.covers} covers</Text>
                )}
                {isOccupied && table.seated_at && (
                  <Text style={styles.tableTime}>{getTimeSinceSeated(table.seated_at)}</Text>
                )}
                {table.area_name && selectedArea === 'all' && (
                  <Text style={styles.tableArea}>{table.area_name}</Text>
                )}
              </Pressable>
            );
          })}
        </View>
        {filteredTables.length === 0 && (
          <View style={styles.emptyFloor}>
            <Text style={styles.emptyFloorText}>No tables in this area</Text>
          </View>
        )}
      </ScrollView>

      {/* Table Detail Modal */}
      <Modal
        visible={!!selectedTable}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSelectedTable(null)}
      >
        {selectedTable && (
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Table {selectedTable.table_number}</Text>
              <Pressable onPress={() => setSelectedTable(null)}>
                <Text style={styles.modalClose}>Close</Text>
              </Pressable>
            </View>

            <View style={styles.modalBody}>
              {/* Status */}
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Status</Text>
                <View
                  style={[
                    styles.detailBadge,
                    { backgroundColor: STATUS_COLORS[selectedTable.status] + '22' },
                  ]}
                >
                  <Text style={{ color: STATUS_COLORS[selectedTable.status], fontWeight: '600' }}>
                    {STATUS_LABELS[selectedTable.status]}
                  </Text>
                </View>
              </View>

              {/* Capacity */}
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Capacity</Text>
                <Text style={styles.detailValue}>{selectedTable.capacity} seats</Text>
              </View>

              {/* Covers */}
              {selectedTable.covers != null && selectedTable.status === 'occupied' && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Current Covers</Text>
                  <Text style={styles.detailValue}>{selectedTable.covers}</Text>
                </View>
              )}

              {/* Time seated */}
              {selectedTable.seated_at && selectedTable.status === 'occupied' && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Time Seated</Text>
                  <Text style={styles.detailValue}>
                    {getTimeSinceSeated(selectedTable.seated_at)}
                  </Text>
                </View>
              )}

              {/* Guest name */}
              {selectedTable.guest_name && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Guest</Text>
                  <Text style={styles.detailValue}>{selectedTable.guest_name}</Text>
                </View>
              )}

              {/* Order number */}
              {selectedTable.current_order_number && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Order</Text>
                  <Text style={styles.detailValue}>#{selectedTable.current_order_number}</Text>
                </View>
              )}

              {/* Actions */}
              <View style={styles.modalActions}>
                {selectedTable.status === 'available' && (
                  <>
                    <Pressable
                      style={[styles.actionBtn, { backgroundColor: theme.accent }]}
                      onPress={() => handleNewOrder(selectedTable)}
                    >
                      <Text style={styles.actionBtnText}>New Order</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.actionBtn, { backgroundColor: theme.warning }]}
                      onPress={() => updateTableStatus(selectedTable.id, 'reserved')}
                    >
                      <Text style={styles.actionBtnText}>Reserve</Text>
                    </Pressable>
                  </>
                )}

                {selectedTable.status === 'occupied' && (
                  <>
                    <Pressable
                      style={[styles.actionBtn, { backgroundColor: theme.accent }]}
                      onPress={() => {
                        setSelectedTable(null);
                        if (selectedTable.current_order_id) {
                          router.push('/(staff)/orders');
                        }
                      }}
                    >
                      <Text style={styles.actionBtnText}>View Order</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.actionBtn, { backgroundColor: theme.warning }]}
                      onPress={() => {
                        Alert.alert('Transfer', 'Table transfer coming soon');
                      }}
                    >
                      <Text style={styles.actionBtnText}>Transfer</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.actionBtn, { backgroundColor: theme.textSecondary }]}
                      onPress={() => updateTableStatus(selectedTable.id, 'available')}
                    >
                      <Text style={styles.actionBtnText}>Close Table</Text>
                    </Pressable>
                  </>
                )}

                {selectedTable.status === 'reserved' && (
                  <>
                    <Pressable
                      style={[styles.actionBtn, { backgroundColor: theme.success }]}
                      onPress={() => handleNewOrder(selectedTable)}
                    >
                      <Text style={styles.actionBtnText}>Seat Guest</Text>
                    </Pressable>
                    <Pressable
                      style={[styles.actionBtn, { backgroundColor: theme.textSecondary }]}
                      onPress={() => updateTableStatus(selectedTable.id, 'available')}
                    >
                      <Text style={styles.actionBtnText}>Cancel Reservation</Text>
                    </Pressable>
                  </>
                )}

                {/* Block / Unblock for any status */}
                <Pressable
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: selectedTable.status === 'blocked' ? theme.success : '#555555',
                    },
                  ]}
                  onPress={() => handleBlockToggle(selectedTable)}
                >
                  <Text style={styles.actionBtnText}>
                    {selectedTable.status === 'blocked' ? 'Unblock' : 'Block'}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: theme.textSecondary,
    fontSize: 14,
  },
  // Header
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headerTitle: {
    color: theme.text,
    fontSize: 24,
    fontWeight: 'bold',
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  headerActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  headerActionText: {
    color: theme.textSecondary,
    fontSize: 11,
    fontWeight: '600',
  },
  // Status bar
  statusBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 14,
    marginBottom: 8,
    flexWrap: 'wrap',
  },
  statusItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  statusLabel: {
    color: theme.textSecondary,
    fontSize: 11,
  },
  statusCount: {
    color: theme.text,
    fontSize: 11,
    fontWeight: 'bold',
  },
  // Area tabs
  areaBar: {
    maxHeight: 44,
    marginBottom: 6,
  },
  areaContent: {
    paddingHorizontal: 12,
    gap: 8,
  },
  areaTab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
  },
  areaTabActive: {
    backgroundColor: theme.accent,
    borderColor: theme.accent,
  },
  areaText: {
    color: theme.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  areaTextActive: {
    color: theme.text,
  },
  // Error
  errorBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: theme.error + '22',
    marginHorizontal: 12,
    marginBottom: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  errorText: {
    color: theme.error,
    fontSize: 13,
    flex: 1,
  },
  errorRetry: {
    color: theme.accent,
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 12,
  },
  // Collapsible sections
  collapsibleSection: {
    marginHorizontal: 12,
    marginBottom: 8,
    backgroundColor: theme.surface,
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.border,
  },
  sectionTitle: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 10,
  },
  emptySection: {
    color: theme.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 8,
  },
  // Waitlist
  waitlistRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  waitlistName: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '600',
  },
  waitlistInfo: {
    color: theme.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  waitlistPhone: {
    color: theme.textSecondary,
    fontSize: 12,
  },
  // Reservations
  reservationRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  resName: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '600',
  },
  resInfo: {
    color: theme.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  resNotes: {
    color: theme.warning,
    fontSize: 11,
    fontStyle: 'italic',
    marginTop: 2,
  },
  resStatusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  resStatusText: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'capitalize',
  },
  // Floor plan
  floorPlan: {
    padding: 12,
    paddingBottom: 32,
  },
  tableGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tableCell: {
    width: '23%',
    aspectRatio: 1,
    backgroundColor: theme.surface,
    borderRadius: 12,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 4,
  },
  tableCellPressed: {
    opacity: 0.7,
  },
  tableNumber: {
    color: theme.text,
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 2,
  },
  tableIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginBottom: 3,
  },
  tableCapacity: {
    color: theme.textSecondary,
    fontSize: 9,
  },
  tableCovers: {
    color: theme.text,
    fontSize: 9,
    fontWeight: '600',
    marginTop: 1,
  },
  tableTime: {
    color: theme.warning,
    fontSize: 9,
    fontWeight: '600',
    marginTop: 1,
  },
  tableArea: {
    color: theme.textSecondary,
    fontSize: 8,
    marginTop: 1,
  },
  emptyFloor: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyFloorText: {
    color: theme.textSecondary,
    fontSize: 14,
  },
  // Modal
  modalContainer: {
    flex: 1,
    backgroundColor: theme.background,
    padding: 24,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  modalTitle: {
    color: theme.text,
    fontSize: 24,
    fontWeight: 'bold',
  },
  modalClose: {
    color: theme.accent,
    fontSize: 16,
    fontWeight: '600',
  },
  modalBody: {
    gap: 12,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  detailLabel: {
    color: theme.textSecondary,
    fontSize: 15,
  },
  detailValue: {
    color: theme.text,
    fontSize: 15,
    fontWeight: '600',
  },
  detailBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 8,
  },
  modalActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 20,
  },
  actionBtn: {
    minWidth: '30%',
    flexGrow: 1,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  actionBtnText: {
    color: theme.text,
    fontSize: 14,
    fontWeight: 'bold',
  },
});
