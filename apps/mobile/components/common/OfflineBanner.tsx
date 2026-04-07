import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useSync } from '@/contexts/SyncContext';

export function OfflineBanner() {
  const { isOnline, pendingChanges } = useSync();

  if (isOnline) return null;

  return (
    <View style={styles.banner}>
      <Text style={styles.text}>
        You are offline
        {pendingChanges > 0 ? ` (${pendingChanges} changes pending)` : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: '#ffa726',
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  text: {
    color: '#1a1a2e',
    fontSize: 13,
    fontWeight: '600',
  },
});
