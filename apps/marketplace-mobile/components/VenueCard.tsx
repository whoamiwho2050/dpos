import React from 'react';
import { View, Text, Pressable, Image, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';

interface Venue {
  id: number;
  slug: string;
  name: string;
  description?: string;
  cuisine_tags?: string[];
  city?: string;
  image_url?: string;
  logo_url?: string;
  avg_rating?: number;
  review_count?: number;
}

interface VenueCardProps {
  venue: Venue;
  compact?: boolean;
}

export default function VenueCard({ venue, compact = false }: VenueCardProps) {
  const router = useRouter();

  const handlePress = () => {
    router.push(`/venue/${venue.slug}`);
  };

  if (compact) {
    return (
      <Pressable style={styles.compactCard} onPress={handlePress}>
        {venue.image_url ? (
          <Image source={{ uri: venue.image_url }} style={styles.compactImage} />
        ) : (
          <View style={[styles.compactImage, styles.placeholderImage]}>
            <Text style={styles.placeholderText}>{venue.name[0]}</Text>
          </View>
        )}
        <View style={styles.compactContent}>
          <Text style={styles.compactName} numberOfLines={1}>{venue.name}</Text>
          {venue.cuisine_tags && venue.cuisine_tags.length > 0 && (
            <Text style={styles.compactCuisine} numberOfLines={1}>
              {venue.cuisine_tags.slice(0, 2).join(' | ')}
            </Text>
          )}
          {venue.avg_rating ? (
            <Text style={styles.compactRating}>{'★'} {Number(venue.avg_rating).toFixed(1)}</Text>
          ) : null}
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable style={styles.card} onPress={handlePress}>
      {venue.image_url ? (
        <Image source={{ uri: venue.image_url }} style={styles.image} />
      ) : (
        <View style={[styles.image, styles.placeholderImage]}>
          <Text style={styles.placeholderTextLarge}>{venue.name[0]}</Text>
        </View>
      )}
      <View style={styles.content}>
        <Text style={styles.name}>{venue.name}</Text>
        {venue.cuisine_tags && venue.cuisine_tags.length > 0 && (
          <Text style={styles.cuisine}>{venue.cuisine_tags.join(' | ')}</Text>
        )}
        <View style={styles.row}>
          {venue.avg_rating ? (
            <Text style={styles.rating}>{'★'} {Number(venue.avg_rating).toFixed(1)} ({venue.review_count || 0})</Text>
          ) : (
            <Text style={styles.noRating}>No reviews yet</Text>
          )}
          {venue.city && <Text style={styles.city}>{venue.city}</Text>}
        </View>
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
    height: 140,
  },
  placeholderImage: {
    backgroundColor: '#1a1a2e',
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
  content: {
    padding: 12,
  },
  name: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 2,
  },
  cuisine: {
    fontSize: 13,
    color: '#888',
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rating: {
    fontSize: 13,
    color: '#F4A261',
    fontWeight: '600',
  },
  noRating: {
    fontSize: 13,
    color: '#bbb',
  },
  city: {
    fontSize: 13,
    color: '#888',
  },
  // Compact styles
  compactCard: {
    backgroundColor: '#fff',
    borderRadius: 10,
    width: 140,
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
    height: 90,
  },
  compactContent: {
    padding: 8,
  },
  compactName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1a1a2e',
  },
  compactCuisine: {
    fontSize: 11,
    color: '#888',
    marginTop: 1,
  },
  compactRating: {
    fontSize: 11,
    color: '#F4A261',
    fontWeight: '600',
    marginTop: 2,
  },
});
