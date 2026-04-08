import React from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';

import { useTheme, typography, spacing, radius } from '@/lib/theme';
interface LoadingScreenProps {
  message?: string;
}

export function LoadingScreen({ message = 'Loading...' }: LoadingScreenProps) {
  const theme = useTheme();
  const styles = createStyles(theme);
  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color={theme.accent} />
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  message: {
    color: theme.textSecondary,
    fontSize: 16,
  },
});
