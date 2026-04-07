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

export default function TerminalSetupScreen() {
  const { registerTerminal, terminal, isLoading, error, clearError } = useAuth();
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
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Text style={styles.title}>Terminal Setup</Text>
          <Text style={styles.subtitle}>
            Register this device as a POS terminal
          </Text>
        </View>

        {terminal ? (
          <View style={styles.successCard}>
            <View style={styles.successIcon}>
              <Text style={styles.successIconText}>OK</Text>
            </View>
            <Text style={styles.successTitle}>Terminal Registered</Text>
            <View style={styles.codeDisplay}>
              <Text style={styles.codeLabel}>Terminal Code</Text>
              <Text style={styles.codeValue}>{terminal.code}</Text>
            </View>
            <Text style={styles.successHint}>
              Use this code to identify this terminal in the admin panel.
            </Text>
            <Link href="/(auth)/login" asChild>
              <Pressable style={styles.continueButton}>
                <Text style={styles.continueButtonText}>Continue to Login</Text>
              </Pressable>
            </Link>
          </View>
        ) : (
          <View style={styles.form}>
            {error && (
              <Pressable style={styles.errorBanner} onPress={clearError}>
                <Text style={styles.errorText}>{error}</Text>
              </Pressable>
            )}

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Terminal Name</Text>
              <TextInput
                style={styles.input}
                value={terminalName}
                onChangeText={setTerminalName}
                placeholder="e.g., Front Counter, Bar POS"
                placeholderTextColor="#555"
                autoCapitalize="words"
                editable={!isLoading}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Restaurant ID / Slug</Text>
              <TextInput
                style={styles.input}
                value={tenantSlug}
                onChangeText={setTenantSlug}
                placeholder="e.g., joes-pizza"
                placeholderTextColor="#555"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!isLoading}
              />
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.registerButton,
                pressed && styles.registerButtonPressed,
                isLoading && styles.registerButtonDisabled,
              ]}
              onPress={handleRegister}
              disabled={isLoading || !terminalName.trim() || !tenantSlug.trim()}
            >
              {isLoading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.registerButtonText}>Register Terminal</Text>
              )}
            </Pressable>

            <Link href="/(auth)/login" asChild>
              <Pressable style={styles.backLink}>
                <Text style={styles.backLinkText}>Back to Login</Text>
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
    backgroundColor: '#1a1a2e',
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
    color: '#fff',
    fontSize: 28,
    fontWeight: 'bold',
  },
  subtitle: {
    color: '#8888aa',
    fontSize: 15,
    marginTop: 4,
  },
  form: {
    gap: 16,
  },
  errorBanner: {
    backgroundColor: '#ef5350',
    borderRadius: 10,
    padding: 14,
  },
  errorText: {
    color: '#fff',
    fontSize: 14,
  },
  inputGroup: {
    gap: 6,
  },
  label: {
    color: '#8888aa',
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    backgroundColor: '#16213e',
    borderWidth: 1,
    borderColor: '#2d2d44',
    borderRadius: 10,
    padding: 14,
    color: '#fff',
    fontSize: 16,
  },
  registerButton: {
    backgroundColor: '#6c63ff',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  registerButtonPressed: {
    backgroundColor: '#5a52e0',
  },
  registerButtonDisabled: {
    opacity: 0.6,
  },
  registerButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
  },
  backLink: {
    alignItems: 'center',
    marginTop: 12,
  },
  backLinkText: {
    color: '#6c63ff',
    fontSize: 14,
    fontWeight: '600',
  },
  successCard: {
    backgroundColor: '#16213e',
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2d2d44',
  },
  successIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#00c853',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  successIconText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  successTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 20,
  },
  codeDisplay: {
    backgroundColor: '#1a1a2e',
    borderRadius: 10,
    padding: 16,
    alignItems: 'center',
    width: '100%',
    marginBottom: 12,
  },
  codeLabel: {
    color: '#8888aa',
    fontSize: 12,
    marginBottom: 4,
  },
  codeValue: {
    color: '#6c63ff',
    fontSize: 28,
    fontWeight: 'bold',
    letterSpacing: 4,
  },
  successHint: {
    color: '#8888aa',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 20,
  },
  continueButton: {
    backgroundColor: '#6c63ff',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 32,
  },
  continueButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});
