import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, Pressable, FlatList, ScrollView, Switch,
  StyleSheet, SafeAreaView, RefreshControl, ActivityIndicator, Alert, Share,
} from 'react-native';
import { useApi } from '@/hooks/useApi';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Backup {
  id: number;
  filename: string;
  size: number;
  created_at: string;
  type: 'manual' | 'auto';
  status: 'completed' | 'in_progress' | 'failed';
  tables?: string[];
}

interface AutoBackupSettings {
  enabled: boolean;
  frequency: 'daily' | 'weekly';
  last_backup?: string;
  next_scheduled?: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e', card: '#16213e', accent: '#6c63ff', text: '#ffffff',
  textSecondary: '#8888aa', success: '#00c853', warning: '#ffa726',
  error: '#ef5350', border: '#2d2d44',
};

const EXPORT_TABLES = [
  'orders', 'order_items', 'payments', 'customers', 'menu_items',
  'stock_items', 'invoices', 'staff', 'audit_logs', 'settings',
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
export default function BackupRestoreScreen() {
  const api = useApi();
  const [backups, setBackups] = useState<Backup[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Auto-backup settings
  const [autoBackup, setAutoBackup] = useState<AutoBackupSettings>({
    enabled: false, frequency: 'daily',
  });

  // Export settings
  const [showExport, setShowExport] = useState(false);
  const [exportFormat, setExportFormat] = useState<'csv' | 'json'>('csv');
  const [selectedTables, setSelectedTables] = useState<string[]>(['orders', 'payments']);
  const [exporting, setExporting] = useState(false);

  // --------------------------------------------------
  // Fetch
  // --------------------------------------------------
  const fetchBackups = useCallback(async () => {
    try {
      setError(null);
      const [backupsRes, settingsRes] = await Promise.all([
        api.get('/backups').catch(() => ({ data: [] })),
        api.get('/backups/settings').catch(() => ({ data: { enabled: false, frequency: 'daily' } })),
      ]);
      setBackups(backupsRes.data || []);
      setAutoBackup(settingsRes.data || { enabled: false, frequency: 'daily' });
    } catch (err: any) {
      setError(err.message || 'Failed to load backups');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { fetchBackups(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchBackups();
    setRefreshing(false);
  }, [fetchBackups]);

  // --------------------------------------------------
  // Create backup
  // --------------------------------------------------
  const createBackup = async () => {
    setCreating(true);
    try {
      await api.post('/backups');
      Alert.alert('Success', 'Backup created successfully');
      fetchBackups();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to create backup');
    } finally {
      setCreating(false);
    }
  };

  // --------------------------------------------------
  // Restore
  // --------------------------------------------------
  const restoreBackup = (backup: Backup) => {
    Alert.alert(
      'Restore Backup',
      'WARNING: This will replace all current data with the backup data. This action cannot be undone.\n\nAre you absolutely sure?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore', style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Final Confirmation',
              'Type RESTORE to confirm this action.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Confirm Restore', style: 'destructive',
                  onPress: async () => {
                    try {
                      await api.post(`/backups/${backup.id}/restore`);
                      Alert.alert('Success', 'Data restored from backup. Please restart the app.');
                    } catch (err: any) {
                      Alert.alert('Error', err.response?.data?.error || 'Restore failed');
                    }
                  },
                },
              ]
            );
          },
        },
      ]
    );
  };

  // --------------------------------------------------
  // Delete backup
  // --------------------------------------------------
  const deleteBackup = (id: number) => {
    Alert.alert('Delete Backup', 'Remove this backup?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/backups/${id}`);
            fetchBackups();
          } catch (err: any) {
            Alert.alert('Error', err.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  // --------------------------------------------------
  // Auto-backup settings
  // --------------------------------------------------
  const updateAutoBackup = async (settings: Partial<AutoBackupSettings>) => {
    const updated = { ...autoBackup, ...settings };
    setAutoBackup(updated);
    try {
      await api.put('/backups/settings', updated);
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to update settings');
    }
  };

  // --------------------------------------------------
  // Export
  // --------------------------------------------------
  const toggleTable = (table: string) => {
    setSelectedTables((prev) =>
      prev.includes(table) ? prev.filter((t) => t !== table) : [...prev, table]
    );
  };

  const exportData = async () => {
    if (selectedTables.length === 0) {
      Alert.alert('Error', 'Select at least one table');
      return;
    }
    setExporting(true);
    try {
      const res = await api.post('/backups/export', {
        format: exportFormat,
        tables: selectedTables,
      });
      const content = typeof res.data === 'string' ? res.data : JSON.stringify(res.data, null, 2);
      await Share.share({
        message: content,
        title: `export-${new Date().toISOString().split('T')[0]}.${exportFormat}`,
      });
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Export failed');
    } finally {
      setExporting(false);
    }
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  const lastBackup = backups.length > 0 ? backups[0] : null;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />
        }
      >
        {/* Last Backup Info */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Last Backup</Text>
          {lastBackup ? (
            <View>
              <Text style={styles.lastBackupDate}>
                {new Date(lastBackup.created_at).toLocaleString()}
              </Text>
              <Text style={styles.lastBackupInfo}>
                {formatBytes(lastBackup.size)} | {lastBackup.type} | {lastBackup.status}
              </Text>
            </View>
          ) : (
            <Text style={styles.noBackup}>No backups yet</Text>
          )}
        </View>

        {/* Create Backup */}
        <Pressable
          style={[styles.primaryBtn, creating && styles.btnDisabled]}
          onPress={createBackup}
          disabled={creating}
        >
          {creating ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.primaryBtnText}>Create Backup Now</Text>
          )}
        </Pressable>

        {/* Auto-Backup Settings */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Auto-Backup</Text>
          <View style={styles.card}>
            <View style={styles.toggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.settingLabel}>Enable Auto-Backup</Text>
                <Text style={styles.settingDesc}>
                  Automatically create backups on schedule
                </Text>
              </View>
              <Switch
                value={autoBackup.enabled}
                onValueChange={(v) => updateAutoBackup({ enabled: v })}
                trackColor={{ false: COLORS.border, true: COLORS.accent + '88' }}
                thumbColor={autoBackup.enabled ? COLORS.accent : '#666'}
              />
            </View>
            {autoBackup.enabled && (
              <View style={styles.frequencyRow}>
                <Text style={styles.settingLabel}>Frequency</Text>
                <View style={styles.chipRow}>
                  {(['daily', 'weekly'] as const).map((freq) => (
                    <Pressable
                      key={freq}
                      style={[styles.chip, autoBackup.frequency === freq && styles.chipActive]}
                      onPress={() => updateAutoBackup({ frequency: freq })}
                    >
                      <Text style={[styles.chipText, autoBackup.frequency === freq && styles.chipTextActive]}>
                        {freq.charAt(0).toUpperCase() + freq.slice(1)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
            {autoBackup.next_scheduled && (
              <Text style={styles.nextScheduled}>
                Next: {new Date(autoBackup.next_scheduled).toLocaleString()}
              </Text>
            )}
          </View>
        </View>

        {/* Export Data */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Export Data</Text>
          <View style={styles.card}>
            <Text style={styles.settingLabel}>Format</Text>
            <View style={[styles.chipRow, { marginTop: 8, marginBottom: 12 }]}>
              {(['csv', 'json'] as const).map((fmt) => (
                <Pressable
                  key={fmt}
                  style={[styles.chip, exportFormat === fmt && styles.chipActive]}
                  onPress={() => setExportFormat(fmt)}
                >
                  <Text style={[styles.chipText, exportFormat === fmt && styles.chipTextActive]}>
                    {fmt.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.settingLabel}>Tables</Text>
            <View style={styles.tableGrid}>
              {EXPORT_TABLES.map((table) => (
                <Pressable
                  key={table}
                  style={[styles.tableChip, selectedTables.includes(table) && styles.tableChipActive]}
                  onPress={() => toggleTable(table)}
                >
                  <Text style={[styles.tableChipText, selectedTables.includes(table) && styles.tableChipTextActive]}>
                    {table.replace('_', ' ')}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              style={[styles.exportBtn, exporting && styles.btnDisabled]}
              onPress={exportData}
              disabled={exporting}
            >
              <Text style={styles.exportBtnText}>
                {exporting ? 'Exporting...' : 'Export Data'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Backup History */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Backup History ({backups.length})</Text>
          {loading ? (
            <ActivityIndicator size="large" color={COLORS.accent} />
          ) : error ? (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : backups.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyIcon}>Bk</Text>
              <Text style={styles.emptyTitle}>No Backups</Text>
              <Text style={styles.emptySubtitle}>Create your first backup above</Text>
            </View>
          ) : (
            backups.map((backup) => (
              <View key={backup.id} style={styles.backupCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.backupFilename}>{backup.filename}</Text>
                  <Text style={styles.backupInfo}>
                    {new Date(backup.created_at).toLocaleString()} | {formatBytes(backup.size)} | {backup.type}
                  </Text>
                  <View style={[styles.statusBadge, {
                    backgroundColor: backup.status === 'completed' ? COLORS.success + '22'
                      : backup.status === 'failed' ? COLORS.error + '22' : COLORS.warning + '22',
                  }]}>
                    <Text style={[styles.statusText, {
                      color: backup.status === 'completed' ? COLORS.success
                        : backup.status === 'failed' ? COLORS.error : COLORS.warning,
                    }]}>
                      {backup.status}
                    </Text>
                  </View>
                </View>
                <View style={styles.backupActions}>
                  {backup.status === 'completed' && (
                    <Pressable
                      style={[styles.backupBtn, { backgroundColor: COLORS.warning + '22' }]}
                      onPress={() => restoreBackup(backup)}
                    >
                      <Text style={[styles.backupBtnText, { color: COLORS.warning }]}>Restore</Text>
                    </Pressable>
                  )}
                  <Pressable
                    style={[styles.backupBtn, { backgroundColor: COLORS.error + '22' }]}
                    onPress={() => deleteBackup(backup.id)}
                  >
                    <Text style={[styles.backupBtnText, { color: COLORS.error }]}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { padding: 16 },
  card: {
    backgroundColor: COLORS.card, borderRadius: 12, padding: 16,
    borderWidth: 1, borderColor: COLORS.border,
  },
  cardTitle: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', marginBottom: 8 },
  lastBackupDate: { color: COLORS.text, fontSize: 16, fontWeight: '700' },
  lastBackupInfo: { color: COLORS.textSecondary, fontSize: 13, marginTop: 4 },
  noBackup: { color: COLORS.textSecondary, fontSize: 14, fontStyle: 'italic' },
  primaryBtn: {
    backgroundColor: COLORS.accent, paddingVertical: 14, borderRadius: 12,
    alignItems: 'center', marginTop: 12,
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  btnDisabled: { opacity: 0.6 },
  section: { marginTop: 20 },
  sectionTitle: {
    color: COLORS.textSecondary, fontSize: 12, fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8,
  },
  toggleRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 12,
  },
  settingLabel: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  settingDesc: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  frequencyRow: { marginTop: 8 },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: {
    paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10,
    backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border,
  },
  chipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  chipText: { color: COLORS.textSecondary, fontSize: 13, fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  nextScheduled: { color: COLORS.success, fontSize: 12, marginTop: 12 },
  tableGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 12 },
  tableChip: {
    paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
    backgroundColor: COLORS.background, borderWidth: 1, borderColor: COLORS.border,
  },
  tableChipActive: { backgroundColor: COLORS.accent + '33', borderColor: COLORS.accent },
  tableChipText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600', textTransform: 'capitalize' },
  tableChipTextActive: { color: COLORS.accent },
  exportBtn: {
    backgroundColor: COLORS.accent, paddingVertical: 12, borderRadius: 10,
    alignItems: 'center',
  },
  exportBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  errorContainer: { padding: 16, alignItems: 'center' },
  errorText: { color: COLORS.error, fontSize: 14 },
  emptyState: { alignItems: 'center', paddingVertical: 40 },
  emptyIcon: {
    fontSize: 28, fontWeight: '700', color: COLORS.accent,
    backgroundColor: COLORS.accent + '22', width: 56, height: 56,
    borderRadius: 28, textAlign: 'center', lineHeight: 56, marginBottom: 12,
  },
  emptyTitle: { color: COLORS.text, fontSize: 18, fontWeight: '700' },
  emptySubtitle: { color: COLORS.textSecondary, fontSize: 14, marginTop: 4 },
  backupCard: {
    backgroundColor: COLORS.card, borderRadius: 12, padding: 14, marginBottom: 8,
    borderWidth: 1, borderColor: COLORS.border,
    flexDirection: 'row', alignItems: 'center',
  },
  backupFilename: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  backupInfo: { color: COLORS.textSecondary, fontSize: 12, marginTop: 4 },
  statusBadge: {
    alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2,
    borderRadius: 6, marginTop: 6,
  },
  statusText: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  backupActions: { gap: 6 },
  backupBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  backupBtnText: { fontSize: 12, fontWeight: '700' },
});
