import { View, Text, TouchableOpacity, ScrollView } from 'react-native';
import { router } from 'expo-router';
import { useTheme, spacing } from '@/lib/theme';

const SCREENS = [
  { title: 'Marketplace Home', subtitle: 'Stats & overview', route: '/(staff)/marketplace-home' },
  { title: 'Scan Redemption', subtitle: 'QR code & manual entry', route: '/(staff)/marketplace-redemption' },
  { title: 'Orders', subtitle: 'Manage marketplace orders', route: '/(staff)/marketplace-orders' },
  { title: 'Offers', subtitle: 'View & toggle offers', route: '/(staff)/marketplace-offers' },
];

export default function MarketplaceScreen() {
  const theme = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ padding: spacing.lg }}
    >
      <Text style={{ fontSize: 24, fontWeight: 'bold', color: theme.text, marginBottom: spacing.lg }}>
        Marketplace
      </Text>
      {SCREENS.map((s) => (
        <TouchableOpacity
          key={s.route}
          onPress={() => router.push(s.route as any)}
          style={{
            backgroundColor: theme.surface,
            padding: spacing.lg,
            borderRadius: 12,
            marginBottom: spacing.md,
            borderWidth: 1,
            borderColor: theme.border,
          }}
        >
          <Text style={{ fontSize: 16, fontWeight: '600', color: theme.text }}>{s.title}</Text>
          <Text style={{ fontSize: 14, color: theme.textSecondary, marginTop: 4 }}>{s.subtitle}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}
