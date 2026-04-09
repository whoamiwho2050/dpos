import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import DealCard from '@/components/DealCard';
import VenueCard from '@/components/VenueCard';
import * as api from '@/lib/api';

const CUISINE_FILTERS = [
  'All',
  'Asian',
  'Italian',
  'Japanese',
  'Mexican',
  'Indian',
  'Thai',
  'Burger',
  'Pizza',
  'Cafe',
  'Seafood',
  'Healthy',
];

export default function HomeScreen() {
  const [trendingDeals, setTrendingDeals] = useState<any[]>([]);
  const [nearbyVenues, setNearbyVenues] = useState<any[]>([]);
  const [nearbyDeals, setNearbyDeals] = useState<any[]>([]);
  const [selectedCuisine, setSelectedCuisine] = useState('All');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const fetchLocation = useCallback(async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        setLocation({ lat: loc.coords.latitude, lng: loc.coords.longitude });
        return { lat: loc.coords.latitude, lng: loc.coords.longitude };
      }
    } catch {
      // Location not available, continue without it
    }
    return null;
  }, []);

  const fetchData = useCallback(async (loc?: { lat: number; lng: number } | null) => {
    try {
      const cuisineParam = selectedCuisine !== 'All' ? selectedCuisine : undefined;

      // Fetch trending deals
      const dealsRes = await api.getDeals({ cuisine: cuisineParam, limit: 10 });
      setTrendingDeals(dealsRes.deals || []);

      // Fetch nearby venues
      const venuesRes = await api.getVenues({
        cuisine: cuisineParam,
        lat: loc?.lat,
        lng: loc?.lng,
        radius: 20,
        limit: 10,
      });
      setNearbyVenues(venuesRes.venues || []);

      // Fetch nearby deals if location is available
      if (loc) {
        const nearbyRes = await api.getNearbyDeals(loc.lat, loc.lng, 15);
        setNearbyDeals(nearbyRes.deals || []);
      }
    } catch (err) {
      // Data fetch failed, show empty state
    }
  }, [selectedCuisine]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const loc = await fetchLocation();
      await fetchData(loc);
      setLoading(false);
    })();
  }, []);

  useEffect(() => {
    fetchData(location);
  }, [selectedCuisine]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const loc = await fetchLocation();
    await fetchData(loc);
    setRefreshing(false);
  }, [fetchData, fetchLocation]);

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FF6B35" />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ paddingTop: insets.top }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FF6B35" />}
    >
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Discover</Text>
          <Text style={styles.tagline}>Great deals near you</Text>
        </View>
        <Pressable style={styles.notifButton} onPress={() => router.push('/notifications')}>
          <Text style={styles.notifIcon}>{'🔔'}</Text>
        </Pressable>
      </View>

      {/* Cuisine Filters */}
      <FlatList
        horizontal
        data={CUISINE_FILTERS}
        keyExtractor={(item) => item}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterList}
        renderItem={({ item }) => (
          <Pressable
            style={[
              styles.filterChip,
              selectedCuisine === item && styles.filterChipActive,
            ]}
            onPress={() => setSelectedCuisine(item)}
          >
            <Text
              style={[
                styles.filterText,
                selectedCuisine === item && styles.filterTextActive,
              ]}
            >
              {item}
            </Text>
          </Pressable>
        )}
      />

      {/* Trending Deals */}
      {trendingDeals.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Trending Deals</Text>
            <Pressable onPress={() => router.push('/(tabs)/explore')}>
              <Text style={styles.seeAll}>See All</Text>
            </Pressable>
          </View>
          <FlatList
            horizontal
            data={trendingDeals}
            keyExtractor={(item) => String(item.id)}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16 }}
            renderItem={({ item }) => <DealCard deal={item} compact />}
          />
        </View>
      )}

      {/* Nearby Deals */}
      {nearbyDeals.length > 0 && (
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Near You</Text>
          </View>
          <FlatList
            horizontal
            data={nearbyDeals}
            keyExtractor={(item) => String(item.id)}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16 }}
            renderItem={({ item }) => <DealCard deal={item} compact />}
          />
        </View>
      )}

      {/* Nearby Venues */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Popular Venues</Text>
          <Pressable onPress={() => router.push('/(tabs)/explore')}>
            <Text style={styles.seeAll}>See All</Text>
          </Pressable>
        </View>
        {nearbyVenues.length > 0 ? (
          <FlatList
            horizontal
            data={nearbyVenues}
            keyExtractor={(item) => String(item.id)}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16 }}
            renderItem={({ item }) => <VenueCard venue={item} compact />}
          />
        ) : (
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>No venues found nearby.</Text>
            <Text style={styles.emptySubtext}>Try changing the cuisine filter or search in Explore.</Text>
          </View>
        )}
      </View>

      {/* Bottom spacer */}
      <View style={{ height: 40 }} />
    </ScrollView>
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
  },
  greeting: {
    fontSize: 28,
    fontWeight: '800',
    color: '#1a1a2e',
  },
  tagline: {
    fontSize: 15,
    color: '#888',
    marginTop: 2,
  },
  notifButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  notifIcon: {
    fontSize: 20,
  },
  filterList: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#fff',
    marginRight: 8,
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
  section: {
    marginTop: 8,
    marginBottom: 8,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  seeAll: {
    fontSize: 14,
    color: '#FF6B35',
    fontWeight: '600',
  },
  emptyState: {
    paddingHorizontal: 20,
    paddingVertical: 24,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 15,
    color: '#888',
    fontWeight: '600',
  },
  emptySubtext: {
    fontSize: 13,
    color: '#aaa',
    marginTop: 4,
    textAlign: 'center',
  },
});
