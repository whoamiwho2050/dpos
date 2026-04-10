import { View, Text, FlatList, TouchableOpacity, ActivityIndicator, Alert, RefreshControl } from 'react-native';
import { useEffect, useState, useCallback } from 'react';
import { useTheme, spacing } from '@/lib/theme';
import marketplaceApi from '@/lib/marketplaceApi';

const STATUS_COLORS: Record<string, string> = {
  pending: '#fbbf24',
  confirmed: '#60a5fa',
  ready: '#a78bfa',
  completed: '#34d399',
  cancelled: '#f87171',
};

const NEXT_STATUS: Record<string, string> = {
  pending: 'confirmed',
  confirmed: 'ready',
  ready: 'completed',
};

function StatusBadge({ status, theme }: { status: string; theme: any }) {
  const color = STATUS_COLORS[status] ?? theme.textSecondary;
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
      <Text style={{ fontSize: 12, fontWeight: '600', color, textTransform: 'uppercase' }}>{status}</Text>
    </View>
  );
}

export default function MarketplaceOrders() {
  const theme = useTheme();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [advancing, setAdvancing] = useState<Record<string, boolean>>({});

  const fetchOrders = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const res = await marketplaceApi.get('/api/vendor/orders');
      setOrders(res.data?.orders ?? res.data ?? []);
    } catch { /* silent */ }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  async function handleAdvanceStatus(order: any) {
    const next = NEXT_STATUS[order.status];
    if (!next) return;
    setAdvancing((prev) => ({ ...prev, [order.id]: true }));
    try {
      const res = await marketplaceApi.put(`/api/vendor/orders/${order.id}/status`, { status: next });
      const updated = res.data?.order ?? res.data;
      setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...updated } : o)));
    } catch (err: any) {
      Alert.alert('Update Failed', err?.response?.data?.error ?? 'Could not update order status.');
    }
    setAdvancing((prev) => ({ ...prev, [order.id]: false }));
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
      data={orders}
      keyExtractor={(item) => String(item.id)}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={() => fetchOrders(true)} tintColor={theme.accent} />
      }
      ListEmptyComponent={
        <View style={{ alignItems: 'center', marginTop: 60 }}>
          <Text style={{ fontSize: 16, color: theme.textSecondary }}>No orders found</Text>
        </View>
      }
      ListHeaderComponent={
        <Text style={{ fontSize: 22, fontWeight: 'bold', color: theme.text, marginBottom: spacing.lg }}>
          Orders
        </Text>
      }
      renderItem={({ item }) => {
        const nextStatus = NEXT_STATUS[item.status];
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
              <Text style={{ fontSize: 15, fontWeight: '700', color: theme.text }}>
                Order #{item.id}
              </Text>
              <StatusBadge status={item.status} theme={theme} />
            </View>

            {item.customer_name && (
              <Text style={{ fontSize: 14, color: theme.textSecondary, marginBottom: 2 }}>
                {item.customer_name}
              </Text>
            )}

            {Array.isArray(item.items) && item.items.length > 0 && (
              <Text style={{ fontSize: 13, color: theme.textSecondary, marginBottom: spacing.sm }}>
                {item.items.map((i: any) => i.name ?? i).join(', ')}
              </Text>
            )}

            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm }}>
              <Text style={{ fontSize: 16, fontWeight: '700', color: theme.text }}>
                {item.total != null ? `$${Number(item.total).toFixed(2)}` : ''}
              </Text>
              {nextStatus && (
                <TouchableOpacity
                  onPress={() => handleAdvanceStatus(item)}
                  disabled={advancing[item.id]}
                  style={{
                    backgroundColor: theme.accent,
                    paddingHorizontal: 14,
                    paddingVertical: 7,
                    borderRadius: 8,
                    opacity: advancing[item.id] ? 0.6 : 1,
                  }}
                >
                  {advancing[item.id]
                    ? <ActivityIndicator size="small" color="#fff" />
                    : <Text style={{ color: '#fff', fontWeight: '600', fontSize: 13 }}>
                        Mark {nextStatus}
                      </Text>
                  }
                </TouchableOpacity>
              )}
            </View>
          </View>
        );
      }}
    />
  );
}
