import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as api from '@/lib/api';

function formatDiscount(type: string, value?: number): string {
  if (type === 'percent' && value) return `${value}% OFF`;
  if (type === 'fixed' && value) return `$${(value / 100).toFixed(0)} OFF`;
  if (type === 'time_based') return 'Dynamic Pricing';
  return 'Special Offer';
}

export default function DealClaimScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [deal, setDeal] = useState<any>(null);
  const [timeslots, setTimeslots] = useState<any[]>([]);
  const [selectedTimeslot, setSelectedTimeslot] = useState<number | null>(null);
  const [redeemType, setRedeemType] = useState<'dine_in' | 'takeaway'>('dine_in');
  const [loading, setLoading] = useState(true);
  const [claiming, setClaiming] = useState(false);

  const fetchDeal = useCallback(async () => {
    if (!id) return;
    try {
      // We fetch deals to find this one
      const result = await api.getDeals({ limit: 100 });
      const found = (result.deals || []).find((d: any) => String(d.id) === id);
      if (found) {
        setDeal(found);
        // If it's a time_based deal, fetch venue for timeslots
        // For now, we present the deal info
      }
    } catch {
      Alert.alert('Error', 'Could not load deal details.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchDeal();
  }, [fetchDeal]);

  const handleClaim = async () => {
    if (!id) return;

    setClaiming(true);
    try {
      const result = await api.claimDeal(
        parseInt(id, 10),
        selectedTimeslot || undefined
      );
      const claim = result.claim;
      // Navigate to QR screen with the new claim
      router.replace(`/deals/${claim.id}/qr`);
    } catch (err: any) {
      const message = err.response?.data?.error || err.message || 'Failed to claim deal.';
      Alert.alert('Claim Failed', message);
    } finally {
      setClaiming(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FF6B35" />
      </View>
    );
  }

  if (!deal) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.errorText}>Deal not found</Text>
        <Pressable style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backButtonText}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  const canChooseType = deal.offer_type === 'both';
  const isDineInOnly = deal.offer_type === 'dine_in';
  const isTakeawayOnly = deal.offer_type === 'takeaway';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      {/* Deal Summary */}
      <View style={styles.dealCard}>
        <View style={styles.discountBadge}>
          <Text style={styles.discountText}>{formatDiscount(deal.discount_type, deal.discount_value)}</Text>
        </View>
        <Text style={styles.dealTitle}>{deal.title}</Text>
        <Text style={styles.venueName}>{deal.venue_name}</Text>
        {deal.description && <Text style={styles.dealDescription}>{deal.description}</Text>}
        {deal.min_spend_cents > 0 && (
          <Text style={styles.minSpend}>Minimum spend: ${(deal.min_spend_cents / 100).toFixed(0)}</Text>
        )}
      </View>

      {/* Redemption Type */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>How would you like to redeem?</Text>
        <View style={styles.typeRow}>
          <Pressable
            style={[
              styles.typeOption,
              (redeemType === 'dine_in' || isDineInOnly) && styles.typeOptionActive,
              isTakeawayOnly && styles.typeOptionDisabled,
            ]}
            onPress={() => !isTakeawayOnly && setRedeemType('dine_in')}
            disabled={isTakeawayOnly}
          >
            <Text style={styles.typeIcon}>{'🍽️'}</Text>
            <Text style={[
              styles.typeLabel,
              (redeemType === 'dine_in' || isDineInOnly) && styles.typeLabelActive,
            ]}>Dine-in</Text>
          </Pressable>
          <Pressable
            style={[
              styles.typeOption,
              (redeemType === 'takeaway' || isTakeawayOnly) && styles.typeOptionActive,
              isDineInOnly && styles.typeOptionDisabled,
            ]}
            onPress={() => !isDineInOnly && setRedeemType('takeaway')}
            disabled={isDineInOnly}
          >
            <Text style={styles.typeIcon}>{'🥡'}</Text>
            <Text style={[
              styles.typeLabel,
              (redeemType === 'takeaway' || isTakeawayOnly) && styles.typeLabelActive,
            ]}>Takeaway</Text>
          </Pressable>
        </View>
      </View>

      {/* Timeslot Selection (for time-based deals) */}
      {deal.discount_type === 'time_based' && timeslots.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Select a timeslot</Text>
          {timeslots.map((slot: any) => (
            <Pressable
              key={slot.id}
              style={[
                styles.timeslotOption,
                selectedTimeslot === slot.id && styles.timeslotActive,
              ]}
              onPress={() => setSelectedTimeslot(slot.id)}
            >
              <Text style={styles.timeslotTime}>{slot.start_time} - {slot.end_time}</Text>
              <Text style={styles.timeslotDiscount}>{slot.discount_value}% OFF</Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* Claim Info */}
      <View style={styles.infoSection}>
        <Text style={styles.infoTitle}>How it works</Text>
        <View style={styles.infoItem}>
          <Text style={styles.infoNumber}>1</Text>
          <Text style={styles.infoText}>Claim this deal to get a QR code</Text>
        </View>
        <View style={styles.infoItem}>
          <Text style={styles.infoNumber}>2</Text>
          <Text style={styles.infoText}>
            {redeemType === 'dine_in'
              ? 'Visit the venue and show your QR code to staff'
              : 'Place your takeaway order with the deal applied'}
          </Text>
        </View>
        <View style={styles.infoItem}>
          <Text style={styles.infoNumber}>3</Text>
          <Text style={styles.infoText}>Enjoy your discount! Claim expires in 4 hours.</Text>
        </View>
      </View>

      {/* Claim Button */}
      <Pressable
        style={[styles.claimButton, claiming && styles.buttonDisabled]}
        onPress={handleClaim}
        disabled={claiming}
      >
        {claiming ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.claimButtonText}>Claim This Deal</Text>
        )}
      </Pressable>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f8fa',
  },
  scrollContent: {
    padding: 16,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f8f8fa',
  },
  errorText: {
    fontSize: 16,
    color: '#888',
    marginBottom: 16,
  },
  backButton: {
    backgroundColor: '#FF6B35',
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 8,
  },
  backButtonText: {
    color: '#fff',
    fontWeight: '700',
  },
  dealCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  discountBadge: {
    backgroundColor: '#FF6B35',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    alignSelf: 'flex-start',
    marginBottom: 12,
  },
  discountText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 16,
  },
  dealTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 4,
  },
  venueName: {
    fontSize: 14,
    color: '#888',
    marginBottom: 8,
  },
  dealDescription: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
    marginBottom: 4,
  },
  minSpend: {
    fontSize: 13,
    color: '#aaa',
  },
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 12,
  },
  typeRow: {
    flexDirection: 'row',
    gap: 12,
  },
  typeOption: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#eee',
  },
  typeOptionActive: {
    borderColor: '#FF6B35',
    backgroundColor: '#FFF0E8',
  },
  typeOptionDisabled: {
    opacity: 0.4,
  },
  typeIcon: {
    fontSize: 28,
    marginBottom: 6,
  },
  typeLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#888',
  },
  typeLabelActive: {
    color: '#FF6B35',
  },
  timeslotOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 14,
    marginBottom: 8,
    borderWidth: 2,
    borderColor: '#eee',
  },
  timeslotActive: {
    borderColor: '#FF6B35',
    backgroundColor: '#FFF0E8',
  },
  timeslotTime: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1a1a2e',
  },
  timeslotDiscount: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FF6B35',
  },
  infoSection: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 20,
    marginBottom: 20,
  },
  infoTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 14,
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  infoNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#FF6B35',
    color: '#fff',
    textAlign: 'center',
    lineHeight: 24,
    fontSize: 13,
    fontWeight: '700',
    marginRight: 12,
    overflow: 'hidden',
  },
  infoText: {
    flex: 1,
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
  },
  claimButton: {
    backgroundColor: '#FF6B35',
    borderRadius: 12,
    paddingVertical: 18,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  claimButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
  },
});
