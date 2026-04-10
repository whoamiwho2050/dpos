import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '@/contexts/AuthContext';

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="venue/[slug]"
          options={{
            headerShown: true,
            headerTitle: '',
            headerBackTitle: 'Back',
            headerTintColor: '#FF6B35',
          }}
        />
        <Stack.Screen
          name="deals/[id]/claim"
          options={{
            headerShown: true,
            headerTitle: 'Claim Deal',
            headerBackTitle: 'Back',
            headerTintColor: '#FF6B35',
          }}
        />
        <Stack.Screen
          name="deals/[id]/qr"
          options={{
            headerShown: true,
            headerTitle: 'Your QR Code',
            headerBackTitle: 'Back',
            headerTintColor: '#FF6B35',
          }}
        />
        <Stack.Screen
          name="venue/[slug]/takeaway"
          options={{
            headerShown: true,
            headerTitle: 'Order Takeaway',
            headerBackTitle: 'Back',
            headerTintColor: '#FF6B35',
          }}
        />
        <Stack.Screen
          name="orders/[id]"
          options={{
            headerShown: true,
            headerTitle: 'Order Tracking',
            headerBackTitle: 'Back',
            headerTintColor: '#FF6B35',
          }}
        />
        <Stack.Screen
          name="orders/index"
          options={{
            headerShown: true,
            headerTitle: 'Order History',
            headerBackTitle: 'Back',
            headerTintColor: '#FF6B35',
          }}
        />
        <Stack.Screen
          name="notifications"
          options={{
            headerShown: true,
            headerTitle: 'Notifications',
            headerBackTitle: 'Back',
            headerTintColor: '#FF6B35',
          }}
        />
      </Stack>
    </AuthProvider>
  );
}
