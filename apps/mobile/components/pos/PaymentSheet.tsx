import React, { useState } from 'react';
import { View, Text, Pressable, Modal, StyleSheet, ActivityIndicator } from 'react-native';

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
                <ActivityIndicator color="#6c63ff" size="large" />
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1a1a2e',
    padding: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 32,
  },
  title: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
  },
  closeText: {
    color: '#ef5350',
    fontSize: 16,
    fontWeight: '600',
  },
  totalSection: {
    alignItems: 'center',
    marginBottom: 40,
  },
  totalLabel: {
    color: '#8888aa',
    fontSize: 16,
  },
  totalAmount: {
    color: '#fff',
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
    backgroundColor: '#16213e',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#2d2d44',
    minHeight: 120,
    justifyContent: 'center',
  },
  methodCardPressed: {
    borderColor: '#6c63ff',
  },
  methodCardSelected: {
    borderColor: '#6c63ff',
    backgroundColor: '#1e2d4f',
  },
  methodIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#2d2d44',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  methodIconText: {
    color: '#6c63ff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  methodLabel: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  processingText: {
    color: '#8888aa',
    textAlign: 'center',
    marginTop: 24,
    fontSize: 14,
  },
});
