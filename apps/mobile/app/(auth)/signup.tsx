import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { Link, useRouter } from 'expo-router';
import axios from 'axios';
import { config } from '@/lib/config';
import { useTheme, typography, spacing, radius } from '@/lib/theme';

const PLANS = [
  { id: 'starter', name: 'Starter', price: 'Free', description: 'Up to 1 terminal' },
  { id: 'professional', name: 'Professional', price: '$49/mo', description: 'Up to 5 terminals' },
  { id: 'enterprise', name: 'Enterprise', price: '$149/mo', description: 'Unlimited terminals' },
];

export default function SignupScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [step, setStep] = useState<'info' | 'plan'>('info');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [restaurantName, setRestaurantName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [selectedPlan, setSelectedPlan] = useState('starter');

  async function handleSignup() {
    setIsLoading(true);
    setError(null);

    try {
      await axios.post(`${config.apiUrl}/auth/register`, {
        restaurant_name: restaurantName,
        owner_name: ownerName,
        email,
        password,
        plan: selectedPlan,
      });
      router.replace('/(auth)/login');
    } catch (err: any) {
      setError(err.response?.data?.error || err.message || 'Signup failed');
    } finally {
      setIsLoading(false);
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
          <Text style={[styles.title, { color: theme.text }]}>Get Started</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            {step === 'info' ? 'Tell us about your restaurant' : 'Choose your plan'}
          </Text>
        </View>

        {error && (
          <Pressable style={[styles.errorBanner, { backgroundColor: theme.error }]} onPress={() => setError(null)}>
            <Text style={[styles.errorText, { color: theme.text }]}>{error}</Text>
          </Pressable>
        )}

        {step === 'info' ? (
          <View style={styles.form}>
            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Restaurant Name</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }]}
                value={restaurantName}
                onChangeText={setRestaurantName}
                placeholder="Your restaurant name"
                placeholderTextColor={theme.textMuted}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Owner Name</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }]}
                value={ownerName}
                onChangeText={setOwnerName}
                placeholder="Full name"
                placeholderTextColor={theme.textMuted}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Email</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }]}
                value={email}
                onChangeText={setEmail}
                placeholder="email@example.com"
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Password</Text>
              <TextInput
                style={[styles.input, { backgroundColor: theme.surface, borderColor: theme.border, color: theme.text }]}
                value={password}
                onChangeText={setPassword}
                placeholder="Create a password"
                placeholderTextColor={theme.textMuted}
                secureTextEntry
              />
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.nextButton,
                { backgroundColor: theme.accent },
                pressed && styles.nextButtonPressed,
              ]}
              onPress={() => setStep('plan')}
              disabled={!restaurantName || !ownerName || !email || !password}
            >
              <Text style={[styles.nextButtonText, { color: theme.text }]}>Next: Choose Plan</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.form}>
            {PLANS.map((plan) => (
              <Pressable
                key={plan.id}
                style={[
                  styles.planCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                  selectedPlan === plan.id && { borderColor: theme.accent },
                ]}
                onPress={() => setSelectedPlan(plan.id)}
              >
                <View style={styles.planHeader}>
                  <Text style={[styles.planName, { color: theme.text }]}>{plan.name}</Text>
                  <Text style={[styles.planPrice, { color: theme.accent }]}>{plan.price}</Text>
                </View>
                <Text style={[styles.planDescription, { color: theme.textSecondary }]}>{plan.description}</Text>
                <View
                  style={[
                    styles.planRadio,
                    { borderColor: theme.border },
                    selectedPlan === plan.id && { borderColor: theme.accent, backgroundColor: theme.accent },
                  ]}
                />
              </Pressable>
            ))}

            <View style={styles.buttonRow}>
              <Pressable
                style={[styles.backButton, { borderColor: theme.border }]}
                onPress={() => setStep('info')}
              >
                <Text style={[styles.backButtonText, { color: theme.textSecondary }]}>Back</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.signupButton,
                  { backgroundColor: theme.accent },
                  pressed && styles.signupButtonPressed,
                  isLoading && styles.signupButtonDisabled,
                ]}
                onPress={handleSignup}
                disabled={isLoading}
              >
                {isLoading ? (
                  <ActivityIndicator color={theme.text} />
                ) : (
                  <Text style={[styles.signupButtonText, { color: theme.text }]}>Create Account</Text>
                )}
              </Pressable>
            </View>
          </View>
        )}

        <Link href="/(auth)/login" asChild>
          <Pressable style={styles.loginLink}>
            <Text style={[styles.loginLinkText, { color: theme.accent }]}>Already have an account? Log in</Text>
          </Pressable>
        </Link>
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
    padding: 24,
    paddingTop: 60,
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
    marginBottom: 16,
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
  nextButton: {
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  nextButtonPressed: {
    opacity: 0.85,
  },
  nextButtonText: {
    fontSize: 17,
    fontWeight: 'bold',
  },
  planCard: {
    borderRadius: 12,
    padding: 18,
    borderWidth: 2,
    position: 'relative',
  },
  planHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  planName: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  planPrice: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  planDescription: {
    fontSize: 13,
  },
  planRadio: {
    position: 'absolute',
    top: 18,
    right: 18,
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  backButton: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    borderWidth: 1,
  },
  backButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  signupButton: {
    flex: 2,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
  },
  signupButtonPressed: {
    opacity: 0.85,
  },
  signupButtonDisabled: {
    opacity: 0.6,
  },
  signupButtonText: {
    fontSize: 17,
    fontWeight: 'bold',
  },
  loginLink: {
    alignItems: 'center',
    marginTop: 24,
  },
  loginLinkText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
