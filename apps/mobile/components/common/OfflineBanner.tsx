import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useSync } from '@/contexts/SyncContext';
import { useTheme, typography, spacing, radius } from '@/lib/theme';

export function OfflineBanner() {
  const { isOnline, pendingChanges } = useSync();
  const theme = useTheme();

  if (isOnline) return null;

  return (
    <View style={[styles.banner, { backgroundColor: theme.warning }]}>
      <Text style={[styles.text, { color: theme.background }]}>
        You are offline
        {pendingChanges > 0 ? ` (${pendingChanges} changes pending)` : ''}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  text: {
    fontSize: 13,
    fontWeight: '600',
  },
});
