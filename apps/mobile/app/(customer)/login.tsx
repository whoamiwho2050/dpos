import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useCustomerAuth } from '@/contexts/CustomerAuthContext';

// ─── Theme ───────────────────────────────────────────────────────────────────

const T = {
  bg: '#0f0f23',
  surface: '#1a1a3e',
  card: '#1e1e42',
  accent: '#6c63ff',
  border: '#2a2a52',
  text: '#ffffff',
  textSecondary: '#b0b0cc',
  textMuted: '#8888aa',
  error: '#ff4757',
};

// ─── Component ───────────────────────────────────────────────────────────────

export default function CustomerLoginScreen() {
  const router = useRouter();
  const { login, isLoading, error, clearError } = useCustomerAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState('');

  const handleLogin = useCallback(async () => {
    setLocalError('');
    clearError();

    if (!email.trim()) {
      setLocalError('Email is required');
      return;
    }
    if (!password) {
      setLocalError('Password is required');
      return;
    }

    try {
      await login(email.trim(), password);
      router.back();
    } catch (err: any) {
      setLocalError(err.message || 'Login failed');
    }
  }, [email, password, login, clearError, router]);

  const displayError = localError || error;

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* Header */}
          <View style={styles.headerRow}>
            <Pressable onPress={() => router.back()}>
              <Text style={styles.backArrow}>{'\u2190'}</Text>
            </Pressable>
          </View>

          <View style={styles.hero}>
            <Text style={styles.heroIcon}>{'\uD83D\uDC4B'}</Text>
            <Text style={styles.heroTitle}>Welcome Back</Text>
            <Text style={styles.heroSubtitle}>Sign in to your account</Text>
          </View>

          {/* Form */}
          <View style={styles.form}>
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Email or Phone</Text>
              <TextInput
                style={styles.input}
                placeholder="your@email.com"
                placeholderTextColor={T.textMuted}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                returnKeyType="next"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordRow}>
                <TextInput
                  style={[styles.input, styles.passwordInput]}
                  placeholder="Enter your password"
                  placeholderTextColor={T.textMuted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                />
                <Pressable
                  style={styles.showPasswordBtn}
                  onPress={() => setShowPassword(!showPassword)}
                >
                  <Text style={styles.showPasswordText}>
                    {showPassword ? '\uD83D\uDC41' : '\uD83D\uDC41\u200D\uD83D\uDDE8'}
                  </Text>
                </Pressable>
              </View>
            </View>

            <Pressable style={styles.forgotBtn}>
              <Text style={styles.forgotText}>Forgot Password?</Text>
            </Pressable>

            {displayError ? (
              <View style={styles.errorCard}>
                <Text style={styles.errorText}>{displayError}</Text>
              </View>
            ) : null}

            <Pressable
              style={[styles.loginBtn, isLoading && styles.loginBtnDisabled]}
              onPress={handleLogin}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.loginBtnText}>Sign In</Text>
              )}
            </Pressable>
          </View>

          {/* Social Login Placeholders */}
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or continue with</Text>
            <View style={styles.dividerLine} />
          </View>

          <View style={styles.socialRow}>
            <Pressable style={styles.socialBtn}>
              <Text style={styles.socialIcon}>G</Text>
              <Text style={styles.socialLabel}>Google</Text>
            </Pressable>
            <Pressable style={styles.socialBtn}>
              <Text style={styles.socialIcon}>{'\uF8FF'}</Text>
              <Text style={styles.socialLabel}>Apple</Text>
            </Pressable>
          </View>

          {/* Register Link */}
          <View style={styles.registerRow}>
            <Text style={styles.registerText}>Don't have an account? </Text>
            <Pressable onPress={() => router.replace('/(customer)/register')}>
              <Text style={styles.registerLink}>Sign Up</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  content: { padding: 24, paddingBottom: 40 },

  headerRow: { marginBottom: 8 },
  backArrow: { color: T.accent, fontSize: 28, fontWeight: '700' },

  hero: { alignItems: 'center', marginBottom: 32, marginTop: 16 },
  heroIcon: { fontSize: 48, marginBottom: 12 },
  heroTitle: { color: T.text, fontSize: 28, fontWeight: '800' },
  heroSubtitle: { color: T.textSecondary, fontSize: 16, marginTop: 4 },

  form: { gap: 16 },
  inputGroup: { gap: 6 },
  label: { color: T.textSecondary, fontSize: 14, fontWeight: '600' },
  input: {
    backgroundColor: T.surface, borderRadius: 12, padding: 16,
    color: T.text, fontSize: 16, borderWidth: 1, borderColor: T.border,
  },
  passwordRow: { position: 'relative' },
  passwordInput: { paddingRight: 50 },
  showPasswordBtn: {
    position: 'absolute', right: 14, top: 0, bottom: 0, justifyContent: 'center',
  },
  showPasswordText: { fontSize: 18 },

  forgotBtn: { alignSelf: 'flex-end' },
  forgotText: { color: T.accent, fontSize: 14, fontWeight: '600' },

  errorCard: {
    backgroundColor: '#3a1a1a', borderRadius: 10, padding: 12,
    borderWidth: 1, borderColor: '#5a2a2a',
  },
  errorText: { color: T.error, fontSize: 14, textAlign: 'center' },

  loginBtn: {
    backgroundColor: T.accent, borderRadius: 14, paddingVertical: 18,
    alignItems: 'center', marginTop: 8,
    shadowColor: T.accent, shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 10, elevation: 6,
  },
  loginBtnDisabled: { opacity: 0.6 },
  loginBtnText: { color: '#fff', fontSize: 17, fontWeight: '800' },

  divider: { flexDirection: 'row', alignItems: 'center', marginVertical: 28 },
  dividerLine: { flex: 1, height: 1, backgroundColor: T.border },
  dividerText: { color: T.textMuted, fontSize: 13, paddingHorizontal: 14 },

  socialRow: { flexDirection: 'row', gap: 12, marginBottom: 32 },
  socialBtn: {
    flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8,
    backgroundColor: T.surface, borderRadius: 12, paddingVertical: 16,
    borderWidth: 1, borderColor: T.border,
  },
  socialIcon: { fontSize: 18, color: T.text, fontWeight: '800' },
  socialLabel: { color: T.text, fontSize: 15, fontWeight: '600' },

  registerRow: { flexDirection: 'row', justifyContent: 'center' },
  registerText: { color: T.textMuted, fontSize: 15 },
  registerLink: { color: T.accent, fontSize: 15, fontWeight: '700' },
});
