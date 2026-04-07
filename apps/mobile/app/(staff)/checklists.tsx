import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, Pressable, FlatList, TextInput, Modal, ScrollView,
  StyleSheet, SafeAreaView, RefreshControl, ActivityIndicator, Alert,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { useApi } from '@/hooks/useApi';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface ChecklistItem {
  id: number;
  checklist_id: number;
  text: string;
  is_critical: boolean | number;
  is_completed: boolean | number;
  completed_by?: string;
  completed_at?: string;
  sort_order: number;
  notes?: string;
}

interface Checklist {
  id: number;
  template_id?: number;
  template_name?: string;
  name: string;
  type: string; // opening, closing, cleaning, etc.
  date: string;
  status: 'pending' | 'in_progress' | 'completed';
  assigned_to?: string;
  completed_at?: string;
  items?: ChecklistItem[];
  total_items?: number;
  completed_items?: number;
  completion_pct?: number;
}

interface ChecklistTemplate {
  id: number;
  name: string;
  type: string;
  items?: TemplateItem[];
  item_count?: number;
}

interface TemplateItem {
  id: number;
  text: string;
  is_critical: boolean | number;
  sort_order: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e', card: '#16213e', accent: '#6c63ff', text: '#ffffff',
  textSecondary: '#8888aa', success: '#00c853', warning: '#ffa726',
  error: '#ef5350', border: '#2d2d44',
};

const TYPE_LABELS: Record<string, string> = {
  opening: 'Opening', closing: 'Closing', cleaning: 'Cleaning',
  safety: 'Safety', other: 'Other',
};

const TYPE_COLORS: Record<string, string> = {
  opening: COLORS.warning, closing: COLORS.accent, cleaning: COLORS.success,
  safety: COLORS.error, other: COLORS.textSecondary,
};

