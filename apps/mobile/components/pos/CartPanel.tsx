import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet } from 'react-native';

import { useTheme, typography, spacing, radius } from '@/lib/theme';
interface CartItem {
  id: number;
  name: string;
  price: number;
  quantity: number;
  modifiers?: string[];
}

interface CartPanelProps {
  items: CartItem[];
  onIncrement: (id: number) => void;
  onDecrement: (id: number) => void;
  onRemove: (id: number) => void;
  onPay: () => void;
  onClear: () => void;
}

export function CartPanel({
  items,
  onIncrement,
  onDecrement,
  onRemove,
  onPay,
  onClear,
}: CartPanelProps) {
  const theme = useTheme();
  const styles = createStyles(theme);
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const tax = subtotal * 0.1; // 10% tax placeholder
  const total = subtotal + tax;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Current Order</Text>
        {items.length > 0 && (
          <Pressable onPress={onClear}>
            <Text style={styles.clearText}>Clear</Text>
          </Pressable>
        )}
      </View>

      {items.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>No items in order</Text>
          <Text style={styles.emptySubtext}>Tap menu items to add them</Text>
        </View>
      ) : (
        <>
          <ScrollView style={styles.itemList} showsVerticalScrollIndicator={false}>
            {items.map((item) => (
              <View key={item.id} style={styles.itemRow}>
                <View style={styles.itemInfo}>
                  <Text style={styles.itemName}>{item.name}</Text>
                  {item.modifiers && item.modifiers.length > 0 && (
                    <Text style={styles.modifiers}>
                      {item.modifiers.join(', ')}
                    </Text>
                  )}
                  <Text style={styles.itemPrice}>
                    ${(item.price * item.quantity).toFixed(2)}
                  </Text>
                </View>

                <View style={styles.quantityControls}>
                  <Pressable
                    style={styles.qtyButton}
                    onPress={() =>
                      item.quantity === 1
                        ? onRemove(item.id)
                        : onDecrement(item.id)
                    }
                  >
                    <Text style={styles.qtyButtonText}>-</Text>
                  </Pressable>
                  <Text style={styles.qtyText}>{item.quantity}</Text>
                  <Pressable
                    style={styles.qtyButton}
                    onPress={() => onIncrement(item.id)}
                  >
                    <Text style={styles.qtyButtonText}>+</Text>
                  </Pressable>
                </View>
              </View>
            ))}
          </ScrollView>

          <View style={styles.totals}>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Subtotal</Text>
              <Text style={styles.totalValue}>${subtotal.toFixed(2)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Tax (10%)</Text>
              <Text style={styles.totalValue}>${tax.toFixed(2)}</Text>
            </View>
            <View style={[styles.totalRow, styles.grandTotalRow]}>
              <Text style={styles.grandTotalLabel}>Total</Text>
              <Text style={styles.grandTotalValue}>${total.toFixed(2)}</Text>
            </View>
          </View>

          <Pressable
            style={({ pressed }) => [styles.payButton, pressed && styles.payButtonPressed]}
            onPress={onPay}
          >
            <Text style={styles.payButtonText}>Pay ${total.toFixed(2)}</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    backgroundColor: theme.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 16,
    maxHeight: '60%',
    borderTopWidth: 1,
    borderColor: theme.border,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    color: theme.text,
    fontSize: 18,
    fontWeight: 'bold',
  },
  clearText: {
    color: theme.error,
    fontSize: 14,
    fontWeight: '600',
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  emptyText: {
    color: theme.textSecondary,
    fontSize: 16,
  },
  emptySubtext: {
    color: theme.textSecondary,
    fontSize: 13,
    marginTop: 4,
  },
  itemList: {
    maxHeight: 200,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.border,
  },
  itemInfo: {
    flex: 1,
  },
  itemName: {
    color: theme.text,
    fontSize: 14,
    fontWeight: '600',
  },
  modifiers: {
    color: theme.textSecondary,
    fontSize: 11,
    marginTop: 2,
  },
  itemPrice: {
    color: theme.accent,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  quantityControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  qtyButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: theme.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
  qtyButtonText: {
    color: theme.text,
    fontSize: 18,
    fontWeight: 'bold',
  },
  qtyText: {
    color: theme.text,
    fontSize: 16,
    fontWeight: '600',
    minWidth: 20,
    textAlign: 'center',
  },
  totals: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.border,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  totalLabel: {
    color: theme.textSecondary,
    fontSize: 14,
  },
  totalValue: {
    color: theme.text,
    fontSize: 14,
  },
  grandTotalRow: {
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: theme.border,
  },
  grandTotalLabel: {
    color: theme.text,
    fontSize: 18,
    fontWeight: 'bold',
  },
  grandTotalValue: {
    color: theme.accent,
    fontSize: 18,
    fontWeight: 'bold',
  },
  payButton: {
    backgroundColor: theme.accent,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 16,
  },
  payButtonPressed: {
    backgroundColor: '#5a52e0',
  },
  payButtonText: {
    color: theme.text,
    fontSize: 18,
    fontWeight: 'bold',
  },
});
