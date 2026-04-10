import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  Image,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  FlatList,
  Linking,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import * as api from '@/lib/api';

function formatDiscount(type: string, value?: number): string {
  if (type === 'percent' && value) return `${value}% OFF`;
  if (type === 'fixed' && value) return `$${(value / 100).toFixed(0)} OFF`;
  if (type === 'time_based') return 'Dynamic';
  return 'Special';
}

function formatOfferType(type: string): string {
  if (type === 'dine_in') return 'Dine-in';
  if (type === 'takeaway') return 'Takeaway';
  return 'Dine-in & Takeaway';
}

function formatRating(rating: number): string {
  return Number(rating).toFixed(1);
}

export default function VenueDetailScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const [venue, setVenue] = useState<any>(null);
  const [menu, setMenu] = useState<any[]>([]);
  const [reviews, setReviews] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'offers' | 'menu' | 'reviews'>('offers');
  const [loading, setLoading] = useState(true);
  const [isFavourite, setIsFavourite] = useState(false);

  const fetchVenue = useCallback(async () => {
    if (!slug) return;
    try {
      const venueData = await api.getVenueBySlug(slug);
      setVenue(venueData);
    } catch {
      Alert.alert('Error', 'Could not load venue details.');
    }
  }, [slug]);

  const fetchMenu = useCallback(async () => {
    if (!slug) return;
    try {
      const menuData = await api.getVenueMenu(slug);
      setMenu(menuData.categories || []);
    } catch {
      // silently fail
    }
  }, [slug]);

  const fetchReviews = useCallback(async () => {
    if (!slug) return;
    try {
      const reviewData = await api.getVenueReviews(slug);
      setReviews(reviewData.reviews || []);
    } catch {
      // silently fail
    }
  }, [slug]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      await fetchVenue();
      setLoading(false);
    })();
  }, [fetchVenue]);

  useEffect(() => {
    if (activeTab === 'menu') fetchMenu();
    if (activeTab === 'reviews') fetchReviews();
  }, [activeTab]);

  const toggleFavourite = async () => {
    if (!venue) return;
    try {
      if (isFavourite) {
        await api.removeFavourite(venue.id);
        setIsFavourite(false);
      } else {
        await api.addFavourite(venue.id);
        setIsFavourite(true);
      }
    } catch {
      // silently fail
    }
  };

  if (loading || !venue) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FF6B35" />
      </View>
    );
  }

  const offers = venue.offers || [];

  return (
    <>
      <Stack.Screen options={{ headerTitle: venue.name }} />
      <ScrollView style={styles.container}>
        {/* Hero Image */}
        {venue.image_url ? (
          <Image source={{ uri: venue.image_url }} style={styles.heroImage} />
        ) : (
          <View style={[styles.heroImage, styles.placeholderHero]}>
            <Text style={styles.placeholderText}>{venue.name[0]}</Text>
          </View>
        )}

        {/* Venue Info */}
        <View style={styles.infoSection}>
          <View style={styles.nameRow}>
            <Text style={styles.venueName}>{venue.name}</Text>
            <Pressable onPress={toggleFavourite}>
              <Text style={styles.heartIcon}>{isFavourite ? '❤️' : '🤍'}</Text>
            </Pressable>
          </View>

          {venue.cuisine_tags && venue.cuisine_tags.length > 0 && (
            <Text style={styles.cuisineTags}>{venue.cuisine_tags.join(' | ')}</Text>
          )}

          <View style={styles.statsRow}>
            {venue.avg_rating ? (
              <Text style={styles.rating}>{'★'} {formatRating(venue.avg_rating)} ({venue.review_count || 0} reviews)</Text>
            ) : (
              <Text style={styles.noRating}>No reviews yet</Text>
            )}
            {venue.city && <Text style={styles.city}>{venue.city}</Text>}
          </View>

          {venue.description && (
            <Text style={styles.description}>{venue.description}</Text>
          )}

          {/* Contact Info */}
          <View style={styles.contactRow}>
            {venue.address && (
              <Text style={styles.contactText}>{venue.address}{venue.city ? `, ${venue.city}` : ''}</Text>
            )}
            {venue.phone && (
              <Pressable onPress={() => Linking.openURL(`tel:${venue.phone}`)}>
                <Text style={styles.contactLink}>{venue.phone}</Text>
              </Pressable>
            )}
          </View>

          {/* Opening Hours */}
          {venue.opening_hours && (
            <View style={styles.hoursSection}>
              <Text style={styles.hoursTitle}>Opening Hours</Text>
              {typeof venue.opening_hours === 'object' &&
                Object.entries(venue.opening_hours).map(([day, hours]) => (
                  <View key={day} style={styles.hoursRow}>
                    <Text style={styles.hoursDay}>{day}</Text>
                    <Text style={styles.hoursTime}>{String(hours)}</Text>
                  </View>
                ))}
            </View>
          )}
        </View>

        {/* Tabs */}
        <View style={styles.tabBar}>
          {(['offers', 'menu', 'reviews'] as const).map((tab) => (
            <Pressable
              key={tab}
              style={[styles.tab, activeTab === tab && styles.tabActive]}
              onPress={() => setActiveTab(tab)}
            >
              <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
                {tab === 'offers' ? `Offers (${offers.length})` : tab === 'menu' ? 'Menu' : `Reviews (${venue.review_count || 0})`}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Tab Content */}
        {activeTab === 'offers' && (
          <View style={styles.tabContent}>
            {offers.length === 0 ? (
              <Text style={styles.emptyText}>No active offers right now.</Text>
            ) : (
              offers.map((offer: any) => (
                <Pressable
                  key={offer.id}
                  style={styles.offerCard}
                  onPress={() => router.push(`/deals/${offer.id}/claim`)}
                >
                  <View style={styles.offerHeader}>
                    <View style={styles.offerBadge}>
                      <Text style={styles.offerBadgeText}>
                        {formatDiscount(offer.discount_type, offer.discount_value)}
                      </Text>
                    </View>
                    <Text style={styles.offerType}>{formatOfferType(offer.offer_type)}</Text>
                  </View>
                  <Text style={styles.offerTitle}>{offer.title}</Text>
                  {offer.description && (
                    <Text style={styles.offerDescription} numberOfLines={2}>{offer.description}</Text>
                  )}
                  {offer.min_spend_cents && (
                    <Text style={styles.offerMinSpend}>Min spend ${(offer.min_spend_cents / 100).toFixed(0)}</Text>
                  )}
                  <View style={styles.claimRow}>
                    <Text style={styles.claimLabel}>Tap to claim this deal</Text>
                    <Text style={styles.claimArrow}>{'→'}</Text>
                  </View>
                </Pressable>
              ))
            )}

            {/* Takeaway Button */}
            <Pressable
              style={styles.takeawayButton}
              onPress={() => router.push(`/venue/${slug}/takeaway`)}
            >
              <Text style={styles.takeawayButtonText}>Order Takeaway</Text>
            </Pressable>
          </View>
        )}

        {activeTab === 'menu' && (
          <View style={styles.tabContent}>
            {menu.length === 0 ? (
              <Text style={styles.emptyText}>No menu available.</Text>
            ) : (
              menu.map((category: any) => (
                <View key={category.id} style={styles.menuCategory}>
                  <Text style={styles.categoryName}>{category.name}</Text>
                  {(category.items || []).map((item: any) => (
                    <View key={item.id} style={styles.menuItem}>
                      <View style={styles.menuItemInfo}>
                        <Text style={styles.menuItemName}>{item.name}</Text>
                        {item.description && (
                          <Text style={styles.menuItemDesc} numberOfLines={2}>{item.description}</Text>
                        )}
                        {item.dietary_tags && item.dietary_tags.length > 0 && (
                          <Text style={styles.dietaryTags}>{item.dietary_tags.join(', ')}</Text>
                        )}
                      </View>
                      <Text style={styles.menuItemPrice}>${(item.price_cents / 100).toFixed(2)}</Text>
                    </View>
                  ))}
                </View>
              ))
            )}
          </View>
        )}

        {activeTab === 'reviews' && (
          <View style={styles.tabContent}>
            {reviews.length === 0 ? (
              <Text style={styles.emptyText}>No reviews yet.</Text>
            ) : (
              reviews.map((review: any) => (
                <View key={review.id} style={styles.reviewCard}>
                  <View style={styles.reviewHeader}>
                    <Text style={styles.reviewerName}>{review.consumer_name || 'Anonymous'}</Text>
                    <Text style={styles.reviewRating}>
                      {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
                    </Text>
                  </View>
                  {review.comment && <Text style={styles.reviewComment}>{review.comment}</Text>}
                  <Text style={styles.reviewDate}>
                    {new Date(review.created_at).toLocaleDateString('en-AU', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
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
  heroImage: {
    width: '100%',
    height: 220,
  },
  placeholderHero: {
    backgroundColor: '#1a1a2e',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderText: {
    color: '#fff',
    fontSize: 48,
    fontWeight: '800',
  },
  infoSection: {
    padding: 20,
    backgroundColor: '#fff',
  },
  nameRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  venueName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#1a1a2e',
    flex: 1,
  },
  heartIcon: {
    fontSize: 24,
    marginLeft: 12,
  },
  cuisineTags: {
    fontSize: 14,
    color: '#888',
    marginTop: 4,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
  },
  rating: {
    fontSize: 14,
    color: '#F4A261',
    fontWeight: '600',
  },
  noRating: {
    fontSize: 14,
    color: '#bbb',
  },
  city: {
    fontSize: 14,
    color: '#888',
  },
  description: {
    fontSize: 14,
    color: '#666',
    marginTop: 12,
    lineHeight: 20,
  },
  contactRow: {
    marginTop: 12,
  },
  contactText: {
    fontSize: 13,
    color: '#888',
  },
  contactLink: {
    fontSize: 13,
    color: '#FF6B35',
    fontWeight: '600',
    marginTop: 4,
  },
  hoursSection: {
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  hoursTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 8,
  },
  hoursRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  hoursDay: {
    fontSize: 13,
    color: '#666',
    textTransform: 'capitalize',
  },
  hoursTime: {
    fontSize: 13,
    color: '#444',
    fontWeight: '500',
  },
  // Tabs
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    marginTop: 8,
  },
  tab: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: '#FF6B35',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#888',
  },
  tabTextActive: {
    color: '#FF6B35',
  },
  tabContent: {
    padding: 16,
  },
  emptyText: {
    textAlign: 'center',
    color: '#aaa',
    fontSize: 14,
    paddingVertical: 20,
  },
  // Offers
  offerCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  offerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  offerBadge: {
    backgroundColor: '#FF6B35',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  offerBadgeText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 13,
  },
  offerType: {
    fontSize: 12,
    color: '#888',
    fontWeight: '500',
  },
  offerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 4,
  },
  offerDescription: {
    fontSize: 13,
    color: '#666',
    marginBottom: 4,
  },
  offerMinSpend: {
    fontSize: 12,
    color: '#aaa',
    marginBottom: 8,
  },
  claimRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
  },
  claimLabel: {
    fontSize: 14,
    color: '#FF6B35',
    fontWeight: '600',
  },
  claimArrow: {
    fontSize: 18,
    color: '#FF6B35',
  },
  takeawayButton: {
    backgroundColor: '#1a1a2e',
    borderRadius: 10,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  takeawayButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  // Menu
  menuCategory: {
    marginBottom: 20,
  },
  categoryName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1a1a2e',
    marginBottom: 8,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  menuItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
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
  dietaryTags: {
    fontSize: 11,
    color: '#27ae60',
    marginTop: 2,
  },
  menuItemPrice: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  // Reviews
  reviewCard: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 14,
    marginBottom: 10,
  },
  reviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  reviewerName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1a1a2e',
  },
  reviewRating: {
    fontSize: 14,
    color: '#F4A261',
  },
  reviewComment: {
    fontSize: 13,
    color: '#666',
    lineHeight: 18,
    marginBottom: 6,
  },
  reviewDate: {
    fontSize: 11,
    color: '#bbb',
  },
});
