import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { Link } from 'expo-router';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, typography, spacing, radius } from '@/lib/theme';

export default function TerminalSetupScreen() {
  const { registerTerminal, terminal, isLoading, error, clearError } = useAuth();
  const theme = useTheme();
  const [terminalName, setTerminalName] = useState('');
  const [tenantSlug, setTenantSlug] = useState('');

  async function handleRegister() {
    if (!terminalName.trim() || !tenantSlug.trim()) return;
    try {
      await registerTerminal(terminalName.trim(), tenantSlug.trim());
    } catch {
      // Error handled via context state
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
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.text }]}>Terminal Setup</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Register this device as a POS terminal
          </Text>
        </View>

        {terminal ? (
          <View style={[styles.successCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={[styles.successIcon, { backgroundColor: theme.success }]}>
              <Text style={[styles.successIconText, { color: theme.text }]}>OK</Text>
            </View>
            <Text style={[styles.successTitle, { color: theme.text }]}>Terminal Registered</Text>
            <View style={[styles.codeDisplay, { backgroundColor: theme.background }]}>
              <Text style={[styles.codeLabel, { color: theme.textSecondary }]}>Terminal Code</Text>
              <Text style={[styles.codeValue, { color: theme.accent }]}>{terminal.code}</Text>
            </View>
            <Text style={[styles.successHint, { color: theme.textSecondary }]}>
              Use this code to identify this terminal in the admin panel.
            </Text>
            <Link href="/(auth)/login" asChild>
              <Pressable style={[styles.continueButton, { backgroundColor: theme.accent }]}>
                <Text style={[styles.continueButtonText, { color: theme.text }]}>Continue to Login</Text>
              </Pressable>
            </Link>
          </View>
        ) : (
          <View style={styles.form}>
            {error && (
              <Pressable style={[styles.errorBanner, { backgroundColor: theme.error }]} onPress={clearError}>
                <Text style={[styles.errorText, { color: theme.text }]}>{error}</Text>
              </Pressable>
            )}

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Terminal Name</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }]}
                value={terminalName}
                onChangeText={setTerminalName}
                placeholder="e.g., Front Counter, Bar POS"
                placeholderTextColor={theme.textMuted}
                autoCapitalize="words"
                editable={!isLoading}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Restaurant ID / Slug</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }]}
                value={tenantSlug}
                onChangeText={setTenantSlug}
                placeholder="e.g., joes-pizza"
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!isLoading}
              />
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.registerButton,
                { backgroundColor: theme.accent },
                pressed && styles.registerButtonPressed,
                isLoading && styles.registerButtonDisabled,
              ]}
              onPress={handleRegister}
              disabled={isLoading || !terminalName.trim() || !tenantSlug.trim()}
            >
              {isLoading ? (
                <ActivityIndicator color={theme.text} />
              ) : (
                <Text style={[styles.registerButtonText, { color: theme.text }]}>Register Terminal</Text>
              )}
            </Pressable>

            <Link href="/(auth)/login" asChild>
              <Pressable style={styles.backLink}>
                <Text style={[styles.backLinkText, { color: theme.accent }]}>Back to Login</Text>
              </Pressable>
            </Link>
          </View>
        )}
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
  header: {
    marginBottom: 32,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
  },
  subtitle: {
    fontSize: 15,
    marginTop: 4,
  },
  form: {
    gap: 16,
  },
  errorBanner: {
    borderRadius: 10,
    padding: 14,
  },
  errorText: {
    fontSize: 14,
  },
  inputGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    fontSize: 16,
  },
  registerButton: {
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  registerButtonPressed: {
    opacity: 0.85,
  },
  registerButtonDisabled: {
    opacity: 0.6,
  },
  registerButtonText: {
    fontSize: 17,
    fontWeight: 'bold',
  },
  backLink: {
    alignItems: 'center',
    marginTop: 12,
  },
  backLinkText: {
    fontSize: 14,
    fontWeight: '600',
  },
  successCard: {
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
  },
  successIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  successIconText: {
    fontSize: 20,
    fontWeight: 'bold',
  },
  successTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 20,
  },
  codeDisplay: {
    borderRadius: 10,
    padding: 16,
    alignItems: 'center',
    width: '100%',
    marginBottom: 12,
  },
  codeLabel: {
    fontSize: 12,
    marginBottom: 4,
  },
  codeValue: {
    fontSize: 28,
    fontWeight: 'bold',
    letterSpacing: 4,
  },
  successHint: {
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 20,
  },
  continueButton: {
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 32,
  },
  continueButtonText: {
    fontSize: 16,
    fontWeight: 'bold',
  },
});
