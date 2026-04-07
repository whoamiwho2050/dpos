import React, { useState, useEffect, useCallback, useMemo } from 'react';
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
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApi } from '@/hooks/useApi';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface ScheduleEntry {
  id: number;
  user_id: number;
  username: string;
  role?: string;
  shift_date: string;
  start_time: string;
  end_time: string;
  break_minutes?: number;
  status?: string;
  notes?: string;
  clock_in?: string;
  clock_out?: string;
}

interface StaffMember {
  id: number;
  username: string;
  role: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e',
  card: '#16213e',
  cardLight: '#1e2a47',
  accent: '#6c63ff',
  text: '#ffffff',
  textSecondary: '#8888aa',
  success: '#00c853',
  warning: '#ffa726',
  error: '#ef5350',
  border: '#2d2d44',
};

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const ROLE_COLORS: Record<string, string> = {
  admin: '#ef5350',
  manager: '#ffa726',
  cashier: '#6c63ff',
  kitchen: '#00c853',
};

function getWeekStart(date: Date): string {
  const d = new Date(date);
  d.setDate(d.getDate() - d.getDay());
  return d.toISOString().split('T')[0];
}

function getWeekDays(weekStartStr: string): Date[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStartStr);
    d.setDate(d.getDate() + i);
    return d;
  });
}

