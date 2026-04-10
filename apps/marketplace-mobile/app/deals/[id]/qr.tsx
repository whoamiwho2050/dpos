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
import QRDisplay from '@/components/QRDisplay';
import * as api from '@/lib/api';

export default function QRScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [claim, setClaim] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchClaim = useCallback(async () => {
    if (!id) return;
    try {
      // Get all claims and find the matching one
      const result = await api.getMyDeals();
      const found = (result.claims || []).find((c: any) => String(c.id) === id);
      if (found) {
        setClaim(found);
      }
    } catch {
      Alert.alert('Error', 'Could not load deal details.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchClaim();
  }, [fetchClaim]);

  const handleCancel = () => {
    Alert.alert('Cancel Claim', 'Are you sure you want to cancel this deal claim?', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Yes, Cancel',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.cancelClaim(parseInt(id!, 10));
            router.back();
          } catch (err: any) {
            Alert.alert('Error', err.message || 'Failed to cancel claim.');
          }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FF6B35" />
      </View>
    );
  }

  if (!claim) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.errorText}>Claim not found</Text>
        <Pressable style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backButtonText}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  const isActive = claim.status === 'claimed';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      {/* Venue & Deal Info */}
      <View style={styles.header}>
        <Text style={styles.venueName}>{claim.venue_name}</Text>
        <Text style={styles.dealTitle}>{claim.offer_title}</Text>
        {claim.discount_type === 'percent' && claim.discount_value && (
          <View style={styles.discountBadge}>
            <Text style={styles.discountText}>{claim.discount_value}% OFF</Text>
          </View>
        )}
        {claim.discount_type === 'fixed' && claim.discount_value && (
          <View style={styles.discountBadge}>
            <Text style={styles.discountText}>${(claim.discount_value / 100).toFixed(0)} OFF</Text>
          </View>
        )}
      </View>

      {/* QR Code Display */}
      {isActive && claim.qr_token && claim.short_code ? (
        <QRDisplay
          qrToken={claim.qr_token}
          shortCode={claim.short_code}
          expiresAt={claim.expires_at}
        />
      ) : (
        <View style={styles.statusContainer}>
          <Text style={styles.statusEmoji}>
            {claim.status === 'redeemed' ? '✅' : claim.status === 'expired' ? '⏰' : '❌'}
          </Text>
          <Text style={styles.statusTitle}>
            {claim.status === 'redeemed'
              ? 'Deal Redeemed!'
              : claim.status === 'expired'
              ? 'Deal Expired'
              : 'Deal Cancelled'}
          </Text>
          <Text style={styles.statusSubtext}>
            {claim.status === 'redeemed'
              ? 'This deal has been successfully redeemed. Enjoy!'
              : claim.status === 'expired'
              ? 'This deal has expired. Browse for more deals!'
              : 'This deal claim was cancelled.'}
          </Text>
        </View>
      )}

      {/* Instructions */}
      {isActive && (
        <View style={styles.instructions}>
          <Text style={styles.instructionsTitle}>How to redeem</Text>
          <Text style={styles.instructionStep}>1. Show this QR code to the staff at the venue</Text>
          <Text style={styles.instructionStep}>2. Staff will scan it at the POS or enter the short code</Text>
          <Text style={styles.instructionStep}>3. Your discount will be applied automatically</Text>
        </View>
      )}

      {/* Actions */}
      <View style={styles.actions}>
        {isActive && (
          <Pressable style={styles.cancelButton} onPress={handleCancel}>
            <Text style={styles.cancelButtonText}>Cancel Claim</Text>
          </Pressable>
        )}
        <Pressable
          style={styles.browseButton}
          onPress={() => router.replace('/(tabs)/my-deals')}
        >
          <Text style={styles.browseButtonText}>View All My Deals</Text>
        </Pressable>
      </View>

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
  header: {
    alignItems: 'center',
    marginBottom: 8,
  },
  venueName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  dealTitle: {
    fontSize: 15,
    color: '#888',
    marginTop: 4,
    marginBottom: 8,
  },
  discountBadge: {
    backgroundColor: '#FF6B35',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  discountText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 16,
  },
  statusContainer: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  statusEmoji: {
    fontSize: 48,
    marginBottom: 16,
  },
  statusTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 8,
  },
  statusSubtext: {
    fontSize: 14,
    color: '#888',
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  instructions: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 20,
    marginTop: 8,
  },
  instructionsTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 12,
  },
  instructionStep: {
    fontSize: 14,
    color: '#666',
    lineHeight: 22,
    marginBottom: 4,
  },
  actions: {
    marginTop: 20,
    gap: 10,
  },
  cancelButton: {
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e74c3c',
  },
  cancelButtonText: {
    color: '#e74c3c',
    fontSize: 15,
    fontWeight: '600',
  },
  browseButton: {
    backgroundColor: '#1a1a2e',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
  },
  browseButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
});
