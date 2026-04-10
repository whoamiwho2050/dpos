import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { useEffect, useState } from 'react';
import { useTheme, spacing } from '@/lib/theme';
import marketplaceApi from '@/lib/marketplaceApi';

export default function MarketplaceHome() {
  const theme = useTheme();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await marketplaceApi.get('/api/vendor/analytics');
        setData(res.data);
      } catch { /* silent */ }
      setLoading(false);
    })();
  }, []);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.background }}>
        <ActivityIndicator size="large" color={theme.accent} />
      </View>
    );
  }

  const stats = [
    { label: 'Active Offers', value: data?.active_offers ?? data?.activeOffers ?? 0 },
    { label: 'Total Redemptions', value: data?.total_redemptions ?? data?.totalRedemptions ?? 0 },
    { label: 'Avg Rating', value: Number(data?.avg_rating ?? data?.avgRating ?? 0).toFixed(1) },
  ];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ padding: spacing.lg }}
    >
      <Text style={{ fontSize: 22, fontWeight: 'bold', color: theme.text, marginBottom: spacing.lg }}>
        Marketplace Overview
      </Text>
      {stats.map((s) => (
        <View
          key={s.label}
          style={{
            backgroundColor: theme.surface,
            padding: spacing.lg,
            borderRadius: 12,
            marginBottom: spacing.md,
            borderWidth: 1,
            borderColor: theme.border,
          }}
        >
          <Text style={{ fontSize: 28, fontWeight: 'bold', color: theme.text }}>{s.value}</Text>
          <Text style={{ fontSize: 14, color: theme.textSecondary, marginTop: 4 }}>{s.label}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
