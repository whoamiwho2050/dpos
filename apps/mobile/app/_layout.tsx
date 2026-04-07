import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '@/contexts/AuthContext';
import { SyncProvider } from '@/contexts/SyncContext';
import { SocketProvider } from '@/contexts/SocketContext';

export default function RootLayout() {
  return (
    <AuthProvider>
      <SocketProvider>
        <SyncProvider>
          <StatusBar style="auto" />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="(staff)" />
            <Stack.Screen name="(customer)" />
            <Stack.Screen name="(super-admin)" />
          </Stack>
        </SyncProvider>
      </SocketProvider>
    </AuthProvider>
  );
}
