import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  SafeAreaView,
  TextInput,
  Modal,
  Alert,
  ActivityIndicator,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useApi } from '@/hooks/useApi';
import { useSocketEvent } from '@/hooks/useSocket';
import { useTheme, typography, spacing, radius, type ThemeColors } from '@/lib/theme';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Modifier {
  id: number;
  name: string;
  price_adjustment: number;
  modifier_group_id?: number;
}

interface ModifierGroup {
  id: number;
  name: string;
  type: string; // 'single' | 'multi'
  min_selections?: number;
  max_selections?: number;
  modifiers?: Modifier[];
}

interface GroupFormState {
  name: string;
  type: string;
  min_selections: string;
  max_selections: string;
}

interface ModifierFormState {
  name: string;
  price_adjustment: string;
}

const EMPTY_GROUP_FORM: GroupFormState = { name: '', type: 'single', min_selections: '0', max_selections: '1' };
const EMPTY_MOD_FORM: ModifierFormState = { name: '', price_adjustment: '0' };

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function ModifiersScreen() {
  const api = useApi();
  const theme = useTheme();
  const s = createStyles(theme);

  const [groups, setGroups] = useState<ModifierGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Expanded group tracking
  const [expandedId, setExpandedId] = useState<number | null>(null);

  // Group modal
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [editingGroup, setEditingGroup] = useState<ModifierGroup | null>(null);
  const [groupForm, setGroupForm] = useState<GroupFormState>(EMPTY_GROUP_FORM);
  const [groupSaving, setGroupSaving] = useState(false);

  // Modifier inline/modal
  const [showModModal, setShowModModal] = useState(false);
  const [editingMod, setEditingMod] = useState<Modifier | null>(null);
  const [modGroupId, setModGroupId] = useState<number | null>(null);
  const [modForm, setModForm] = useState<ModifierFormState>(EMPTY_MOD_FORM);
  const [modSaving, setModSaving] = useState(false);

  // Also load flat modifiers for groups that have them inline
  const [flatModifiers, setFlatModifiers] = useState<Modifier[]>([]);

  // ---- Load data ----
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [groupsRes, modsRes] = await Promise.all([
        api.get('/modifier-groups').catch(() => ({ data: [] })),
        api.get('/modifiers').catch(() => ({ data: [] })),
      ]);
      const grps: ModifierGroup[] = Array.isArray(groupsRes.data) ? groupsRes.data : [];
      const mods: Modifier[] = Array.isArray(modsRes.data) ? modsRes.data : [];
      setFlatModifiers(mods);

      // Attach modifiers to groups
      const enriched = grps.map((g) => ({
        ...g,
        modifiers: g.modifiers || mods.filter((m) => m.modifier_group_id === g.id),
      }));

      // Also create a pseudo-group for ungrouped modifiers
      const groupedIds = new Set(mods.filter((m) => m.modifier_group_id).map((m) => m.modifier_group_id));
      const ungrouped = mods.filter((m) => !m.modifier_group_id);
      const result = [...enriched];
      if (ungrouped.length > 0) {
        result.push({
          id: -1,
          name: 'Ungrouped Modifiers',
          type: 'multi',
          modifiers: ungrouped,
        });
      }

      setGroups(result);
    } catch (e: any) {
      setError(e.response?.data?.error || e.message || 'Failed to load');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [api]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useSocketEvent(
    'modifiers:updated',
    useCallback(() => fetchData(), [fetchData]),
  );
  useSocketEvent(
    'modifier-groups:updated',
    useCallback(() => fetchData(), [fetchData]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchData();
  }, [fetchData]);

  // ---- Group CRUD ----
  const openGroupModal = (group: ModifierGroup | null = null) => {
    if (group && group.id !== -1) {
      setEditingGroup(group);
      setGroupForm({
        name: group.name,
        type: group.type || 'single',
        min_selections: String(group.min_selections ?? 0),
        max_selections: String(group.max_selections ?? 1),
      });
    } else {
      setEditingGroup(null);
      setGroupForm(EMPTY_GROUP_FORM);
    }
    setShowGroupModal(true);
  };

  const saveGroup = async () => {
    if (!groupForm.name.trim()) {
      Alert.alert('Validation', 'Group name is required');
      return;
    }
    setGroupSaving(true);
    try {
      const data = {
        name: groupForm.name,
        type: groupForm.type,
        min_selections: parseInt(groupForm.min_selections || '0', 10),
        max_selections: parseInt(groupForm.max_selections || '1', 10),
      };
      if (editingGroup) {
        await api.put(`/modifier-groups/${editingGroup.id}`, data);
      } else {
        await api.post('/modifier-groups', data);
      }
      setShowGroupModal(false);
      fetchData();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error || 'Failed to save');
    } finally {
      setGroupSaving(false);
    }
  };

  const deleteGroup = (group: ModifierGroup) => {
    if (group.id === -1) return;
    Alert.alert('Delete Group', `Delete "${group.name}" and all its modifiers?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/modifier-groups/${group.id}`);
            fetchData();
          } catch (e: any) {
            Alert.alert('Error', e.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  // ---- Modifier CRUD ----
  const openModModal = (groupId: number, modifier: Modifier | null = null) => {
    setModGroupId(groupId);
    if (modifier) {
      setEditingMod(modifier);
      setModForm({
        name: modifier.name,
        price_adjustment: String(modifier.price_adjustment),
      });
    } else {
      setEditingMod(null);
      setModForm(EMPTY_MOD_FORM);
    }
    setShowModModal(true);
  };

  const saveMod = async () => {
    if (!modForm.name.trim()) {
      Alert.alert('Validation', 'Modifier name is required');
      return;
    }
    setModSaving(true);
    try {
      const data = {
        name: modForm.name,
        price_adjustment: parseFloat(modForm.price_adjustment || '0'),
        modifier_group_id: modGroupId !== -1 ? modGroupId : undefined,
        type: modForm.name, // fallback for flat modifiers API
      };
      if (editingMod) {
        await api.put(`/modifiers/${editingMod.id}`, data);
      } else {
        await api.post('/modifiers', data);
      }
      setShowModModal(false);
      fetchData();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error || 'Failed to save');
    } finally {
      setModSaving(false);
    }
  };

  const deleteMod = (mod: Modifier) => {
    Alert.alert('Delete Modifier', `Delete "${mod.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/modifiers/${mod.id}`);
            fetchData();
          } catch (e: any) {
            Alert.alert('Error', e.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  // ---- Reorder ----
  const moveModifier = async (groupId: number, modId: number, direction: 'up' | 'down') => {
    const group = groups.find((g) => g.id === groupId);
    if (!group?.modifiers) return;
    const idx = group.modifiers.findIndex((m) => m.id === modId);
    if (idx === -1) return;
    const newIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (newIdx < 0 || newIdx >= group.modifiers.length) return;

    const newMods = [...group.modifiers];
    [newMods[idx], newMods[newIdx]] = [newMods[newIdx], newMods[idx]];

    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, modifiers: newMods } : g)),
    );

    // Persist order if API supports it
    try {
      await api.put(`/modifier-groups/${groupId}/reorder`, {
        modifier_ids: newMods.map((m) => m.id),
      }).catch(() => {});
    } catch {
      // reorder endpoint may not exist yet
    }
  };

  // ---- Render ----
  if (loading) {
    return (
      <SafeAreaView style={s.container}>
        <View style={s.center}>
          <ActivityIndicator size="large" color={theme.accent} />
          <Text style={[s.emptyText, { marginTop: 12 }]}>Loading modifiers...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={s.container}>
        <View style={s.center}>
          <Text style={{ color: theme.error, fontSize: 16, marginBottom: 12 }}>{error}</Text>
          <Pressable style={s.retryBtn} onPress={fetchData}>
            <Text style={{ color: theme.text, fontWeight: '600' }}>Retry</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const renderGroupItem = ({ item: group }: { item: ModifierGroup }) => {
    const isExpanded = expandedId === group.id;
    const modCount = group.modifiers?.length ?? 0;

    return (
      <View style={s.groupCard}>
        {/* Group header */}
        <Pressable
          style={s.groupHeader}
          onPress={() => setExpandedId(isExpanded ? null : group.id)}
        >
          <View style={{ flex: 1 }}>
            <Text style={s.groupName}>{group.name}</Text>
            <View style={s.groupMeta}>
              <View style={[s.typeBadge, { backgroundColor: group.type === 'single' ? theme.accent + '22' : theme.success + '22' }]}>
                <Text style={[s.typeBadgeText, { color: group.type === 'single' ? theme.accent : theme.success }]}>
                  {group.type === 'single' ? 'Single' : 'Multi'}
                </Text>
              </View>
              {group.min_selections != null && (
                <Text style={s.groupMetaText}>
                  Min: {group.min_selections} / Max: {group.max_selections ?? '∞'}
                </Text>
              )}
              <Text style={s.groupMetaText}>{modCount} modifier{modCount !== 1 ? 's' : ''}</Text>
            </View>
          </View>
          <View style={s.groupActions}>
            {group.id !== -1 && (
              <>
                <Pressable style={s.iconBtn} onPress={() => openGroupModal(group)}>
                  <Text style={{ color: theme.accent, fontSize: 14 }}>✎</Text>
                </Pressable>
                <Pressable style={s.iconBtn} onPress={() => deleteGroup(group)}>
                  <Text style={{ color: theme.error, fontSize: 14 }}>✕</Text>
                </Pressable>
              </>
            )}
            <Text style={{ color: theme.textSecondary, fontSize: 16, marginLeft: 4 }}>
              {isExpanded ? '▴' : '▾'}
            </Text>
          </View>
        </Pressable>

        {/* Expanded modifiers */}
        {isExpanded && (
          <View style={s.modList}>
            {(group.modifiers || []).map((mod, idx) => (
              <View key={mod.id} style={s.modRow}>
                {/* Reorder buttons */}
                <View style={s.reorderCol}>
                  <Pressable
                    onPress={() => moveModifier(group.id, mod.id, 'up')}
                    style={s.reorderBtn}
                    disabled={idx === 0}
                  >
                    <Text style={[s.reorderText, idx === 0 && { opacity: 0.3 }]}>▲</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => moveModifier(group.id, mod.id, 'down')}
                    style={s.reorderBtn}
                    disabled={idx === (group.modifiers?.length ?? 0) - 1}
                  >
                    <Text style={[s.reorderText, idx === (group.modifiers?.length ?? 0) - 1 && { opacity: 0.3 }]}>▼</Text>
                  </Pressable>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={s.modName}>{mod.name}</Text>
                </View>
                <Text
                  style={[
                    s.modPrice,
                    { color: mod.price_adjustment >= 0 ? theme.success : theme.error },
                  ]}
                >
                  {mod.price_adjustment >= 0 ? '+' : ''}${mod.price_adjustment.toFixed(2)}
                </Text>
                <Pressable style={s.iconBtn} onPress={() => openModModal(group.id, mod)}>
                  <Text style={{ color: theme.accent, fontSize: 13 }}>✎</Text>
                </Pressable>
                <Pressable style={s.iconBtn} onPress={() => deleteMod(mod)}>
                  <Text style={{ color: theme.error, fontSize: 13 }}>✕</Text>
                </Pressable>
              </View>
            ))}

            {modCount === 0 && (
              <Text style={[s.emptyText, { paddingVertical: 12 }]}>No modifiers in this group</Text>
            )}

            {/* Add modifier to group */}
            <Pressable
              style={s.addModBtn}
              onPress={() => openModModal(group.id)}
            >
              <Text style={s.addModBtnText}>+ Add Modifier</Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={s.container}>
      {/* Header */}
      <View style={s.header}>
        <Text style={s.title}>Modifiers</Text>
        <Pressable style={s.addGroupBtn} onPress={() => openGroupModal()}>
          <Text style={s.addGroupBtnText}>+ Group</Text>
        </Pressable>
      </View>

      <FlatList
        data={groups}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderGroupItem}
        contentContainerStyle={s.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
        }
        ListEmptyComponent={
          <View style={s.center}>
            <Text style={{ fontSize: 48, marginBottom: 12 }}>🏷</Text>
            <Text style={s.emptyText}>No modifier groups found</Text>
            <Text style={[s.emptyText, { fontSize: 13 }]}>
              Create groups like "Size", "Extras", "Toppings"
            </Text>
          </View>
        }
      />

      {/* ---- Group Modal ---- */}
      <Modal visible={showGroupModal} transparent animationType="slide">
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={s.modalOverlay}>
            <View style={s.modalContent}>
              <View style={s.modalHeader}>
                <Text style={s.modalTitle}>
                  {editingGroup ? 'Edit Group' : 'New Modifier Group'}
                </Text>
                <Pressable onPress={() => setShowGroupModal(false)}>
                  <Text style={{ color: theme.textSecondary, fontSize: 16 }}>✕</Text>
                </Pressable>
              </View>

              <ScrollView contentContainerStyle={s.modalBody} keyboardShouldPersistTaps="handled">
                <Text style={s.label}>Group Name *</Text>
                <TextInput
                  style={s.input}
                  value={groupForm.name}
                  onChangeText={(v) => setGroupForm((p) => ({ ...p, name: v }))}
                  placeholder='e.g., "Size", "Extras"'
                  placeholderTextColor={theme.textSecondary}
                  autoFocus
                />

                <Text style={s.label}>Selection Type</Text>
                <View style={s.typeToggle}>
                  <Pressable
                    style={[s.typeBtn, groupForm.type === 'single' && s.typeBtnActive]}
                    onPress={() => setGroupForm((p) => ({ ...p, type: 'single', max_selections: '1' }))}
                  >
                    <Text style={[s.typeBtnText, groupForm.type === 'single' && s.typeBtnTextActive]}>
                      Single Select
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[s.typeBtn, groupForm.type === 'multi' && s.typeBtnActive]}
                    onPress={() => setGroupForm((p) => ({ ...p, type: 'multi' }))}
                  >
                    <Text style={[s.typeBtnText, groupForm.type === 'multi' && s.typeBtnTextActive]}>
                      Multi Select
                    </Text>
                  </Pressable>
                </View>

                <View style={s.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.label}>Min Selections</Text>
                    <TextInput
                      style={s.input}
                      value={groupForm.min_selections}
                      onChangeText={(v) => setGroupForm((p) => ({ ...p, min_selections: v }))}
                      keyboardType="number-pad"
                      placeholderTextColor={theme.textSecondary}
                    />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={s.label}>Max Selections</Text>
                    <TextInput
                      style={s.input}
                      value={groupForm.max_selections}
                      onChangeText={(v) => setGroupForm((p) => ({ ...p, max_selections: v }))}
                      keyboardType="number-pad"
                      placeholderTextColor={theme.textSecondary}
                    />
                  </View>
                </View>

                <Pressable
                  style={[s.saveBtn, groupSaving && { opacity: 0.6 }]}
                  onPress={saveGroup}
                  disabled={groupSaving}
                >
                  {groupSaving ? (
                    <ActivityIndicator color={theme.text} />
                  ) : (
                    <Text style={s.saveBtnText}>
                      {editingGroup ? 'Update Group' : 'Create Group'}
                    </Text>
                  )}
                </Pressable>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ---- Modifier Modal ---- */}
      <Modal visible={showModModal} transparent animationType="slide">
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={s.modalOverlay}>
            <View style={s.modalContent}>
              <View style={s.modalHeader}>
                <Text style={s.modalTitle}>
                  {editingMod ? 'Edit Modifier' : 'New Modifier'}
                </Text>
                <Pressable onPress={() => setShowModModal(false)}>
                  <Text style={{ color: theme.textSecondary, fontSize: 16 }}>✕</Text>
                </Pressable>
              </View>

              <ScrollView contentContainerStyle={s.modalBody} keyboardShouldPersistTaps="handled">
                <Text style={s.label}>Name *</Text>
                <TextInput
                  style={s.input}
                  value={modForm.name}
                  onChangeText={(v) => setModForm((p) => ({ ...p, name: v }))}
                  placeholder='e.g., "Extra Cheese"'
                  placeholderTextColor={theme.textSecondary}
                  autoFocus
                />

                <Text style={s.label}>Price Adjustment ($)</Text>
                <TextInput
                  style={s.input}
                  value={modForm.price_adjustment}
                  onChangeText={(v) => setModForm((p) => ({ ...p, price_adjustment: v }))}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={theme.textSecondary}
                />
                <Text style={s.helperText}>
                  Positive to add, negative to subtract (e.g., -0.50 for "No Onions")
                </Text>

                <Pressable
                  style={[s.saveBtn, modSaving && { opacity: 0.6 }]}
                  onPress={saveMod}
                  disabled={modSaving}
                >
                  {modSaving ? (
                    <ActivityIndicator color={theme.text} />
                  ) : (
                    <Text style={s.saveBtnText}>
                      {editingMod ? 'Update Modifier' : 'Create Modifier'}
                    </Text>
                  )}
                </Pressable>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const createStyles = (theme: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 32 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  title: { color: theme.text, fontSize: 24, fontWeight: 'bold' },
  addGroupBtn: {
    backgroundColor: theme.accent,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  addGroupBtnText: { color: theme.text, fontSize: 14, fontWeight: '600' },
  listContent: { padding: 16, paddingBottom: 40 },

  // Group card
  groupCard: {
    backgroundColor: theme.surface,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: theme.border,
    overflow: 'hidden',
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
  },
  groupName: { color: theme.text, fontSize: 16, fontWeight: '700' },
  groupMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 4, gap: 8 },
  groupMetaText: { color: theme.textSecondary, fontSize: 12 },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  typeBadgeText: { fontSize: 11, fontWeight: '600' },
  groupActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },

  // Modifier list
  modList: {
    borderTopWidth: 1,
    borderTopColor: theme.border,
    paddingHorizontal: 14,
    paddingBottom: 10,
  },
  modRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.border + '66',
  },
  modName: { color: theme.text, fontSize: 14 },
  modPrice: { fontSize: 14, fontWeight: '600', marginRight: 4 },

  // Reorder
  reorderCol: { marginRight: 8, gap: 2 },
  reorderBtn: { padding: 2 },
  reorderText: { color: theme.textSecondary, fontSize: 10 },

  addModBtn: {
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.accent,
    borderStyle: 'dashed',
  },
  addModBtnText: { color: theme.accent, fontSize: 13, fontWeight: '600' },

  iconBtn: {
    width: 30,
    height: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: theme.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '70%',
    paddingBottom: 40,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  modalTitle: { color: theme.text, fontSize: 17, fontWeight: '700' },
  modalBody: { padding: 16 },

  // Form elements
  label: { color: theme.textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 6, marginTop: 12 },
  input: {
    backgroundColor: theme.surface,
    borderRadius: 10,
    padding: 12,
    color: theme.text,
    fontSize: 15,
    borderWidth: 1,
    borderColor: theme.border,
  },
  helperText: { color: theme.textSecondary, fontSize: 12, marginTop: 4 },
  row: { flexDirection: 'row' },

  typeToggle: { flexDirection: 'row', gap: 8 },
  typeBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.border,
    alignItems: 'center',
  },
  typeBtnActive: { backgroundColor: theme.accent + '22', borderColor: theme.accent },
  typeBtnText: { color: theme.textSecondary, fontSize: 14, fontWeight: '500' },
  typeBtnTextActive: { color: theme.accent },

  saveBtn: {
    backgroundColor: theme.accent,
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
    marginTop: 20,
  },
  saveBtnText: { color: theme.text, fontSize: 16, fontWeight: '700' },

  retryBtn: {
    backgroundColor: theme.accent,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  emptyText: { color: theme.textSecondary, fontSize: 15, textAlign: 'center' },
});
