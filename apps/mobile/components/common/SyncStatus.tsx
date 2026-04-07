import React from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { useSync } from '@/contexts/SyncContext';

export function SyncStatus() {
  const { syncStatus, lastSyncAt, isOnline, triggerSync } = useSync();

  const statusColor =
    syncStatus === 'synced'
      ? '#00c853'
      : syncStatus === 'error'
        ? '#ef5350'
        : syncStatus === 'syncing'
          ? '#ffa726'
          : '#8888aa';

  const statusLabel =
    syncStatus === 'synced'
      ? 'Synced'
      : syncStatus === 'syncing'
        ? 'Syncing...'
        : syncStatus === 'error'
          ? 'Sync error'
          : 'Idle';

  const lastSyncLabel = lastSyncAt
    ? `Last: ${lastSyncAt.toLocaleTimeString()}`
    : 'Never synced';

  return (
    <Pressable style={styles.container} onPress={triggerSync} disabled={!isOnline}>
      <View style={[styles.dot, { backgroundColor: statusColor }]} />
      {syncStatus === 'syncing' && (
        <ActivityIndicator size="small" color="#ffa726" style={styles.spinner} />
      )}
      <View>
        <Text style={styles.status}>{statusLabel}</Text>
        <Text style={styles.lastSync}>{lastSyncLabel}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  spinner: {
    marginRight: 4,
  },
  status: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  lastSync: {
    color: '#8888aa',
    fontSize: 10,
  },
});
