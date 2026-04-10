import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  RefreshControl,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/contexts/AuthContext';
import * as api from '@/lib/api';

interface Analytics {
  today_redemptions: number;
  active_offers: number;
  pending_orders: number;
  today_revenue_cents: number;
  recent_redemptions: Array<{
    id: number;
    consumer_name: string;
    offer_title: string;
    discount_applied_cents: number;
    created_at: string;
  }>;
}

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function formatTime(isoString: string): string {
  const date = new Date(isoString);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function HomeScreen() {
  const { user, logout } = useAuth();
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAnalytics = useCallback(async () => {
    try {
      setError(null);
      const data = await api.getVendorAnalytics();
      setAnalytics(data);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to load dashboard data.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchAnalytics();
  }, [fetchAnalytics]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#FF6B35" />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor="#FF6B35"
        />
      }
    >
      {/* Venue header */}
      <View style={styles.venueHeader}>
        <View>
          <Text style={styles.venueName}>{user?.venue_name || 'Your Venue'}</Text>
          <Text style={styles.staffName}>
            {user?.name || user?.email} · {user?.role}
          </Text>
        </View>
        <TouchableOpacity onPress={logout} style={styles.logoutBtn}>
          <Ionicons name="log-out-outline" size={22} color="#FF6B35" />
        </TouchableOpacity>
      </View>

      {/* Today label */}
      <Text style={styles.sectionTitle}>Today's Snapshot</Text>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={fetchAnalytics} style={styles.retryBtn}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {/* Stats grid */}
          <View style={styles.statsGrid}>
            <StatCard
              icon="checkmark-circle"
              iconColor="#22c55e"
              label="Redemptions"
              value={String(analytics?.today_redemptions ?? 0)}
            />
            <StatCard
              icon="pricetag"
              iconColor="#FF6B35"
              label="Active Offers"
              value={String(analytics?.active_offers ?? 0)}
            />
            <StatCard
              icon="time"
              iconColor="#3b82f6"
              label="Pending Orders"
              value={String(analytics?.pending_orders ?? 0)}
            />
            <StatCard
              icon="cash"
              iconColor="#8b5cf6"
              label="Revenue"
              value={formatCents(analytics?.today_revenue_cents ?? 0)}
            />
          </View>

          {/* Recent redemptions */}
          <Text style={styles.sectionTitle}>Recent Redemptions</Text>
          {!analytics?.recent_redemptions?.length ? (
            <View style={styles.emptyBox}>
              <Ionicons name="checkmark-done-circle-outline" size={40} color="#ccc" />
              <Text style={styles.emptyText}>No redemptions yet today</Text>
            </View>
          ) : (
            analytics.recent_redemptions.map(r => (
              <View key={r.id} style={styles.redemptionRow}>
                <View style={styles.redemptionIcon}>
                  <Ionicons name="person" size={18} color="#FF6B35" />
                </View>
                <View style={styles.redemptionInfo}>
                  <Text style={styles.redemptionName}>{r.consumer_name}</Text>
                  <Text style={styles.redemptionOffer}>{r.offer_title}</Text>
                </View>
                <View style={styles.redemptionRight}>
                  <Text style={styles.redemptionDiscount}>
                    -{formatCents(r.discount_applied_cents)}
                  </Text>
                  <Text style={styles.redemptionTime}>{formatTime(r.created_at)}</Text>
                </View>
              </View>
            ))
          )}
        </>
      )}
    </ScrollView>
  );
}

function StatCard({
  icon,
  iconColor,
  label,
  value,
}: {
  icon: any;
  iconColor: string;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.statCard}>
      <Ionicons name={icon} size={26} color={iconColor} />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f7',
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  venueHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
  },
  venueName: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1a1a2e',
  },
  staffName: {
    fontSize: 13,
    color: '#777',
    marginTop: 2,
    textTransform: 'capitalize',
  },
  logoutBtn: {
    padding: 6,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#333',
    marginBottom: 10,
    marginTop: 4,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
  },
  statCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    width: '47%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
  },
  statValue: {
    fontSize: 24,
    fontWeight: '800',
    color: '#1a1a2e',
    marginTop: 8,
  },
  statLabel: {
    fontSize: 12,
    color: '#888',
    marginTop: 4,
    fontWeight: '500',
  },
  redemptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 14,
    marginBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  redemptionIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#fff3ee',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  redemptionInfo: {
    flex: 1,
  },
  redemptionName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#222',
  },
  redemptionOffer: {
    fontSize: 12,
    color: '#888',
    marginTop: 2,
  },
  redemptionRight: {
    alignItems: 'flex-end',
  },
  redemptionDiscount: {
    fontSize: 14,
    fontWeight: '700',
    color: '#22c55e',
  },
  redemptionTime: {
    fontSize: 11,
    color: '#bbb',
    marginTop: 2,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 32,
    backgroundColor: '#fff',
    borderRadius: 14,
  },
  emptyText: {
    color: '#bbb',
    fontSize: 14,
    marginTop: 10,
  },
  errorBox: {
    backgroundColor: '#fff0f0',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  errorText: {
    color: '#c0392b',
    fontSize: 14,
    marginBottom: 12,
    textAlign: 'center',
  },
  retryBtn: {
    backgroundColor: '#FF6B35',
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  retryText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
  },
});
