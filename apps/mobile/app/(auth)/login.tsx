import React, { useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { Link } from 'expo-router';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, typography, spacing } from '@/lib/theme';
import { GlassCard } from '@/components/ui/GlassCard';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Icon } from '@/components/ui/Icon';

export default function LoginScreen() {
  const { login, isLoading, error, clearError } = useAuth();
  const theme = useTheme();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  async function handleLogin() {
    if (!username.trim() || !password.trim()) return;
    try {
      await login(username.trim(), password);
    } catch {
      // Error is handled via context state
    }
  }

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Logo */}
        <View style={styles.logoSection}>
          <GlassCard
            intensity="high"
            style={{
              width: 80,
              height: 80,
              borderRadius: 24,
              justifyContent: 'center',
              alignItems: 'center',
              padding: 0,
            }}
          >
            <Text style={[styles.logoText, { color: theme.accent }]}>T</Text>
          </GlassCard>
          <Text style={[typography.displayMedium, { color: theme.text, marginTop: spacing.lg }]}>
            tkawa POS
          </Text>
          <Text style={[typography.bodyMedium, { color: theme.textMuted, marginTop: spacing.xs }]}>
            Restaurant Management System
          </Text>
        </View>

        {/* Form */}
        <GlassCard style={styles.formCard}>
          {error && (
            <Pressable
              style={[styles.errorBanner, { backgroundColor: theme.errorBg }]}
              onPress={clearError}
            >
              <Icon name="AlertCircle" size={16} color={theme.error} />
              <Text style={[typography.bodyMedium, { color: theme.error, flex: 1 }]}>
                {error}
              </Text>
              <Text style={[typography.bodySmall, { color: theme.error, opacity: 0.7 }]}>
                Dismiss
              </Text>
            </Pressable>
          )}

          <Input
            label="Username or Email"
            value={username}
            onChangeText={setUsername}
            placeholder="Enter username or email"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            editable={!isLoading}
          />

          <Input
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="Enter password"
            secureTextEntry
            returnKeyType="done"
            onSubmitEditing={handleLogin}
            editable={!isLoading}
          />

          <Button
            label="Log In"
            onPress={handleLogin}
            variant="primary"
            size="lg"
            loading={isLoading}
            disabled={!username.trim() || !password.trim()}
          />

          <View style={styles.links}>
            <Link href="/(auth)/terminal-setup" asChild>
              <Pressable>
                <Text style={[typography.labelLarge, { color: theme.accent }]}>
                  Set Up Terminal
                </Text>
              </Pressable>
            </Link>

            <Link href="/(auth)/signup" asChild>
              <Pressable>
                <Text style={[typography.labelLarge, { color: theme.accent }]}>
                  Create Account
                </Text>
              </Pressable>
            </Link>
          </View>
        </GlassCard>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  logoSection: {
    alignItems: 'center',
    marginBottom: 48,
  },
  logoText: {
    fontSize: 36,
    fontWeight: '800',
  },
  formCard: {
    gap: 16,
  },
  errorBanner: {
    borderRadius: 10,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  links: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
});
