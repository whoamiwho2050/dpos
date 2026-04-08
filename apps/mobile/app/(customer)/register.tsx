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
import { useTheme, typography, spacing, radius } from '@/lib/theme';

// ─── Component ───────────────────────────────────────────────────────────────

export default function CustomerRegisterScreen() {
  const router = useRouter();
  const { register, isLoading, clearError } = useCustomerAuth();
  const theme = useTheme();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState('');

  const styles = createStyles(theme);

  // ─── Validation ───────────────────────────────────────────────────────

  const passwordStrength = (() => {
    if (!password) return null;
    if (password.length < 6) return { label: 'Too short', color: theme.error };
    let score = 0;
    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    if (score <= 1) return { label: 'Weak', color: theme.error };
    if (score === 2) return { label: 'Fair', color: '#ff9800' };
    if (score === 3) return { label: 'Good', color: '#4fc3f7' };
    return { label: 'Strong', color: theme.success };
  })();

  const handleRegister = useCallback(async () => {
    setLocalError('');
    clearError();

    if (!name.trim()) {
      setLocalError('Name is required');
      return;
    }
    if (!email.trim()) {
      setLocalError('Email is required');
      return;
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match');
      return;
    }

    try {
      await register({ name: name.trim(), email: email.trim(), phone: phone.trim(), password });
      router.back();
    } catch (err: any) {
      setLocalError(err.message || 'Registration failed');
    }
  }, [name, email, phone, password, confirmPassword, register, clearError, router]);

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
            <Text style={styles.heroIcon}>{'\uD83C\uDF89'}</Text>
            <Text style={styles.heroTitle}>Create Account</Text>
            <Text style={styles.heroSubtitle}>Join us for faster ordering and rewards</Text>
          </View>

          {/* Form */}
          <View style={styles.form}>
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Full Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="John Doe"
                placeholderTextColor={theme.textMuted}
                value={name}
                onChangeText={setName}
                autoComplete="name"
                returnKeyType="next"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Email *</Text>
              <TextInput
                style={styles.input}
                placeholder="your@email.com"
                placeholderTextColor={theme.textMuted}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                returnKeyType="next"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Phone</Text>
              <TextInput
                style={styles.input}
                placeholder="+1 (555) 000-0000"
                placeholderTextColor={theme.textMuted}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                autoComplete="tel"
                returnKeyType="next"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Password *</Text>
              <View style={styles.passwordRow}>
                <TextInput
                  style={[styles.input, styles.passwordInput]}
                  placeholder="Min 6 characters"
                  placeholderTextColor={theme.textMuted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  returnKeyType="next"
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
              {passwordStrength && (
                <View style={styles.strengthRow}>
                  <View style={[styles.strengthBar, { backgroundColor: passwordStrength.color, flex: password.length >= 8 ? (passwordStrength.label === 'Strong' ? 4 : passwordStrength.label === 'Good' ? 3 : 2) : 1 }]} />
                  <View style={[styles.strengthBarBg, { flex: 4 - (password.length >= 8 ? (passwordStrength.label === 'Strong' ? 4 : passwordStrength.label === 'Good' ? 3 : 2) : 1) }]} />
                  <Text style={[styles.strengthLabel, { color: passwordStrength.color }]}>
                    {passwordStrength.label}
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Confirm Password *</Text>
              <TextInput
                style={[
                  styles.input,
                  confirmPassword && password !== confirmPassword && styles.inputError,
                ]}
                placeholder="Re-enter password"
                placeholderTextColor={theme.textMuted}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showPassword}
                returnKeyType="done"
                onSubmitEditing={handleRegister}
              />
              {confirmPassword && password !== confirmPassword && (
                <Text style={styles.mismatchText}>Passwords do not match</Text>
              )}
            </View>

            {localError ? (
              <View style={styles.errorCard}>
                <Text style={styles.errorText}>{localError}</Text>
              </View>
            ) : null}

            <Pressable
              style={[styles.registerBtn, isLoading && styles.registerBtnDisabled]}
              onPress={handleRegister}
              disabled={isLoading}
            >
              {isLoading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.registerBtnText}>Create Account</Text>
              )}
            </Pressable>
          </View>

          {/* Social Login Placeholders */}
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or sign up with</Text>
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

          {/* Login Link */}
          <View style={styles.loginRow}>
            <Text style={styles.loginText}>Already have an account? </Text>
            <Pressable onPress={() => router.replace('/(customer)/login')}>
              <Text style={styles.loginLink}>Sign In</Text>
            </Pressable>
          </View>

          {/* Terms */}
          <Text style={styles.terms}>
            By creating an account, you agree to our Terms of Service and Privacy Policy.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const createStyles = (theme: ReturnType<typeof useTheme>) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  content: { padding: 24, paddingBottom: 40 },

  headerRow: { marginBottom: 8 },
  backArrow: { color: theme.accent, fontSize: 28, fontWeight: '700' },

  hero: { alignItems: 'center', marginBottom: 28, marginTop: 8 },
  heroIcon: { fontSize: 48, marginBottom: 12 },
  heroTitle: { color: theme.text, fontSize: 28, fontWeight: '800' },
  heroSubtitle: { color: theme.textSecondary, fontSize: 15, marginTop: 4, textAlign: 'center' },

  form: { gap: 14 },
  inputGroup: { gap: 6 },
  label: { color: theme.textSecondary, fontSize: 14, fontWeight: '600' },
  input: {
    backgroundColor: theme.surface, borderRadius: 12, padding: 16,
    color: theme.text, fontSize: 16, borderWidth: 1, borderColor: theme.border,
  },
  inputError: { borderColor: theme.error },
  passwordRow: { position: 'relative' },
  passwordInput: { paddingRight: 50 },
  showPasswordBtn: {
    position: 'absolute', right: 14, top: 0, bottom: 0, justifyContent: 'center',
  },
  showPasswordText: { fontSize: 18 },

  strengthRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4,
  },
  strengthBar: { height: 3, borderRadius: 2 },
  strengthBarBg: { height: 3, borderRadius: 2, backgroundColor: theme.border },
  strengthLabel: { fontSize: 12, fontWeight: '700', minWidth: 50 },

  mismatchText: { color: theme.error, fontSize: 12, fontWeight: '600' },

  errorCard: {
    backgroundColor: theme.errorBg, borderRadius: 10, padding: 12,
    borderWidth: 1, borderColor: theme.error + '40',
  },
  errorText: { color: theme.error, fontSize: 14, textAlign: 'center' },

  registerBtn: {
    backgroundColor: theme.accent, borderRadius: 14, paddingVertical: 18,
    alignItems: 'center', marginTop: 8,
    shadowColor: theme.accent, shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3, shadowRadius: 10, elevation: 6,
  },
  registerBtnDisabled: { opacity: 0.6 },
  registerBtnText: { color: '#fff', fontSize: 17, fontWeight: '800' },

  divider: { flexDirection: 'row', alignItems: 'center', marginVertical: 24 },
  dividerLine: { flex: 1, height: 1, backgroundColor: theme.border },
  dividerText: { color: theme.textMuted, fontSize: 13, paddingHorizontal: 14 },

  socialRow: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  socialBtn: {
    flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8,
    backgroundColor: theme.surface, borderRadius: 12, paddingVertical: 16,
    borderWidth: 1, borderColor: theme.border,
  },
  socialIcon: { fontSize: 18, color: theme.text, fontWeight: '800' },
  socialLabel: { color: theme.text, fontSize: 15, fontWeight: '600' },

  loginRow: { flexDirection: 'row', justifyContent: 'center', marginBottom: 16 },
  loginText: { color: theme.textMuted, fontSize: 15 },
  loginLink: { color: theme.accent, fontSize: 15, fontWeight: '700' },

  terms: {
    color: theme.textMuted, fontSize: 12, textAlign: 'center', lineHeight: 18,
  },
});