function formatDateStr(d: Date): string {
  return d.toISOString().split('T')[0];
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function SchedulingScreen() {
  const api = useApi();
  const router = useRouter();

  const [weekStart, setWeekStart] = useState(() => getWeekStart(new Date()));
  const [schedules, setSchedules] = useState<ScheduleEntry[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<number>(new Date().getDay());
  const [viewMode, setViewMode] = useState<'week' | 'day'>('week');
  const [laborCost, setLaborCost] = useState<any>(null);

  // Add/Edit shift modal
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [editingShift, setEditingShift] = useState<ScheduleEntry | null>(null);
  const [shiftForm, setShiftForm] = useState({
    user_id: '',
    shift_date: '',
    start_time: '09:00',
    end_time: '17:00',
    break_minutes: '30',
    role: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);

  // Availability view
  const [showAvailability, setShowAvailability] = useState(false);

  const weekDays = useMemo(() => getWeekDays(weekStart), [weekStart]);
  const weekEnd = useMemo(() => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + 6);
    return d.toISOString().split('T')[0];
  }, [weekStart]);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [schedRes, usersRes] = await Promise.all([
        api.get(`/scheduling?startDate=${weekStart}&endDate=${weekEnd}`),
        api.get('/users'),
      ]);
      setSchedules(Array.isArray(schedRes.data) ? schedRes.data : []);
      const users = Array.isArray(usersRes.data) ? usersRes.data : usersRes.data?.users || [];
      setStaffList(users);

      try {
        const lcRes = await api.get(`/scheduling/labor-cost?startDate=${weekStart}&endDate=${weekEnd}`);
        setLaborCost(lcRes.data);
      } catch {
        setLaborCost(null);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load schedules');
    } finally {
      setLoading(false);
    }
  }, [api, weekStart, weekEnd]);

  useEffect(() => {
    setLoading(true);
    fetchData();
  }, [weekStart]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // --------------------------------------------------
  // Navigation
  // --------------------------------------------------
  const navigateWeek = (dir: number) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + dir * 7);
    setWeekStart(d.toISOString().split('T')[0]);
  };

  // --------------------------------------------------
  // Schedules per day
  // --------------------------------------------------
  const getSchedulesForDay = useCallback(
    (date: Date) => {
      const dateStr = formatDateStr(date);
      return schedules.filter((s) => s.shift_date === dateStr);
    },
    [schedules]
  );

  // --------------------------------------------------
  // Add / Edit shift
  // --------------------------------------------------
  const openAddShift = (dateStr?: string) => {
    setEditingShift(null);
    setShiftForm({
      user_id: '',
      shift_date: dateStr || formatDateStr(weekDays[selectedDay]),
      start_time: '09:00',
      end_time: '17:00',
      break_minutes: '30',
      role: '',
      notes: '',
    });
    setShowShiftModal(true);
  };

  const openEditShift = (shift: ScheduleEntry) => {
    setEditingShift(shift);
    setShiftForm({
      user_id: String(shift.user_id),
      shift_date: shift.shift_date,
      start_time: shift.start_time,
      end_time: shift.end_time,
      break_minutes: String(shift.break_minutes || 0),
      role: shift.role || '',
      notes: shift.notes || '',
    });
    setShowShiftModal(true);
  };

  const handleSaveShift = async () => {
    if (!shiftForm.user_id || !shiftForm.shift_date) {
      Alert.alert('Validation', 'Select an employee and date');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        user_id: parseInt(shiftForm.user_id),
        shift_date: shiftForm.shift_date,
        start_time: shiftForm.start_time,
        end_time: shiftForm.end_time,
        break_minutes: parseInt(shiftForm.break_minutes) || 0,
        role: shiftForm.role || undefined,
        notes: shiftForm.notes || undefined,
      };
      if (editingShift) {
        await api.put(`/scheduling/${editingShift.id}`, payload);
      } else {
        await api.post('/scheduling', payload);
      }
      setShowShiftModal(false);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to save shift');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteShift = (shift: ScheduleEntry) => {
    Alert.alert('Delete Shift', `Remove ${shift.username}'s shift?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/scheduling/${shift.id}`);
            fetchData();
          } catch (err: any) {
            Alert.alert('Error', err.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  // --------------------------------------------------
  // Copy previous week
  // --------------------------------------------------
  const copyPreviousWeek = async () => {
    Alert.alert(
      'Copy Schedule',
      'Copy last week\'s schedule to this week? Existing shifts will not be affected.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Copy',
          onPress: async () => {
            try {
              const prevStart = new Date(weekStart);
              prevStart.setDate(prevStart.getDate() - 7);
              const prevEnd = new Date(prevStart);
              prevEnd.setDate(prevEnd.getDate() + 6);

              const res = await api.get(
                `/scheduling?startDate=${prevStart.toISOString().split('T')[0]}&endDate=${prevEnd.toISOString().split('T')[0]}`
              );
              const prevSchedules = Array.isArray(res.data) ? res.data : [];

              for (const sched of prevSchedules) {
                const oldDate = new Date(sched.shift_date);
                const newDate = new Date(oldDate);
                newDate.setDate(newDate.getDate() + 7);

                await api.post('/scheduling', {
                  user_id: sched.user_id,
                  shift_date: newDate.toISOString().split('T')[0],
                  start_time: sched.start_time,
                  end_time: sched.end_time,
                  break_minutes: sched.break_minutes,
                  role: sched.role,
                  notes: sched.notes,
                });
              }
              fetchData();
            } catch (err: any) {
              Alert.alert('Error', err.response?.data?.error || 'Failed to copy schedule');
            }
          },
        },
      ]
    );
  };

  // --------------------------------------------------
  // Clock in/out
  // --------------------------------------------------
  const handleClockIn = async (shift: ScheduleEntry) => {
    try {
      await api.put(`/scheduling/${shift.id}/clock-in`, {});
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Clock in failed');
    }
  };

  const handleClockOut = async (shift: ScheduleEntry) => {
    try {
      await api.put(`/scheduling/${shift.id}/clock-out`, {});
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Clock out failed');
    }
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={COLORS.accent} />
        <Text style={styles.loadingText}>Loading schedule...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Ionicons name="alert-circle" size={48} color={COLORS.error} />
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.retryBtn} onPress={fetchData}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  const selectedDaySchedules = getSchedulesForDay(weekDays[selectedDay]);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={COLORS.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Schedule</Text>
        <Pressable style={styles.copyBtn} onPress={copyPreviousWeek}>
          <Ionicons name="copy" size={16} color={COLORS.accent} />
          <Text style={styles.copyBtnText}>Copy Week</Text>
        </Pressable>
        <Pressable style={styles.addBtn} onPress={() => openAddShift()}>
          <Ionicons name="add" size={20} color="#fff" />
        </Pressable>
      </View>

      {/* Week Navigation */}
      <View style={styles.weekNav}>
        <Pressable style={styles.navArrow} onPress={() => navigateWeek(-1)}>
          <Ionicons name="chevron-back" size={22} color={COLORS.text} />
        </Pressable>
        <Text style={styles.weekLabel}>
          {new Date(weekStart).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
          {' - '}
          {new Date(weekEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
        </Text>
        <Pressable style={styles.navArrow} onPress={() => navigateWeek(1)}>
          <Ionicons name="chevron-forward" size={22} color={COLORS.text} />
        </Pressable>
      </View>

      {/* Labor Cost Summary */}
      {laborCost && (
        <View style={styles.laborRow}>
          <View style={styles.laborCard}>
            <Text style={styles.laborValue}>{laborCost.total_hours?.toFixed(1) || 0}h</Text>
            <Text style={styles.laborLabel}>Hours</Text>
          </View>
          <View style={styles.laborCard}>
            <Text style={[styles.laborValue, { color: COLORS.success }]}>
              ${laborCost.total_cost?.toFixed(0) || 0}
            </Text>
            <Text style={styles.laborLabel}>Cost</Text>
          </View>
          <View style={styles.laborCard}>
            <Text style={styles.laborValue}>{schedules.length}</Text>
            <Text style={styles.laborLabel}>Shifts</Text>
          </View>
          <View style={styles.laborCard}>
            <Text style={styles.laborValue}>
              {new Set(schedules.map((s) => s.user_id)).size}
            </Text>
            <Text style={styles.laborLabel}>Staff</Text>
          </View>
        </View>
      )}

      {/* Day Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dayTabsRow}>
        {weekDays.map((day, i) => {
          const isToday = day.toDateString() === new Date().toDateString();
          const isSelected = selectedDay === i;
          const daySchedules = getSchedulesForDay(day);
          return (
            <Pressable
              key={i}
              style={[
                styles.dayTab,
                isSelected && styles.dayTabSelected,
                isToday && !isSelected && styles.dayTabToday,
              ]}
              onPress={() => setSelectedDay(i)}
            >
              <Text style={[styles.dayTabName, isSelected && styles.dayTabNameSelected]}>
                {DAY_NAMES[day.getDay()]}
              </Text>
              <Text style={[styles.dayTabDate, isSelected && styles.dayTabDateSelected]}>
                {day.getDate()}
              </Text>
              {daySchedules.length > 0 && (
                <View style={[styles.dayTabDot, isSelected && styles.dayTabDotSelected]} />
              )}
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Day Schedule */}
      <FlatList
        data={selectedDaySchedules}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
        }
        ListHeaderComponent={
          <View style={styles.dayHeader}>
            <Text style={styles.dayHeaderText}>
              {weekDays[selectedDay].toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              })}
            </Text>
            <Text style={styles.dayHeaderCount}>
              {selectedDaySchedules.length} shift{selectedDaySchedules.length !== 1 ? 's' : ''}
            </Text>
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyDay}>
            <Ionicons name="calendar-outline" size={40} color={COLORS.textSecondary} />
            <Text style={styles.emptyDayText}>No shifts scheduled</Text>
            <Pressable
              style={styles.emptyAddBtn}
              onPress={() => openAddShift(formatDateStr(weekDays[selectedDay]))}
            >
              <Ionicons name="add" size={18} color={COLORS.accent} />
              <Text style={styles.emptyAddText}>Add Shift</Text>
            </Pressable>
          </View>
        }
        renderItem={({ item }) => {
          const roleColor = ROLE_COLORS[item.role || ''] || COLORS.accent;
          return (
            <View style={styles.shiftCard}>
              <View style={[styles.shiftColorBar, { backgroundColor: roleColor }]} />
              <View style={styles.shiftBody}>
                <View style={styles.shiftTop}>
                  <View>
                    <Text style={styles.shiftName}>{item.username}</Text>
                    {item.role && (
                      <Text style={[styles.shiftRole, { color: roleColor }]}>
                        {item.role.charAt(0).toUpperCase() + item.role.slice(1)}
                      </Text>
                    )}
                  </View>
                  <View style={styles.shiftTimeBox}>
                    <Ionicons name="time" size={14} color={COLORS.textSecondary} />
                    <Text style={styles.shiftTime}>
                      {item.start_time} - {item.end_time}
                    </Text>
                  </View>
                </View>

                {item.status && (
                  <View
                    style={[
                      styles.shiftStatusBadge,
                      {
                        backgroundColor:
                          item.status === 'completed'
                            ? COLORS.success + '22'
                            : item.status === 'in_progress'
                            ? COLORS.accent + '22'
                            : COLORS.textSecondary + '22',
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color:
                          item.status === 'completed'
                            ? COLORS.success
                            : item.status === 'in_progress'
                            ? COLORS.accent
                            : COLORS.textSecondary,
                        fontSize: 11,
                        fontWeight: '600',
                      }}
                    >
                      {item.status.replace('_', ' ')}
                    </Text>
                  </View>
                )}

                {item.notes && (
                  <Text style={styles.shiftNotes}>{item.notes}</Text>
                )}

                <View style={styles.shiftActions}>
                  {!item.clock_in ? (
                    <Pressable
                      style={[styles.clockBtn, { backgroundColor: COLORS.success + '22' }]}
                      onPress={() => handleClockIn(item)}
                    >
                      <Ionicons name="log-in" size={14} color={COLORS.success} />
                      <Text style={[styles.clockBtnText, { color: COLORS.success }]}>Clock In</Text>
                    </Pressable>
                  ) : !item.clock_out ? (
                    <Pressable
                      style={[styles.clockBtn, { backgroundColor: COLORS.warning + '22' }]}
                      onPress={() => handleClockOut(item)}
                    >
                      <Ionicons name="log-out" size={14} color={COLORS.warning} />
                      <Text style={[styles.clockBtnText, { color: COLORS.warning }]}>Clock Out</Text>
                    </Pressable>
                  ) : (
                    <View style={[styles.clockBtn, { backgroundColor: COLORS.textSecondary + '11' }]}>
                      <Ionicons name="checkmark" size={14} color={COLORS.textSecondary} />
                      <Text style={[styles.clockBtnText, { color: COLORS.textSecondary }]}>Done</Text>
                    </View>
                  )}
                  <Pressable
                    style={styles.shiftActionBtn}
                    onPress={() => openEditShift(item)}
                  >
                    <Ionicons name="pencil" size={14} color={COLORS.accent} />
                  </Pressable>
                  <Pressable
                    style={styles.shiftActionBtn}
                    onPress={() => handleDeleteShift(item)}
                  >
                    <Ionicons name="trash" size={14} color={COLORS.error} />
                  </Pressable>
                </View>
              </View>
            </View>
          );
        }}
        ListFooterComponent={
          selectedDaySchedules.length > 0 ? (
            <Pressable
              style={styles.addShiftFooter}
              onPress={() => openAddShift(formatDateStr(weekDays[selectedDay]))}
            >
              <Ionicons name="add-circle" size={18} color={COLORS.accent} />
              <Text style={styles.addShiftFooterText}>Add Another Shift</Text>
            </Pressable>
          ) : null
        }
      />

      {/* Availability toggle */}
      {showAvailability && (
        <View style={styles.availabilityPanel}>
          <Text style={styles.availabilityTitle}>Staff Availability</Text>
          {staffList.map((s) => {
            const hasShift = selectedDaySchedules.some((sc) => sc.user_id === s.id);
            return (
              <View key={s.id} style={styles.availRow}>
                <Text style={styles.availName}>{s.username}</Text>
                <View
                  style={[
                    styles.availBadge,
                    { backgroundColor: hasShift ? COLORS.warning + '22' : COLORS.success + '22' },
                  ]}
                >
                  <Text
                    style={{
                      color: hasShift ? COLORS.warning : COLORS.success,
                      fontSize: 11,
                      fontWeight: '600',
                    }}
                  >
                    {hasShift ? 'Scheduled' : 'Available'}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* Add/Edit Shift Modal */}
      <Modal visible={showShiftModal} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingShift ? 'Edit Shift' : 'Add Shift'}
              </Text>
              <Pressable onPress={() => setShowShiftModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Employee *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                {staffList.map((s) => (
                  <Pressable
                    key={s.id}
                    style={[
                      styles.staffPickerChip,
                      shiftForm.user_id === String(s.id) && styles.staffPickerChipActive,
                    ]}
                    onPress={() => setShiftForm({ ...shiftForm, user_id: String(s.id), role: s.role })}
                  >
                    <Text
                      style={[
                        styles.staffPickerText,
                        shiftForm.user_id === String(s.id) && styles.staffPickerTextActive,
                      ]}
                    >
                      {s.username}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Text style={styles.fieldLabel}>Date *</Text>
              <TextInput
                style={styles.input}
                value={shiftForm.shift_date}
                onChangeText={(v) => setShiftForm({ ...shiftForm, shift_date: v })}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={COLORS.textSecondary}
              />

              <View style={styles.timeRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Start Time</Text>
                  <TextInput
                    style={styles.input}
                    value={shiftForm.start_time}
                    onChangeText={(v) => setShiftForm({ ...shiftForm, start_time: v })}
                    placeholder="HH:MM"
                    placeholderTextColor={COLORS.textSecondary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>End Time</Text>
                  <TextInput
                    style={styles.input}
                    value={shiftForm.end_time}
                    onChangeText={(v) => setShiftForm({ ...shiftForm, end_time: v })}
                    placeholder="HH:MM"
                    placeholderTextColor={COLORS.textSecondary}
                  />
                </View>
              </View>

              <Text style={styles.fieldLabel}>Break (minutes)</Text>
              <TextInput
                style={styles.input}
                value={shiftForm.break_minutes}
                onChangeText={(v) => setShiftForm({ ...shiftForm, break_minutes: v })}
                keyboardType="numeric"
                placeholderTextColor={COLORS.textSecondary}
              />

              <Text style={styles.fieldLabel}>Notes</Text>
              <TextInput
                style={[styles.input, { minHeight: 60 }]}
                value={shiftForm.notes}
                onChangeText={(v) => setShiftForm({ ...shiftForm, notes: v })}
                placeholder="Optional notes"
                placeholderTextColor={COLORS.textSecondary}
                multiline
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowShiftModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={handleSaveShift}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>
                    {editingShift ? 'Update' : 'Add Shift'}
                  </Text>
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
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  centered: { flex: 1, backgroundColor: COLORS.background, justifyContent: 'center', alignItems: 'center', padding: 20 },
  loadingText: { color: COLORS.textSecondary, marginTop: 12, fontSize: 14 },
  errorText: { color: COLORS.error, marginTop: 12, fontSize: 14, textAlign: 'center' },
  retryBtn: { marginTop: 16, paddingHorizontal: 24, paddingVertical: 10, backgroundColor: COLORS.accent, borderRadius: 8 },
  retryText: { color: '#fff', fontWeight: '600' },

  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, gap: 8 },
  backBtn: { padding: 4 },
  headerTitle: { flex: 1, fontSize: 20, fontWeight: '700', color: COLORS.text },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: COLORS.card, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border },
  copyBtnText: { color: COLORS.accent, fontSize: 12, fontWeight: '600' },
  addBtn: { padding: 8, backgroundColor: COLORS.accent, borderRadius: 8 },

  weekNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 },
  navArrow: { padding: 8, backgroundColor: COLORS.card, borderRadius: 8 },
  weekLabel: { color: COLORS.text, fontSize: 15, fontWeight: '600' },

  laborRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
  laborCard: { flex: 1, backgroundColor: COLORS.card, borderRadius: 10, padding: 10, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  laborValue: { color: COLORS.accent, fontSize: 16, fontWeight: '700' },
  laborLabel: { color: COLORS.textSecondary, fontSize: 10, marginTop: 2 },

  dayTabsRow: { paddingHorizontal: 12, paddingBottom: 8, maxHeight: 80 },
  dayTab: { alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, marginHorizontal: 4, borderRadius: 12, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border, minWidth: 52 },
  dayTabSelected: { backgroundColor: COLORS.accent + '33', borderColor: COLORS.accent },
  dayTabToday: { borderColor: COLORS.warning },
  dayTabName: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '600' },
  dayTabNameSelected: { color: COLORS.accent },
  dayTabDate: { color: COLORS.text, fontSize: 18, fontWeight: '700', marginTop: 2 },
  dayTabDateSelected: { color: COLORS.accent },
  dayTabDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: COLORS.textSecondary, marginTop: 4 },
  dayTabDotSelected: { backgroundColor: COLORS.accent },

  listContent: { paddingHorizontal: 16, paddingBottom: 40 },

  dayHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, marginTop: 4 },
  dayHeaderText: { color: COLORS.text, fontSize: 15, fontWeight: '600' },
  dayHeaderCount: { color: COLORS.textSecondary, fontSize: 13 },

  emptyDay: { alignItems: 'center', paddingVertical: 40 },
  emptyDayText: { color: COLORS.textSecondary, fontSize: 14, marginTop: 8 },
  emptyAddBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: COLORS.accent + '22', borderRadius: 8 },
  emptyAddText: { color: COLORS.accent, fontSize: 14, fontWeight: '500' },

  shiftCard: { flexDirection: 'row', backgroundColor: COLORS.card, borderRadius: 12, marginBottom: 8, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.border },
  shiftColorBar: { width: 4 },
  shiftBody: { flex: 1, padding: 12 },
  shiftTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  shiftName: { color: COLORS.text, fontSize: 15, fontWeight: '600' },
  shiftRole: { fontSize: 12, marginTop: 2 },
  shiftTimeBox: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  shiftTime: { color: COLORS.textSecondary, fontSize: 13 },
  shiftStatusBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, marginTop: 6 },
  shiftNotes: { color: COLORS.textSecondary, fontSize: 12, marginTop: 6 },
  shiftActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 8 },
  clockBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  clockBtnText: { fontSize: 12, fontWeight: '600' },
  shiftActionBtn: { padding: 6, backgroundColor: COLORS.background, borderRadius: 6 },

  addShiftFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12 },
  addShiftFooterText: { color: COLORS.accent, fontSize: 14, fontWeight: '500' },

  availabilityPanel: { backgroundColor: COLORS.card, padding: 16, borderTopWidth: 1, borderTopColor: COLORS.border },
  availabilityTitle: { color: COLORS.text, fontSize: 16, fontWeight: '600', marginBottom: 10 },
  availRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  availName: { color: COLORS.text, fontSize: 14 },
  availBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: COLORS.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  modalTitle: { fontSize: 18, fontWeight: '700', color: COLORS.text },
  modalBody: { padding: 16 },
  modalFooter: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: COLORS.border },
  footerBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  cancelBtn: { backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border },
  cancelBtnText: { color: COLORS.textSecondary, fontWeight: '600' },
  saveBtn: { backgroundColor: COLORS.accent },
  saveBtnText: { color: '#fff', fontWeight: '600' },
  fieldLabel: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '500', marginBottom: 6, marginTop: 10 },
  input: { backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: COLORS.text, fontSize: 15 },
  timeRow: { flexDirection: 'row', gap: 10 },

  staffPickerChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border, marginRight: 6 },
  staffPickerChipActive: { backgroundColor: COLORS.accent + '33', borderColor: COLORS.accent },
  staffPickerText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '500' },
  staffPickerTextActive: { color: COLORS.accent },
});
