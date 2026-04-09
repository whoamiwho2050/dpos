import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  FlatList,
  Pressable,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Modal,
} from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import * as api from '@/lib/api';

interface CartItem {
  menu_item_id: number;
  name: string;
  price_cents: number;
  quantity: number;
  notes?: string;
}

export default function TakeawayScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const [venue, setVenue] = useState<any>(null);
  const [categories, setCategories] = useState<any[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkoutVisible, setCheckoutVisible] = useState(false);
  const [specialInstructions, setSpecialInstructions] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'wallet' | 'stripe'>('wallet');
  const [placing, setPlacing] = useState(false);

  const fetchData = useCallback(async () => {
    if (!slug) return;
    try {
      const [venueRes, menuRes] = await Promise.all([
        api.getVenueBySlug(slug),
        api.getVenueMenu(slug),
      ]);
      setVenue(venueRes);
      setCategories(menuRes.categories || []);
    } catch {
      Alert.alert('Error', 'Could not load menu.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const addToCart = (item: any) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.menu_item_id === item.id);
      if (existing) {
        return prev.map((c) =>
          c.menu_item_id === item.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [
        ...prev,
        {
          menu_item_id: item.id,
          name: item.name,
          price_cents: item.price_cents,
          quantity: 1,
        },
      ];
    });
  };

  const removeFromCart = (menuItemId: number) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.menu_item_id === menuItemId);
      if (existing && existing.quantity > 1) {
        return prev.map((c) =>
          c.menu_item_id === menuItemId ? { ...c, quantity: c.quantity - 1 } : c
        );
      }
      return prev.filter((c) => c.menu_item_id !== menuItemId);
    });
  };

  const getItemQuantity = (menuItemId: number): number => {
    return cart.find((c) => c.menu_item_id === menuItemId)?.quantity || 0;
  };

  const subtotalCents = cart.reduce((sum, item) => sum + item.price_cents * item.quantity, 0);
  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handlePlaceOrder = async () => {
    if (!venue || cart.length === 0) return;

    setPlacing(true);
    try {
      const result = await api.createOrder({
        venue_id: venue.id,
        payment_method: paymentMethod,
        special_instructions: specialInstructions.trim() || undefined,
        items: cart.map((c) => ({
          menu_item_id: c.menu_item_id,
          quantity: c.quantity,
          notes: c.notes,
        })),
      });
      setCheckoutVisible(false);
      setCart([]);
      Alert.alert('Order Placed!', 'Your takeaway order has been submitted.', [
        {
          text: 'Track Order',
          onPress: () => router.replace(`/orders/${result.order.id}`),
        },
      ]);
    } catch (err: any) {
      const message = err.response?.data?.error || err.message || 'Failed to place order.';
      Alert.alert('Order Failed', message);
    } finally {
      setPlacing(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FF6B35" />
      </View>
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerTitle: venue?.name ? `${venue.name} - Takeaway` : 'Order Takeaway' }} />

      <View style={styles.container}>
        <ScrollView style={styles.menuScroll}>
          {categories.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>No menu items available for takeaway.</Text>
            </View>
          ) : (
            categories.map((category: any) => (
              <View key={category.id} style={styles.categorySection}>
                <Text style={styles.categoryName}>{category.name}</Text>
                {(category.items || []).map((item: any) => {
                  const qty = getItemQuantity(item.id);
                  return (
                    <View key={item.id} style={styles.menuItem}>
                      <View style={styles.menuItemInfo}>
                        <Text style={styles.menuItemName}>{item.name}</Text>
                        {item.description && (
                          <Text style={styles.menuItemDesc} numberOfLines={2}>{item.description}</Text>
                        )}
                        <Text style={styles.menuItemPrice}>${(item.price_cents / 100).toFixed(2)}</Text>
                      </View>
                      <View style={styles.quantityControls}>
                        {qty > 0 && (
                          <>
                            <Pressable style={styles.qtyButton} onPress={() => removeFromCart(item.id)}>
                              <Text style={styles.qtyButtonText}>-</Text>
                            </Pressable>
                            <Text style={styles.qtyText}>{qty}</Text>
                          </>
                        )}
                        <Pressable style={styles.addButton} onPress={() => addToCart(item)}>
                          <Text style={styles.addButtonText}>+</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            ))
          )}
          <View style={{ height: 100 }} />
        </ScrollView>

        {/* Cart Bar */}
        {cart.length > 0 && (
          <Pressable style={styles.cartBar} onPress={() => setCheckoutVisible(true)}>
            <View style={styles.cartBadge}>
              <Text style={styles.cartBadgeText}>{totalItems}</Text>
            </View>
            <Text style={styles.cartText}>View Cart</Text>
            <Text style={styles.cartTotal}>${(subtotalCents / 100).toFixed(2)}</Text>
          </Pressable>
        )}

        {/* Checkout Modal */}
        <Modal visible={checkoutVisible} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Your Order</Text>

              {/* Cart Items */}
              <ScrollView style={styles.cartItems}>
                {cart.map((item) => (
                  <View key={item.menu_item_id} style={styles.cartItem}>
                    <View style={styles.cartItemInfo}>
                      <Text style={styles.cartItemName}>{item.name}</Text>
                      <Text style={styles.cartItemPrice}>
                        ${(item.price_cents / 100).toFixed(2)} x {item.quantity}
                      </Text>
                    </View>
                    <Text style={styles.cartItemTotal}>
                      ${((item.price_cents * item.quantity) / 100).toFixed(2)}
                    </Text>
                  </View>
                ))}
              </ScrollView>

              {/* Total */}
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Total</Text>
                <Text style={styles.totalValue}>${(subtotalCents / 100).toFixed(2)}</Text>
              </View>

              {/* Special Instructions */}
              <TextInput
                style={styles.instructionsInput}
                placeholder="Special instructions (optional)"
                placeholderTextColor="#bbb"
                value={specialInstructions}
                onChangeText={setSpecialInstructions}
                multiline
              />

              {/* Payment Method */}
              <View style={styles.paymentSection}>
                <Text style={styles.paymentTitle}>Payment</Text>
                <View style={styles.paymentRow}>
                  <Pressable
                    style={[styles.paymentOption, paymentMethod === 'wallet' && styles.paymentActive]}
                    onPress={() => setPaymentMethod('wallet')}
                  >
                    <Text style={[styles.paymentText, paymentMethod === 'wallet' && styles.paymentTextActive]}>
                      Wallet
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.paymentOption, paymentMethod === 'stripe' && styles.paymentActive]}
                    onPress={() => setPaymentMethod('stripe')}
                  >
                    <Text style={[styles.paymentText, paymentMethod === 'stripe' && styles.paymentTextActive]}>
                      Card
                    </Text>
                  </Pressable>
                </View>
              </View>

              {/* Place Order */}
              <Pressable
                style={[styles.placeOrderButton, placing && styles.buttonDisabled]}
                onPress={handlePlaceOrder}
                disabled={placing}
              >
                {placing ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.placeOrderText}>
                    Place Order - ${(subtotalCents / 100).toFixed(2)}
                  </Text>
                )}
              </Pressable>

              <Pressable style={styles.closeModal} onPress={() => setCheckoutVisible(false)}>
                <Text style={styles.closeModalText}>Continue Shopping</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f8fa',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f8f8fa',
  },
  menuScroll: {
    flex: 1,
  },
  emptyState: {
    paddingVertical: 60,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 15,
    color: '#888',
  },
  categorySection: {
    marginBottom: 16,
  },
  categoryName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1a1a2e',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  menuItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f5f5f5',
  },
  menuItemInfo: {
    flex: 1,
    marginRight: 12,
  },
  menuItemName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1a1a2e',
  },
  menuItemDesc: {
    fontSize: 12,
    color: '#888',
    marginTop: 2,
  },
  menuItemPrice: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FF6B35',
    marginTop: 4,
  },
  quantityControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  qtyButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f0f0f0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyButtonText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#666',
  },
  qtyText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1a1a2e',
    minWidth: 20,
    textAlign: 'center',
  },
  addButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FF6B35',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addButtonText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
  },
  // Cart Bar
  cartBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FF6B35',
    padding: 16,
    paddingBottom: 32,
  },
  cartBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  cartBadgeText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  cartText: {
    flex: 1,
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  cartTotal: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    paddingBottom: 40,
    maxHeight: '80%',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 16,
    textAlign: 'center',
  },
  cartItems: {
    maxHeight: 200,
    marginBottom: 12,
  },
  cartItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f5f5f5',
  },
  cartItemInfo: {
    flex: 1,
  },
  cartItemName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1a1a2e',
  },
  cartItemPrice: {
    fontSize: 12,
    color: '#888',
    marginTop: 1,
  },
  cartItemTotal: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderTopWidth: 2,
    borderTopColor: '#1a1a2e',
    marginBottom: 12,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  totalValue: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FF6B35',
  },
  instructionsInput: {
    backgroundColor: '#f5f5f5',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: '#1a1a2e',
    marginBottom: 12,
    minHeight: 48,
    borderWidth: 1,
    borderColor: '#eee',
  },
  paymentSection: {
    marginBottom: 16,
  },
  paymentTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#444',
    marginBottom: 8,
  },
  paymentRow: {
    flexDirection: 'row',
    gap: 10,
  },
  paymentOption: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#eee',
    alignItems: 'center',
  },
  paymentActive: {
    borderColor: '#FF6B35',
    backgroundColor: '#FFF0E8',
  },
  paymentText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#888',
  },
  paymentTextActive: {
    color: '#FF6B35',
  },
  placeOrderButton: {
    backgroundColor: '#FF6B35',
    borderRadius: 10,
    paddingVertical: 16,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  placeOrderText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  closeModal: {
    marginTop: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  closeModalText: {
    color: '#888',
    fontSize: 15,
    fontWeight: '600',
  },
});
