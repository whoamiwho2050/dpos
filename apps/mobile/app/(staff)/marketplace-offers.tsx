import { View, Text, FlatList, TouchableOpacity, ActivityIndicator, Alert, RefreshControl } from 'react-native';
import { useEffect, useState, useCallback } from 'react';
import { useTheme, spacing } from '@/lib/theme';
import marketplaceApi from '@/lib/marketplaceApi';

function StatusBadge({ active, theme }: { active: boolean; theme: any }) {
  const color = active ? theme.success : theme.textSecondary;
  return (
    <View
      style={{
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
        backgroundColor: `${color}22`,
        alignSelf: 'flex-start',
      }}
    >
      <Text style={{ fontSize: 12, fontWeight: '600', color, textTransform: 'uppercase' }}>
        {active ? 'Active' : 'Paused'}
      </Text>
    </View>
  );
}

export default function MarketplaceOffers() {
  const theme = useTheme();
  const [offers, setOffers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toggling, setToggling] = useState<Record<string, boolean>>({});

  const fetchOffers = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const res = await marketplaceApi.get('/api/vendor/offers');
      setOffers(res.data?.offers ?? res.data ?? []);
    } catch { /* silent */ }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => { fetchOffers(); }, [fetchOffers]);

  async function handleToggle(offer: any) {
    setToggling((prev) => ({ ...prev, [offer.id]: true }));
    try {
      const res = await marketplaceApi.put(`/api/vendor/offers/${offer.id}/toggle`);
      const updated = res.data?.offer ?? res.data;
      setOffers((prev) => prev.map((o) => (o.id === offer.id ? { ...o, ...updated } : o)));
    } catch (err: any) {
      Alert.alert('Toggle Failed', err?.response?.data?.error ?? 'Could not toggle offer.');
    }
    setToggling((prev) => ({ ...prev, [offer.id]: false }));
  }

  function formatDiscount(offer: any): string {
    const type = offer.discount_type ?? offer.discountType;
    const value = offer.discount_value ?? offer.discountValue ?? offer.value;
    if (!type || value == null) return '';
    if (type === 'percentage') return `${value}% off`;
    if (type === 'fixed') return `$${Number(value).toFixed(2)} off`;
    return String(value);
  }

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.background }}>
        <ActivityIndicator size="large" color={theme.accent} />
      </View>
    );
  }

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ padding: spacing.lg, paddingBottom: 40 }}
      data={offers}
      keyExtractor={(item) => String(item.id)}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => fetchOffers(true)} tintColor={theme.accent} />
      }
      ListEmptyComponent={
        <View style={{ alignItems: 'center', marginTop: 60 }}>
          <Text style={{ fontSize: 16, color: theme.textSecondary }}>No offers found</Text>
        </View>
      }
      ListHeaderComponent={
        <Text style={{ fontSize: 22, fontWeight: 'bold', color: theme.text, marginBottom: spacing.lg }}>
          Offers
        </Text>
      }
      renderItem={({ item }) => {
        const isActive = item.is_active ?? item.isActive ?? item.active ?? false;
        const discount = formatDiscount(item);
        return (
          <View
            style={{
              backgroundColor: theme.surface,
              borderRadius: 12,
              padding: spacing.lg,
              marginBottom: spacing.md,
              borderWidth: 1,
              borderColor: theme.border,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: spacing.sm }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: theme.text, flex: 1, marginRight: 8 }}>
                {item.title ?? item.name ?? `Offer #${item.id}`}
              </Text>
              <StatusBadge active={isActive} theme={theme} />
            </View>

            {discount ? (
              <Text style={{ fontSize: 14, color: theme.textSecondary, marginBottom: spacing.sm }}>
                {discount}
              </Text>
            ) : null}

            {item.description && (
              <Text style={{ fontSize: 13, color: theme.textMuted, marginBottom: spacing.sm }} numberOfLines={2}>
                {item.description}
              </Text>
            )}

            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: spacing.sm }}>
              <TouchableOpacity
                onPress={() => handleToggle(item)}
                disabled={toggling[item.id]}
                style={{
                  backgroundColor: isActive ? theme.border : theme.accent,
                  paddingHorizontal: 14,
                  paddingVertical: 7,
                  borderRadius: 8,
                  flexDirection: 'row',
                  alignItems: 'center',
                  opacity: toggling[item.id] ? 0.6 : 1,
                }}
              >
                {toggling[item.id]
                  ? <ActivityIndicator size="small" color={isActive ? theme.text : '#fff'} />
                  : <Text style={{ color: isActive ? theme.text : '#fff', fontWeight: '600', fontSize: 13 }}>
                      {isActive ? 'Pause' : 'Activate'}
                    </Text>
                }
              </TouchableOpacity>
            </View>
          </View>
        );
      }}
    />
  );
}
