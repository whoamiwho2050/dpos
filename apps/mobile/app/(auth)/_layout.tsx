import { Stack } from 'expo-router';

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="pin" />
      <Stack.Screen name="terminal-setup" />
      <Stack.Screen name="signup" />
    </Stack>
  );
}
