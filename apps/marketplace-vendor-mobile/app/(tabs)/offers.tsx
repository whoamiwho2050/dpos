import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as api from '@/lib/api';

type OfferStatus = 'active' | 'paused' | 'draft' | 'expired';
type DiscountType = 'percent' | 'fixed' | 'time_based';
type OfferType = 'dine_in' | 'takeaway' | 'both';

interface Offer {
  id: number;
  title: string;
  description?: string;
  discount_type: DiscountType;
  discount_value: number;
  min_spend_cents: number | null;
  status: OfferStatus;
  offer_type: OfferType;
  valid_until?: string;
  redemption_count: number;
  max_redemptions: number | null;
}

function formatDiscount(type: DiscountType, value: number): string {
  if (type === 'percent') return `${value}% off`;
  if (type === 'fixed') return `$${(value / 100).toFixed(2)} off`;
  return `${value}% off (dynamic)`;
}

function offerTypeLabel(type: OfferType): string {
  if (type === 'dine_in') return 'Dine-in';
  if (type === 'takeaway') return 'Takeaway';
  return 'Dine-in + Takeaway';
}

export default function OffersScreen() {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [togglingId, setTogglingId] = useState<number | null>(null);

  const fetchOffers = useCallback(async () => {
    try {
      const data = await api.getVendorOffers();
      setOffers(data);
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to load offers.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchOffers();
  }, [fetchOffers]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchOffers();
  }, [fetchOffers]);

  const handleToggle = useCallback(
    async (offer: Offer) => {
      if (offer.status === 'expired' || offer.status === 'draft') {
        Alert.alert(
          'Cannot Toggle',
          offer.status === 'expired'
            ? 'This offer has expired.'
            : 'Draft offers must be activated from the web dashboard.'
        );
        return;
      }

      const newStatus = offer.status === 'active' ? 'paused' : 'active';
      const action = newStatus === 'active' ? 'activate' : 'pause';

      Alert.alert(
        `${action.charAt(0).toUpperCase() + action.slice(1)} Offer`,
        `Are you sure you want to ${action} "${offer.title}"?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: action.charAt(0).toUpperCase() + action.slice(1),
            onPress: async () => {
              setTogglingId(offer.id);
              try {
                const updated = await api.toggleOffer(offer.id);
                setOffers(prev =>
                  prev.map(o => (o.id === offer.id ? { ...o, status: updated.status } : o))
                );
              } catch (err: any) {
                Alert.alert('Error', err.response?.data?.error || 'Failed to toggle offer.');
              } finally {
                setTogglingId(null);
              }
            },
          },
        ]
      );
    },
    []
  );

  const renderOffer = ({ item: offer }: { item: Offer }) => {
    const isActive = offer.status === 'active';
    const isExpired = offer.status === 'expired';
    const isDraft = offer.status === 'draft';
    const toggling = togglingId === offer.id;

    return (
      <View style={[styles.offerCard, isExpired && styles.offerCardDim]}>
        {/* Status indicator */}
        <View style={styles.offerHeader}>
          <View style={styles.offerTitleRow}>
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor: isActive
                    ? '#22c55e'
                    : isExpired
                    ? '#9ca3af'
                    : isDraft
                    ? '#f59e0b'
                    : '#ef4444',
                },
              ]}
            />
            <Text style={styles.offerTitle} numberOfLines={1}>
              {offer.title}
            </Text>
          </View>

          {/* Toggle switch */}
          {!isExpired && !isDraft ? (
            toggling ? (
              <ActivityIndicator size="small" color="#FF6B35" />
            ) : (
              <Switch
                value={isActive}
                onValueChange={() => handleToggle(offer)}
                trackColor={{ false: '#e0e0e0', true: '#FF6B35' }}
                thumbColor="#fff"
              />
            )
          ) : (
            <View style={styles.statusChip}>
              <Text style={styles.statusChipText}>
                {isExpired ? 'Expired' : 'Draft'}
              </Text>
            </View>
          )}
        </View>

        {/* Discount badge */}
        <View style={styles.discountRow}>
          <View style={styles.discountBadge}>
            <Text style={styles.discountText}>
              {formatDiscount(offer.discount_type, offer.discount_value)}
            </Text>
          </View>
          <Text style={styles.offerTypeText}>{offerTypeLabel(offer.offer_type)}</Text>
        </View>

        {/* Stats */}
        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Ionicons name="checkmark-circle-outline" size={14} color="#888" />
            <Text style={styles.statText}>
              {offer.redemption_count}
              {offer.max_redemptions ? ` / ${offer.max_redemptions}` : ''} redeemed
            </Text>
          </View>
          {offer.min_spend_cents ? (
            <View style={styles.stat}>
              <Ionicons name="cash-outline" size={14} color="#888" />
              <Text style={styles.statText}>
                Min ${(offer.min_spend_cents / 100).toFixed(0)}
              </Text>
            </View>
          ) : null}
          {offer.valid_until ? (
            <View style={styles.stat}>
              <Ionicons name="calendar-outline" size={14} color="#888" />
              <Text style={styles.statText}>
                Until {new Date(offer.valid_until).toLocaleDateString()}
              </Text>
            </View>
          ) : null}
        </View>

        {offer.description ? (
          <Text style={styles.offerDescription} numberOfLines={2}>
            {offer.description}
          </Text>
        ) : null}
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#FF6B35" />
      </View>
    );
  }

  const activeCount = offers.filter(o => o.status === 'active').length;
  const pausedCount = offers.filter(o => o.status === 'paused').length;

  return (
    <View style={styles.container}>
      {/* Summary bar */}
      {offers.length > 0 && (
        <View style={styles.summaryBar}>
          <View style={styles.summaryItem}>
            <View style={[styles.summaryDot, { backgroundColor: '#22c55e' }]} />
            <Text style={styles.summaryText}>{activeCount} active</Text>
          </View>
          <View style={styles.summaryItem}>
            <View style={[styles.summaryDot, { backgroundColor: '#ef4444' }]} />
            <Text style={styles.summaryText}>{pausedCount} paused</Text>
          </View>
          <Text style={styles.summaryHint}>Toggle to pause or activate</Text>
        </View>
      )}

      <FlatList
        data={offers}
        keyExtractor={item => String(item.id)}
        renderItem={renderOffer}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FF6B35" />
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="pricetag-outline" size={48} color="#ddd" />
            <Text style={styles.emptyText}>No offers yet</Text>
            <Text style={styles.emptySubtext}>Create offers in the web dashboard</Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f7',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  summaryItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  summaryDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  summaryText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#555',
  },
  summaryHint: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    color: '#bbb',
  },
  list: {
    padding: 12,
    paddingBottom: 28,
  },
  offerCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
  },
  offerCardDim: {
    opacity: 0.6,
  },
  offerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  offerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    marginRight: 8,
  },
  offerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1a1a2e',
    flex: 1,
  },
  statusChip: {
    backgroundColor: '#f0f0f0',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusChipText: {
    fontSize: 12,
    color: '#888',
    fontWeight: '600',
  },
  discountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  discountBadge: {
    backgroundColor: '#fff3ee',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  discountText: {
    color: '#FF6B35',
    fontWeight: '700',
    fontSize: 14,
  },
  offerTypeText: {
    fontSize: 12,
    color: '#888',
    fontWeight: '500',
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 4,
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statText: {
    fontSize: 12,
    color: '#888',
  },
  offerDescription: {
    fontSize: 13,
    color: '#aaa',
    marginTop: 10,
    lineHeight: 18,
  },
  emptyBox: {
    alignItems: 'center',
    paddingTop: 60,
  },
  emptyText: {
    color: '#ccc',
    fontSize: 15,
    marginTop: 12,
    fontWeight: '600',
  },
  emptySubtext: {
    color: '#ddd',
    fontSize: 13,
    marginTop: 4,
  },
});
