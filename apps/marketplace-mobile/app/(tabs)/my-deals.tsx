import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Image,
  Alert,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import * as api from '@/lib/api';

type DealFilter = 'all' | 'claimed' | 'redeemed' | 'expired';

const FILTERS: { label: string; value: DealFilter }[] = [
  { label: 'All', value: 'all' },
  { label: 'Active', value: 'claimed' },
  { label: 'Redeemed', value: 'redeemed' },
  { label: 'Expired', value: 'expired' },
];

function formatDate(dateStr: string) {
  return new Date(dateStr).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusColor(status: string) {
  switch (status) {
    case 'claimed':
      return '#27ae60';
    case 'redeemed':
      return '#3498db';
    case 'expired':
      return '#e74c3c';
    case 'cancelled':
      return '#888';
    default:
      return '#888';
  }
}

export default function MyDealsScreen() {
  const [claims, setClaims] = useState<any[]>([]);
  const [filter, setFilter] = useState<DealFilter>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const router = useRouter();

  const fetchClaims = useCallback(async () => {
    try {
      const statusParam = filter === 'all' ? undefined : filter;
      const result = await api.getMyDeals(statusParam);
      setClaims(result.claims || []);
    } catch {
      // silently fail
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchClaims().finally(() => setLoading(false));
    }, [fetchClaims])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchClaims();
    setRefreshing(false);
  }, [fetchClaims]);

  const handleCancel = useCallback(async (claimId: number) => {
    Alert.alert('Cancel Claim', 'Are you sure you want to cancel this deal claim?', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Yes, Cancel',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.cancelClaim(claimId);
            await fetchClaims();
          } catch (err: any) {
            Alert.alert('Error', err.message || 'Failed to cancel claim.');
          }
        },
      },
    ]);
  }, [fetchClaims]);

  const renderClaim = ({ item }: { item: any }) => (
    <Pressable
      style={styles.card}
      onPress={() => {
        if (item.status === 'claimed') {
          router.push(`/deals/${item.id}/qr`);
        }
      }}
    >
      <View style={styles.cardHeader}>
        {item.venue_image ? (
          <Image source={{ uri: item.venue_image }} style={styles.venueImage} />
        ) : (
          <View style={[styles.venueImage, styles.placeholderImage]}>
            <Text style={styles.placeholderText}>{(item.venue_name || '?')[0]}</Text>
          </View>
        )}
        <View style={styles.cardInfo}>
          <Text style={styles.venueName}>{item.venue_name}</Text>
          <Text style={styles.dealTitle} numberOfLines={1}>{item.offer_title}</Text>
          <View style={styles.statusRow}>
            <View style={[styles.statusBadge, { backgroundColor: statusColor(item.status) + '20' }]}>
              <Text style={[styles.statusText, { color: statusColor(item.status) }]}>
                {item.status.charAt(0).toUpperCase() + item.status.slice(1)}
              </Text>
            </View>
            {item.discount_type === 'percent' && item.discount_value && (
              <Text style={styles.discountText}>{item.discount_value}% OFF</Text>
            )}
            {item.discount_type === 'fixed' && item.discount_value && (
              <Text style={styles.discountText}>${(item.discount_value / 100).toFixed(0)} OFF</Text>
            )}
          </View>
        </View>
      </View>
      <View style={styles.cardFooter}>
        <Text style={styles.dateText}>Claimed {formatDate(item.claimed_at)}</Text>
        {item.status === 'claimed' && (
          <View style={styles.actionRow}>
            <Pressable style={styles.qrButton} onPress={() => router.push(`/deals/${item.id}/qr`)}>
              <Text style={styles.qrButtonText}>Show QR</Text>
            </Pressable>
            <Pressable style={styles.cancelButton} onPress={() => handleCancel(item.id)}>
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </Pressable>
          </View>
        )}
      </View>
    </Pressable>
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FF6B35" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Filter Tabs */}
      <View style={styles.filterRow}>
        {FILTERS.map((f) => (
          <Pressable
            key={f.value}
            style={[styles.filterChip, filter === f.value && styles.filterChipActive]}
            onPress={() => setFilter(f.value)}
          >
            <Text style={[styles.filterText, filter === f.value && styles.filterTextActive]}>
              {f.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <FlatList
        data={claims}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FF6B35" />}
        renderItem={renderClaim}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No deals yet</Text>
            <Text style={styles.emptySubtext}>
              Browse deals on the Home or Explore tab and claim one!
            </Text>
          </View>
        }
      />
    </View>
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
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#eee',
  },
  filterChipActive: {
    backgroundColor: '#FF6B35',
    borderColor: '#FF6B35',
  },
  filterText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#666',
  },
  filterTextActive: {
    color: '#fff',
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    marginBottom: 12,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    gap: 12,
  },
  venueImage: {
    width: 56,
    height: 56,
    borderRadius: 10,
  },
  placeholderImage: {
    backgroundColor: '#FF6B35',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 20,
  },
  cardInfo: {
    flex: 1,
  },
  venueName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  dealTitle: {
    fontSize: 13,
    color: '#666',
    marginTop: 2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  discountText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FF6B35',
  },
  cardFooter: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dateText: {
    fontSize: 12,
    color: '#aaa',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  qrButton: {
    backgroundColor: '#FF6B35',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
  },
  qrButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  cancelButton: {
    backgroundColor: '#f0f0f0',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
  },
  cancelButtonText: {
    color: '#888',
    fontSize: 12,
    fontWeight: '600',
  },
  emptyState: {
    paddingVertical: 60,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#888',
  },
  emptySubtext: {
    fontSize: 13,
    color: '#aaa',
    marginTop: 4,
    textAlign: 'center',
    paddingHorizontal: 40,
  },
});