function getToday() { return new Date().toISOString().split('T')[0]; }
function formatDate(d: string) {
  return new Date(d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function ChecklistsScreen() {
  const api = useApi();
  const [checklists, setChecklists] = useState<Checklist[]>([]);
  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'today' | 'history' | 'templates'>('today');
  const [selectedDate, setSelectedDate] = useState(getToday());
  const [activeChecklist, setActiveChecklist] = useState<Checklist | null>(null);
  const [activeItems, setActiveItems] = useState<ChecklistItem[]>([]);

  // Template form
  const [showTemplateForm, setShowTemplateForm] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<ChecklistTemplate | null>(null);
  const [templateForm, setTemplateForm] = useState({ name: '', type: 'opening' });
  const [templateItems, setTemplateItems] = useState<{ text: string; is_critical: boolean }[]>([]);
  const [saving, setSaving] = useState(false);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [checklistsRes, templatesRes] = await Promise.all([
        api.get('/checklists', { params: { date: selectedDate } }),
        api.get('/checklist-templates').catch(() => ({ data: [] })),
      ]);
      setChecklists(Array.isArray(checklistsRes.data) ? checklistsRes.data : checklistsRes.data?.checklists || []);
      setTemplates(Array.isArray(templatesRes.data) ? templatesRes.data : templatesRes.data?.templates || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load checklists');
    } finally {
      setLoading(false);
    }
  }, [api, selectedDate]);

  useEffect(() => { setLoading(true); fetchData(); }, [selectedDate]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // --------------------------------------------------
  // Open checklist
  // --------------------------------------------------
  const openChecklist = useCallback(async (checklist: Checklist) => {
    setActiveChecklist(checklist);
    try {
      const res = await api.get(`/checklists/${checklist.id}`);
      const data = res.data;
      setActiveChecklist(data);
      setActiveItems(data.items || []);
    } catch {
      setActiveItems(checklist.items || []);
    }
  }, [api]);

  // --------------------------------------------------
  // Toggle item
  // --------------------------------------------------
  const toggleItem = useCallback(async (item: ChecklistItem) => {
    if (!activeChecklist) return;
    const newCompleted = !item.is_completed;

    // Check for critical items blocking
    if (!newCompleted) {
      // Unchecking is always fine
    } else {
      // If this item is after a critical incomplete item, block
      const sortedItems = [...activeItems].sort((a, b) => a.sort_order - b.sort_order);
      const itemIndex = sortedItems.findIndex(i => i.id === item.id);
      for (let i = 0; i < itemIndex; i++) {
        if (sortedItems[i].is_critical && !sortedItems[i].is_completed) {
          Alert.alert('Critical Item', `Complete "${sortedItems[i].text}" first (critical item)`);
          return;
        }
      }
    }

    try {
      await api.put(`/checklists/${activeChecklist.id}/items/${item.id}`, {
        is_completed: newCompleted,
      });
      setActiveItems(prev => prev.map(i =>
        i.id === item.id ? { ...i, is_completed: newCompleted } : i
      ));
    } catch {
      Alert.alert('Error', 'Failed to update item');
    }
  }, [api, activeChecklist, activeItems]);

  // --------------------------------------------------
  // Complete checklist
  // --------------------------------------------------
  const markComplete = useCallback(async () => {
    if (!activeChecklist) return;
    const uncompleted = activeItems.filter(i => !i.is_completed);
    const criticalUncompleted = uncompleted.filter(i => i.is_critical);

    if (criticalUncompleted.length > 0) {
      Alert.alert('Critical Items', `${criticalUncompleted.length} critical items not completed. Complete them first.`);
      return;
    }

    if (uncompleted.length > 0) {
      Alert.alert('Incomplete Items', `${uncompleted.length} items not completed. Complete anyway?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Complete Anyway', onPress: async () => {
            try {
              await api.put(`/checklists/${activeChecklist.id}`, { status: 'completed' });
              setActiveChecklist(null);
              fetchData();
            } catch { Alert.alert('Error', 'Failed to complete checklist'); }
          },
        },
      ]);
    } else {
      try {
        await api.put(`/checklists/${activeChecklist.id}`, { status: 'completed' });
        setActiveChecklist(null);
        fetchData();
      } catch { Alert.alert('Error', 'Failed to complete checklist'); }
    }
  }, [api, activeChecklist, activeItems, fetchData]);

  // --------------------------------------------------
  // Generate from template
  // --------------------------------------------------
  const generateFromTemplate = useCallback(async (template: ChecklistTemplate) => {
    try {
      await api.post('/checklists/generate', { template_id: template.id, date: selectedDate });
      Alert.alert('Success', `"${template.name}" checklist generated for ${selectedDate}`);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to generate checklist');
    }
  }, [api, selectedDate, fetchData]);

  // --------------------------------------------------
  // Template management
  // --------------------------------------------------
  const openTemplateForm = (template: ChecklistTemplate | null = null) => {
    if (template) {
      setEditingTemplate(template);
      setTemplateForm({ name: template.name, type: template.type });
      setTemplateItems((template.items || []).map(i => ({ text: i.text, is_critical: !!i.is_critical })));
    } else {
      setEditingTemplate(null);
      setTemplateForm({ name: '', type: 'opening' });
      setTemplateItems([]);
    }
    setShowTemplateForm(true);
  };

  const addTemplateItem = () => setTemplateItems(prev => [...prev, { text: '', is_critical: false }]);
  const removeTemplateItem = (idx: number) => setTemplateItems(prev => prev.filter((_, i) => i !== idx));
  const updateTemplateItem = (idx: number, field: string, value: any) =>
    setTemplateItems(prev => prev.map((item, i) => i === idx ? { ...item, [field]: value } : item));

  const saveTemplate = useCallback(async () => {
    if (!templateForm.name.trim()) { Alert.alert('Error', 'Template name required'); return; }
    const validItems = templateItems.filter(i => i.text.trim());
    setSaving(true);
    try {
      const payload = {
        name: templateForm.name, type: templateForm.type,
        items: validItems.map((item, idx) => ({ text: item.text, is_critical: item.is_critical, sort_order: idx + 1 })),
      };
      if (editingTemplate) {
        await api.put(`/checklist-templates/${editingTemplate.id}`, payload);
      } else {
        await api.post('/checklist-templates', payload);
      }
      setShowTemplateForm(false);
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to save template');
    } finally {
      setSaving(false);
    }
  }, [api, templateForm, templateItems, editingTemplate, fetchData]);

  const deleteTemplate = useCallback((template: ChecklistTemplate) => {
    Alert.alert('Delete Template', `Delete "${template.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/checklist-templates/${template.id}`);
            fetchData();
          } catch { Alert.alert('Error', 'Failed to delete template'); }
        },
      },
    ]);
  }, [api, fetchData]);

  // Date navigation
  const navigateDate = (days: number) => {
    const d = new Date(selectedDate);
    d.setDate(d.getDate() + days);
    setSelectedDate(d.toISOString().split('T')[0]);
  };

  // Stats
  const stats = useMemo(() => {
    const total = checklists.length;
    const completed = checklists.filter(c => c.status === 'completed').length;
    return { total, completed, pct: total > 0 ? Math.round((completed / total) * 100) : 0 };
  }, [checklists]);

  // --------------------------------------------------
  // Checklist detail view
  // --------------------------------------------------
  if (activeChecklist) {
    const sortedItems = [...activeItems].sort((a, b) => a.sort_order - b.sort_order);
    const completedCount = activeItems.filter(i => i.is_completed).length;
    const totalCount = activeItems.length;
    const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Pressable onPress={() => { setActiveChecklist(null); fetchData(); }}>
            <Text style={{ color: COLORS.accent, fontSize: 15 }}>&#8249; Back</Text>
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>{activeChecklist.name}</Text>
          <Text style={styles.pctText}>{pct}%</Text>
        </View>

        {/* Progress bar */}
        <View style={styles.progressBarBg}>
          <View style={[styles.progressBarFill, { width: `${pct}%`, backgroundColor: pct === 100 ? COLORS.success : COLORS.accent }]} />
        </View>

        <Text style={styles.progressLabel}>{completedCount}/{totalCount} items completed</Text>

        <FlatList
          data={sortedItems}
          keyExtractor={item => String(item.id)}
          contentContainerStyle={{ padding: 12, paddingBottom: 100 }}
          renderItem={({ item }) => {
            const isCritical = !!item.is_critical;
            const isDone = !!item.is_completed;
            return (
              <Pressable style={[styles.checkItem, isCritical && !isDone && styles.checkItemCritical]} onPress={() => toggleItem(item)}>
                <View style={[styles.checkbox, isDone && styles.checkboxDone]}>
                  {isDone && <Text style={styles.checkmark}>&#10003;</Text>}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.checkItemText, isDone && styles.completedText]}>
                    {item.text}
                  </Text>
                  {isCritical && (
                    <Text style={styles.criticalLabel}>CRITICAL</Text>
                  )}
                  {item.notes && <Text style={styles.checkItemNotes}>{item.notes}</Text>}
                </View>
              </Pressable>
            );
          }}
        />

        {/* Complete button */}
        {activeChecklist.status !== 'completed' && (
          <View style={styles.completeBarContainer}>
            <Pressable
              style={[styles.completeBtn, pct < 100 && { opacity: 0.7 }]}
              onPress={markComplete}
            >
              <Text style={styles.completeBtnText}>
                {pct === 100 ? 'Mark Checklist Complete' : `Complete (${pct}%)`}
              </Text>
            </Pressable>
          </View>
        )}
      </SafeAreaView>
    );
  }

  // --------------------------------------------------
  // Main view
  // --------------------------------------------------
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Checklists</Text>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {(['today', 'history', 'templates'] as const).map(v => (
            <Pressable key={v} style={[styles.viewBtn, view === v && styles.viewBtnActive]} onPress={() => setView(v)}>
              <Text style={[styles.viewBtnText, view === v && styles.viewBtnTextActive]}>
                {v.charAt(0).toUpperCase() + v.slice(1)}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Date nav for today/history */}
      {view !== 'templates' && (
        <View style={styles.dateNav}>
          <Pressable style={styles.dateNavBtn} onPress={() => navigateDate(-1)}>
            <Text style={styles.dateNavBtnText}>&#8249;</Text>
          </Pressable>
          <Pressable onPress={() => setSelectedDate(getToday())}>
            <Text style={styles.dateNavLabel}>
              {selectedDate === getToday() ? 'Today' : formatDate(selectedDate)}
            </Text>
          </Pressable>
          <Pressable style={styles.dateNavBtn} onPress={() => navigateDate(1)}>
            <Text style={styles.dateNavBtnText}>&#8250;</Text>
          </Pressable>
        </View>
      )}

      {/* Stats */}
      {view !== 'templates' && checklists.length > 0 && (
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{stats.pct}%</Text>
            <Text style={styles.statLabel}>Overall</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statValue, { color: COLORS.success }]}>{stats.completed}</Text>
            <Text style={styles.statLabel}>Done</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statValue, { color: COLORS.warning }]}>{stats.total - stats.completed}</Text>
            <Text style={styles.statLabel}>Remaining</Text>
          </View>
        </View>
      )}

      {/* Error */}
      {error && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable onPress={fetchData}><Text style={styles.retryText}>Retry</Text></Pressable>
        </View>
      )}

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.loadingText}>Loading checklists...</Text>
        </View>
      ) : view === 'templates' ? (
        /* TEMPLATES VIEW */
        <ScrollView
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <Text style={styles.sectionTitle}>Templates</Text>
            <Pressable style={styles.addSmallBtn} onPress={() => openTemplateForm()}>
              <Text style={styles.addSmallBtnText}>+ New Template</Text>
            </Pressable>
          </View>

          {templates.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>&#x1F4CB;</Text>
              <Text style={styles.emptyTitle}>No templates</Text>
              <Text style={styles.emptySub}>Create a checklist template to get started</Text>
            </View>
          ) : (
            templates.map(template => {
              const typeColor = TYPE_COLORS[template.type] || COLORS.textSecondary;
              return (
                <View key={template.id} style={styles.templateCard}>
                  <View style={styles.templateHeader}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.templateName}>{template.name}</Text>
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                        <View style={[styles.typeBadge, { backgroundColor: typeColor + '22' }]}>
                          <Text style={[styles.typeBadgeText, { color: typeColor }]}>{TYPE_LABELS[template.type] || template.type}</Text>
                        </View>
                        <Text style={styles.templateItemCount}>{template.item_count || template.items?.length || 0} items</Text>
                      </View>
                    </View>
                  </View>
                  <View style={styles.templateActions}>
                    <Pressable style={[styles.templateActionBtn, { backgroundColor: COLORS.accent + '22' }]} onPress={() => generateFromTemplate(template)}>
                      <Text style={[styles.templateActionText, { color: COLORS.accent }]}>Generate</Text>
                    </Pressable>
                    <Pressable style={[styles.templateActionBtn, { backgroundColor: COLORS.warning + '22' }]} onPress={() => openTemplateForm(template)}>
                      <Text style={[styles.templateActionText, { color: COLORS.warning }]}>Edit</Text>
                    </Pressable>
                    <Pressable style={[styles.templateActionBtn, { backgroundColor: COLORS.error + '22' }]} onPress={() => deleteTemplate(template)}>
                      <Text style={[styles.templateActionText, { color: COLORS.error }]}>Delete</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      ) : (
        /* TODAY/HISTORY VIEW */
        <FlatList
          data={checklists}
          keyExtractor={item => String(item.id)}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>&#x1F4CB;</Text>
              <Text style={styles.emptyTitle}>No checklists for this date</Text>
              <Text style={styles.emptySub}>Generate from a template</Text>
              {templates.length > 0 && (
                <View style={{ marginTop: 16, gap: 8 }}>
                  {templates.map(t => (
                    <Pressable key={t.id} style={styles.generateTemplateBtn} onPress={() => generateFromTemplate(t)}>
                      <Text style={styles.generateTemplateBtnText}>Generate "{t.name}"</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          }
          renderItem={({ item: checklist }) => {
            const typeColor = TYPE_COLORS[checklist.type] || COLORS.textSecondary;
            const pct = checklist.completion_pct || (checklist.total_items ? Math.round(((checklist.completed_items || 0) / checklist.total_items) * 100) : 0);
            const isDone = checklist.status === 'completed';

            return (
              <Pressable style={styles.checklistCard} onPress={() => openChecklist(checklist)}>
                <View style={styles.checklistHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.checklistName}>{checklist.template_name || checklist.name}</Text>
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                      <View style={[styles.typeBadge, { backgroundColor: typeColor + '22' }]}>
                        <Text style={[styles.typeBadgeText, { color: typeColor }]}>{TYPE_LABELS[checklist.type] || checklist.type}</Text>
                      </View>
                      {checklist.assigned_to && <Text style={styles.assignedText}>{checklist.assigned_to}</Text>}
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.pctBig, { color: isDone ? COLORS.success : COLORS.accent }]}>{pct}%</Text>
                    <View style={[styles.statusBadge, { backgroundColor: isDone ? COLORS.success + '22' : COLORS.accent + '22' }]}>
                      <Text style={[styles.statusBadgeText, { color: isDone ? COLORS.success : COLORS.accent }]}>
                        {isDone ? 'Done' : 'Open'}
                      </Text>
                    </View>
                  </View>
                </View>
                {/* Progress bar */}
                <View style={[styles.progressBarBg, { marginTop: 10 }]}>
                  <View style={[styles.progressBarFill, { width: `${pct}%`, backgroundColor: isDone ? COLORS.success : COLORS.accent }]} />
                </View>
              </Pressable>
            );
          }}
        />
      )}

      {/* ============== TEMPLATE FORM MODAL ============== */}
      <Modal visible={showTemplateForm} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalContainer}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={styles.modalHeader}>
              <Pressable onPress={() => setShowTemplateForm(false)}>
                <Text style={styles.modalCancel}>Cancel</Text>
              </Pressable>
              <Text style={styles.modalTitle}>{editingTemplate ? 'Edit Template' : 'New Template'}</Text>
              <Pressable onPress={saveTemplate} disabled={saving}>
                <Text style={[styles.modalSave, saving && { opacity: 0.5 }]}>{saving ? 'Saving...' : 'Save'}</Text>
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ padding: 16 }}>
              <Text style={styles.fieldLabel}>Template Name *</Text>
              <TextInput style={styles.input} value={templateForm.name} onChangeText={v => setTemplateForm(f => ({ ...f, name: v }))} placeholder="e.g. Morning Opening" placeholderTextColor={COLORS.textSecondary} />

              <Text style={styles.fieldLabel}>Type</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {Object.entries(TYPE_LABELS).map(([key, label]) => (
                    <Pressable key={key} style={[styles.chipBtn, templateForm.type === key && styles.chipBtnActive]} onPress={() => setTemplateForm(f => ({ ...f, type: key }))}>
                      <Text style={[styles.chipBtnText, templateForm.type === key && styles.chipBtnTextActive]}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={styles.sectionTitle}>Items</Text>
                <Pressable style={styles.addSmallBtn} onPress={addTemplateItem}>
                  <Text style={styles.addSmallBtnText}>+ Add Item</Text>
                </Pressable>
              </View>

              {templateItems.length === 0 && <Text style={styles.emptyHint}>No items added yet.</Text>}
              {templateItems.map((item, idx) => (
                <View key={idx} style={styles.templateItemForm}>
                  <View style={{ flex: 1 }}>
                    <TextInput style={styles.input} value={item.text} onChangeText={v => updateTemplateItem(idx, 'text', v)} placeholder="Checklist item text" placeholderTextColor={COLORS.textSecondary} />
                    <Pressable style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} onPress={() => updateTemplateItem(idx, 'is_critical', !item.is_critical)}>
                      <View style={[styles.miniCheckbox, item.is_critical && styles.miniCheckboxActive]}>
                        {item.is_critical && <Text style={{ color: COLORS.text, fontSize: 10 }}>&#10003;</Text>}
                      </View>
                      <Text style={[styles.criticalToggle, item.is_critical && { color: COLORS.error }]}>Critical</Text>
                    </Pressable>
                  </View>
                  <Pressable style={styles.removeBtn} onPress={() => removeTemplateItem(idx)}>
                    <Text style={styles.removeBtnText}>X</Text>
                  </Pressable>
                </View>
              ))}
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
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  headerTitle: { color: COLORS.text, fontSize: 24, fontWeight: 'bold', flex: 1 },
  pctText: { color: COLORS.accent, fontSize: 18, fontWeight: 'bold' },

  viewBtn: { paddingHorizontal: 10, paddingVertical: 7, borderRadius: 6, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  viewBtnActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  viewBtnText: { color: COLORS.textSecondary, fontSize: 11, fontWeight: '600' },
  viewBtnTextActive: { color: COLORS.text },

  dateNav: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 20, paddingVertical: 8 },
  dateNavBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: COLORS.card, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  dateNavBtnText: { color: COLORS.text, fontSize: 20, fontWeight: 'bold' },
  dateNavLabel: { color: COLORS.text, fontSize: 16, fontWeight: '600' },

  statsRow: { flexDirection: 'row', paddingHorizontal: 12, gap: 8, marginBottom: 8 },
  statCard: { flex: 1, backgroundColor: COLORS.card, borderRadius: 8, padding: 10, alignItems: 'center', borderWidth: 1, borderColor: COLORS.border },
  statValue: { color: COLORS.text, fontSize: 18, fontWeight: 'bold' },
  statLabel: { color: COLORS.textSecondary, fontSize: 10, marginTop: 2 },

  errorBanner: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: COLORS.error + '22', marginHorizontal: 12, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  errorText: { color: COLORS.error, fontSize: 13, flex: 1 },
  retryText: { color: COLORS.accent, fontSize: 13, fontWeight: '700' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { color: COLORS.textSecondary, fontSize: 14 },
  listContent: { padding: 12, gap: 10, paddingBottom: 32 },
  emptyState: { alignItems: 'center', paddingVertical: 48 },
  emptyIcon: { fontSize: 40, marginBottom: 12 },
  emptyTitle: { color: COLORS.textSecondary, fontSize: 16, fontWeight: '600' },
  emptySub: { color: '#555', fontSize: 13, marginTop: 4 },
  emptyHint: { color: COLORS.textSecondary, fontSize: 13, fontStyle: 'italic', marginBottom: 12 },

  // Checklist card
  checklistCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: COLORS.border },
  checklistHeader: { flexDirection: 'row', alignItems: 'flex-start' },
  checklistName: { color: COLORS.text, fontSize: 16, fontWeight: 'bold' },
  typeBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4 },
  typeBadgeText: { fontSize: 11, fontWeight: '600' },
  assignedText: { color: COLORS.textSecondary, fontSize: 11, alignSelf: 'center' },
  pctBig: { fontSize: 20, fontWeight: 'bold' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, marginTop: 4 },
  statusBadgeText: { fontSize: 10, fontWeight: '700' },

  progressBarBg: { height: 4, backgroundColor: COLORS.border, borderRadius: 2 },
  progressBarFill: { height: 4, borderRadius: 2 },
  progressLabel: { color: COLORS.textSecondary, fontSize: 12, textAlign: 'center', marginVertical: 8 },

  // Checklist item
  checkItem: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: COLORS.card, borderRadius: 10, padding: 14, marginBottom: 6, borderWidth: 1, borderColor: COLORS.border },
  checkItemCritical: { borderColor: COLORS.error + '66' },
  checkbox: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: COLORS.border, justifyContent: 'center', alignItems: 'center' },
  checkboxDone: { backgroundColor: COLORS.success, borderColor: COLORS.success },
  checkmark: { color: COLORS.text, fontSize: 14, fontWeight: 'bold' },
  checkItemText: { color: COLORS.text, fontSize: 14 },
  completedText: { textDecorationLine: 'line-through', opacity: 0.5 },
  criticalLabel: { color: COLORS.error, fontSize: 10, fontWeight: '700', marginTop: 2 },
  checkItemNotes: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },

  completeBarContainer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 16, backgroundColor: COLORS.background },
  completeBtn: { backgroundColor: COLORS.success, borderRadius: 10, paddingVertical: 14, alignItems: 'center' },
  completeBtnText: { color: COLORS.text, fontSize: 16, fontWeight: 'bold' },

  // Template card
  templateCard: { backgroundColor: COLORS.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: COLORS.border },
  templateHeader: { flexDirection: 'row', alignItems: 'center' },
  templateName: { color: COLORS.text, fontSize: 15, fontWeight: 'bold' },
  templateItemCount: { color: COLORS.textSecondary, fontSize: 11, alignSelf: 'center' },
  templateActions: { flexDirection: 'row', gap: 6, marginTop: 10 },
  templateActionBtn: { flex: 1, borderRadius: 6, paddingVertical: 8, alignItems: 'center' },
  templateActionText: { fontSize: 12, fontWeight: '700' },

  generateTemplateBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  generateTemplateBtnText: { color: COLORS.text, fontSize: 14, fontWeight: '600' },

  sectionTitle: { color: COLORS.text, fontSize: 15, fontWeight: '700' },

  // Modal
  modalContainer: { flex: 1, backgroundColor: COLORS.background },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  modalTitle: { color: COLORS.text, fontSize: 17, fontWeight: 'bold' },
  modalCancel: { color: COLORS.textSecondary, fontSize: 15 },
  modalSave: { color: COLORS.accent, fontSize: 15, fontWeight: '700' },
  fieldLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: 6, marginTop: 4 },
  input: { backgroundColor: COLORS.card, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, color: COLORS.text, fontSize: 14, borderWidth: 1, borderColor: COLORS.border, marginBottom: 12 },
  chipBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  chipBtnActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  chipBtnText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  chipBtnTextActive: { color: COLORS.text },
  addSmallBtn: { backgroundColor: COLORS.accent + '33', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  addSmallBtnText: { color: COLORS.accent, fontSize: 12, fontWeight: '700' },
  templateItemForm: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  miniCheckbox: { width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: COLORS.border, justifyContent: 'center', alignItems: 'center' },
  miniCheckboxActive: { backgroundColor: COLORS.error, borderColor: COLORS.error },
  criticalToggle: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  removeBtn: { width: 32, height: 32, borderRadius: 6, backgroundColor: COLORS.error + '22', justifyContent: 'center', alignItems: 'center' },
  removeBtnText: { color: COLORS.error, fontSize: 14, fontWeight: 'bold' },
});
