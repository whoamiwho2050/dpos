import React from 'react';
import { View, Text, Pressable, Image, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';

interface Deal {
  id: number;
  title: string;
  description?: string;
  discount_type: 'percent' | 'fixed' | 'time_based';
  discount_value?: number;
  offer_type: 'dine_in' | 'takeaway' | 'both';
  min_spend_cents?: number;
  venue_id: number;
  slug: string;
  venue_name: string;
  venue_image?: string;
  city?: string;
  avg_rating?: number;
  distance_km?: number;
}

interface DealCardProps {
  deal: Deal;
  compact?: boolean;
}

function formatDiscount(type: string, value?: number): string {
  if (type === 'percent' && value) return `${value}% OFF`;
  if (type === 'fixed' && value) return `$${(value / 100).toFixed(0)} OFF`;
  if (type === 'time_based') return 'Dynamic Pricing';
  return 'Special Offer';
}

function formatOfferType(type: string): string {
  if (type === 'dine_in') return 'Dine-in';
  if (type === 'takeaway') return 'Takeaway';
  return 'Dine-in & Takeaway';
}

export default function DealCard({ deal, compact = false }: DealCardProps) {
  const router = useRouter();

  const handlePress = () => {
    router.push(`/venue/${deal.slug}`);
  };

  if (compact) {
    return (
      <Pressable style={styles.compactCard} onPress={handlePress}>
        {deal.venue_image ? (
          <Image source={{ uri: deal.venue_image }} style={styles.compactImage} />
        ) : (
          <View style={[styles.compactImage, styles.placeholderImage]}>
            <Text style={styles.placeholderText}>{deal.venue_name[0]}</Text>
          </View>
        )}
        <View style={styles.compactContent}>
          <View style={styles.discountBadge}>
            <Text style={styles.discountText}>{formatDiscount(deal.discount_type, deal.discount_value)}</Text>
          </View>
          <Text style={styles.compactTitle} numberOfLines={1}>{deal.venue_name}</Text>
          <Text style={styles.compactDealTitle} numberOfLines={1}>{deal.title}</Text>
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable style={styles.card} onPress={handlePress}>
      {deal.venue_image ? (
        <Image source={{ uri: deal.venue_image }} style={styles.image} />
      ) : (
        <View style={[styles.image, styles.placeholderImage]}>
          <Text style={styles.placeholderTextLarge}>{deal.venue_name[0]}</Text>
        </View>
      )}
      <View style={styles.discountOverlay}>
        <Text style={styles.discountOverlayText}>
          {formatDiscount(deal.discount_type, deal.discount_value)}
        </Text>
      </View>
      <View style={styles.content}>
        <Text style={styles.venueName}>{deal.venue_name}</Text>
        <Text style={styles.dealTitle} numberOfLines={2}>{deal.title}</Text>
        <View style={styles.row}>
          <Text style={styles.offerType}>{formatOfferType(deal.offer_type)}</Text>
          {deal.avg_rating ? (
            <Text style={styles.rating}>{'★'} {Number(deal.avg_rating).toFixed(1)}</Text>
          ) : null}
          {deal.distance_km != null ? (
            <Text style={styles.distance}>{Number(deal.distance_km).toFixed(1)} km</Text>
          ) : null}
        </View>
        {deal.min_spend_cents ? (
          <Text style={styles.minSpend}>
            Min spend ${(deal.min_spend_cents / 100).toFixed(0)}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    marginBottom: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  image: {
    width: '100%',
    height: 160,
  },
  placeholderImage: {
    backgroundColor: '#FF6B35',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '700',
  },
  placeholderTextLarge: {
    color: '#fff',
    fontSize: 36,
    fontWeight: '700',
  },
  discountOverlay: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: '#FF6B35',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  discountOverlayText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
  },
  content: {
    padding: 12,
  },
  venueName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 2,
  },
  dealTitle: {
    fontSize: 14,
    color: '#666',
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  offerType: {
    fontSize: 12,
    color: '#FF6B35',
    fontWeight: '600',
    backgroundColor: '#FFF0E8',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
  },
  rating: {
    fontSize: 12,
    color: '#F4A261',
    fontWeight: '600',
  },
  distance: {
    fontSize: 12,
    color: '#888',
  },
  minSpend: {
    fontSize: 12,
    color: '#888',
    marginTop: 4,
  },
  // Compact styles
  compactCard: {
    backgroundColor: '#fff',
    borderRadius: 10,
    width: 160,
    marginRight: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  compactImage: {
    width: '100%',
    height: 100,
  },
  compactContent: {
    padding: 8,
  },
  discountBadge: {
    backgroundColor: '#FF6B35',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: 'flex-start',
    marginBottom: 4,
  },
  discountText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 11,
  },
  compactTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1a1a2e',
  },
  compactDealTitle: {
    fontSize: 11,
    color: '#888',
    marginTop: 1,
  },
});
