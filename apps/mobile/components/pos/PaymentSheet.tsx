import React, { useState } from 'react';
import { View, Text, Pressable, Modal, StyleSheet, ActivityIndicator } from 'react-native';

import { useTheme, typography, spacing, radius } from '@/lib/theme';
type PaymentMethod = 'cash' | 'card' | 'mobile';

interface PaymentSheetProps {
  visible: boolean;
  total: number;
  onClose: () => void;
  onPayment: (method: PaymentMethod) => Promise<void>;
}

const METHODS: { key: PaymentMethod; label: string; icon: string }[] = [
  { key: 'cash', label: 'Cash', icon: '$' },
  { key: 'card', label: 'Card', icon: 'C' },
  { key: 'mobile', label: 'Mobile', icon: 'M' },
];

export function PaymentSheet({ visible, total, onClose, onPayment }: PaymentSheetProps) {
  const theme = useTheme();
  const styles = createStyles(theme);
  const [processing, setProcessing] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(null);

  async function handlePayment(method: PaymentMethod) {
    setSelectedMethod(method);
    setProcessing(true);
    try {
      await onPayment(method);
    } finally {
      setProcessing(false);
      setSelectedMethod(null);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Payment</Text>
          <Pressable onPress={onClose} disabled={processing}>
            <Text style={styles.closeText}>Cancel</Text>
          </Pressable>
        </View>

        <View style={styles.totalSection}>
          <Text style={styles.totalLabel}>Total Due</Text>
          <Text style={styles.totalAmount}>${total.toFixed(2)}</Text>
        </View>

        <View style={styles.methods}>
          {METHODS.map(({ key, label, icon }) => (
            <Pressable
              key={key}
              style={({ pressed }) => [
                styles.methodCard,
                pressed && styles.methodCardPressed,
                selectedMethod === key && styles.methodCardSelected,
              ]}
              onPress={() => handlePayment(key)}
              disabled={processing}
            >
              {processing && selectedMethod === key ? (
                <ActivityIndicator color={theme.accent} size="large" />
              ) : (
                <>
                  <View style={styles.methodIcon}>
                    <Text style={styles.methodIconText}>{icon}</Text>
                  </View>
                  <Text style={styles.methodLabel}>{label}</Text>
                </>
              )}
            </Pressable>
          ))}
        </View>

        {processing && (
          <Text style={styles.processingText}>Processing payment...</Text>
        )}
      </View>
    </Modal>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.background,
    padding: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 32,
  },
  title: {
    color: theme.text,
    fontSize: 24,
    fontWeight: 'bold',
  },
  closeText: {
    color: theme.error,
    fontSize: 16,
    fontWeight: '600',
  },
  totalSection: {
    alignItems: 'center',
    marginBottom: 40,
  },
  totalLabel: {
    color: theme.textSecondary,
    fontSize: 16,
  },
  totalAmount: {
    color: theme.text,
    fontSize: 48,
    fontWeight: 'bold',
    marginTop: 8,
  },
  methods: {
    flexDirection: 'row',
    gap: 16,
    justifyContent: 'center',
  },
  methodCard: {
    flex: 1,
    backgroundColor: theme.surface,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: theme.border,
    minHeight: 120,
    justifyContent: 'center',
  },
  methodCardPressed: {
    borderColor: theme.accent,
  },
  methodCardSelected: {
    borderColor: theme.accent,
    backgroundColor: theme.surfaceLight,
  },
  methodIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  methodIconText: {
    color: theme.accent,
    fontSize: 20,
    fontWeight: 'bold',
  },
  methodLabel: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '600',
  },
  processingText: {
    color: theme.textSecondary,
    textAlign: 'center',
    marginTop: 24,
    fontSize: 14,
  },
});
