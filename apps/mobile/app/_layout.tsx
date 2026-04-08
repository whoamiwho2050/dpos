import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider } from '@/contexts/AuthContext';
import { SyncProvider } from '@/contexts/SyncContext';
import { SocketProvider } from '@/contexts/SocketContext';
import { ThemeModeContext, ThemePreferenceProvider, useIsDark } from '@/lib/theme';

function AppContent() {
  const isDark = useIsDark();

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(staff)" />
        <Stack.Screen name="(customer)" />
        <Stack.Screen name="(super-admin)" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <ThemePreferenceProvider>
      <ThemeModeContext.Provider value="dark">
        <AuthProvider>
          <SocketProvider>
            <SyncProvider>
              <AppContent />
            </SyncProvider>
          </SocketProvider>
        </AuthProvider>
      </ThemeModeContext.Provider>
    </ThemePreferenceProvider>
  );
}
