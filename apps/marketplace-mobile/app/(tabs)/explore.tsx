import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import * as Location from 'expo-location';
import DealCard from '@/components/DealCard';
import VenueCard from '@/components/VenueCard';
import * as api from '@/lib/api';

type ViewMode = 'deals' | 'venues';

const OFFER_TYPE_FILTERS = [
  { label: 'All', value: '' },
  { label: 'Dine-in', value: 'dine_in' },
  { label: 'Takeaway', value: 'takeaway' },
];

export default function ExploreScreen() {
  const [viewMode, setViewMode] = useState<ViewMode>('deals');
  const [searchQuery, setSearchQuery] = useState('');
  const [offerTypeFilter, setOfferTypeFilter] = useState('');
  const [deals, setDeals] = useState<any[]>([]);
  const [venues, setVenues] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          setLocation({ lat: loc.coords.latitude, lng: loc.coords.longitude });
        }
      } catch {
        // ignore
      }
    })();
  }, []);

  const search = useCallback(async () => {
    setLoading(true);
    try {
      if (viewMode === 'deals') {
        const result = await api.getDeals({
          offer_type: offerTypeFilter || undefined,
          limit: 50,
        });
        let filtered = result.deals || [];
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          filtered = filtered.filter(
            (d: any) =>
              d.title?.toLowerCase().includes(q) ||
              d.venue_name?.toLowerCase().includes(q) ||
              d.description?.toLowerCase().includes(q)
          );
        }
        setDeals(filtered);
      } else {
        const result = await api.getVenues({
          search: searchQuery.trim() || undefined,
          lat: location?.lat,
          lng: location?.lng,
          radius: 50,
          limit: 50,
        });
        setVenues(result.venues || []);
      }
    } catch {
      // search failed silently
    } finally {
      setLoading(false);
    }
  }, [viewMode, searchQuery, offerTypeFilter, location]);

  useEffect(() => {
    search();
  }, [viewMode, offerTypeFilter]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await search();
    setRefreshing(false);
  }, [search]);

  const handleSearchSubmit = () => {
    search();
  };

  return (
    <View style={styles.container}>
      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <TextInput
          style={styles.searchInput}
          placeholder={viewMode === 'deals' ? 'Search deals...' : 'Search venues...'}
          placeholderTextColor="#aaa"
          value={searchQuery}
          onChangeText={setSearchQuery}
          onSubmitEditing={handleSearchSubmit}
          returnKeyType="search"
        />
      </View>

      {/* View Mode Toggle */}
      <View style={styles.toggleContainer}>
        <Pressable
          style={[styles.toggleButton, viewMode === 'deals' && styles.toggleActive]}
          onPress={() => setViewMode('deals')}
        >
          <Text style={[styles.toggleText, viewMode === 'deals' && styles.toggleTextActive]}>
            Deals
          </Text>
        </Pressable>
        <Pressable
          style={[styles.toggleButton, viewMode === 'venues' && styles.toggleActive]}
          onPress={() => setViewMode('venues')}
        >
          <Text style={[styles.toggleText, viewMode === 'venues' && styles.toggleTextActive]}>
            Venues
          </Text>
        </Pressable>
      </View>

      {/* Offer Type Filters (for deals view) */}
      {viewMode === 'deals' && (
        <View style={styles.filterRow}>
          {OFFER_TYPE_FILTERS.map((f) => (
            <Pressable
              key={f.value}
              style={[styles.filterChip, offerTypeFilter === f.value && styles.filterChipActive]}
              onPress={() => setOfferTypeFilter(f.value)}
            >
              <Text style={[styles.filterText, offerTypeFilter === f.value && styles.filterTextActive]}>
                {f.label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* Results */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#FF6B35" />
        </View>
      ) : viewMode === 'deals' ? (
        <FlatList
          data={deals}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FF6B35" />}
          renderItem={({ item }) => <DealCard deal={item} />}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>No deals found</Text>
              <Text style={styles.emptySubtext}>Try adjusting your search or filters.</Text>
            </View>
          }
        />
      ) : (
        <FlatList
          data={venues}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#FF6B35" />}
          renderItem={({ item }) => <VenueCard venue={item} />}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>No venues found</Text>
              <Text style={styles.emptySubtext}>Try a different search term.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f8fa',
  },
  searchContainer: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
  },
  searchInput: {
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    color: '#1a1a2e',
    borderWidth: 1,
    borderColor: '#eee',
  },
  toggleContainer: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginBottom: 8,
    backgroundColor: '#eee',
    borderRadius: 10,
    padding: 3,
  },
  toggleButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  toggleActive: {
    backgroundColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 2,
    elevation: 1,
  },
  toggleText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#888',
  },
  toggleTextActive: {
    color: '#1a1a2e',
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    marginBottom: 8,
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
    paddingTop: 4,
    paddingBottom: 24,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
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
  },
});
