import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '@/contexts/AuthContext';
import { SyncProvider } from '@/contexts/SyncContext';
import { SocketProvider } from '@/contexts/SocketContext';
import { ThemeModeContext } from '@/lib/theme';

export default function RootLayout() {
  return (
    <ThemeModeContext.Provider value="dark">
      <AuthProvider>
        <SocketProvider>
          <SyncProvider>
            <StatusBar style="light" />
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(auth)" />
              <Stack.Screen name="(staff)" />
              <Stack.Screen name="(customer)" />
              <Stack.Screen name="(super-admin)" />
            </Stack>
          </SyncProvider>
        </SocketProvider>
      </AuthProvider>
    </ThemeModeContext.Provider>
  );
}
