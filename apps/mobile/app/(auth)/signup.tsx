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

const PLANS = [
  { id: 'starter', name: 'Starter', price: 'Free', description: 'Up to 1 terminal' },
  { id: 'professional', name: 'Professional', price: '$49/mo', description: 'Up to 5 terminals' },
  { id: 'enterprise', name: 'Enterprise', price: '$149/mo', description: 'Unlimited terminals' },
];

export default function SignupScreen() {
  const router = useRouter();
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
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Text style={styles.title}>Get Started</Text>
          <Text style={styles.subtitle}>
            {step === 'info' ? 'Tell us about your restaurant' : 'Choose your plan'}
          </Text>
        </View>

        {error && (
          <Pressable style={styles.errorBanner} onPress={() => setError(null)}>
            <Text style={styles.errorText}>{error}</Text>
          </Pressable>
        )}

        {step === 'info' ? (
          <View style={styles.form}>
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Restaurant Name</Text>
              <TextInput
                style={styles.input}
                value={restaurantName}
                onChangeText={setRestaurantName}
                placeholder="Your restaurant name"
                placeholderTextColor="#555"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Owner Name</Text>
              <TextInput
                style={styles.input}
                value={ownerName}
                onChangeText={setOwnerName}
                placeholder="Full name"
                placeholderTextColor="#555"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="email@example.com"
                placeholderTextColor="#555"
                autoCapitalize="none"
                keyboardType="email-address"
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={styles.label}>Password</Text>
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder="Create a password"
                placeholderTextColor="#555"
                secureTextEntry
              />
            </View>

            <Pressable
              style={({ pressed }) => [
                styles.nextButton,
                pressed && styles.nextButtonPressed,
              ]}
              onPress={() => setStep('plan')}
              disabled={!restaurantName || !ownerName || !email || !password}
            >
              <Text style={styles.nextButtonText}>Next: Choose Plan</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.form}>
            {PLANS.map((plan) => (
              <Pressable
                key={plan.id}
                style={[
                  styles.planCard,
                  selectedPlan === plan.id && styles.planCardSelected,
                ]}
                onPress={() => setSelectedPlan(plan.id)}
              >
                <View style={styles.planHeader}>
                  <Text style={styles.planName}>{plan.name}</Text>
                  <Text style={styles.planPrice}>{plan.price}</Text>
                </View>
                <Text style={styles.planDescription}>{plan.description}</Text>
                <View
                  style={[
                    styles.planRadio,
                    selectedPlan === plan.id && styles.planRadioSelected,
                  ]}
                />
              </Pressable>
            ))}

            <View style={styles.buttonRow}>
              <Pressable
                style={styles.backButton}
                onPress={() => setStep('info')}
              >
                <Text style={styles.backButtonText}>Back</Text>
              </Pressable>

              <Pressable
                style={({ pressed }) => [
                  styles.signupButton,
                  pressed && styles.signupButtonPressed,
                  isLoading && styles.signupButtonDisabled,
                ]}
                onPress={handleSignup}
                disabled={isLoading}
              >
                {isLoading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.signupButtonText}>Create Account</Text>
                )}
              </Pressable>
            </View>
          </View>
        )}

        <Link href="/(auth)/login" asChild>
          <Pressable style={styles.loginLink}>
            <Text style={styles.loginLinkText}>Already have an account? Log in</Text>
          </Pressable>
        </Link>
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
    padding: 24,
    paddingTop: 60,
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
    marginBottom: 16,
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
  nextButton: {
    backgroundColor: '#6c63ff',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  nextButtonPressed: {
    backgroundColor: '#5a52e0',
  },
  nextButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
  },
  planCard: {
    backgroundColor: '#16213e',
    borderRadius: 12,
    padding: 18,
    borderWidth: 2,
    borderColor: '#2d2d44',
    position: 'relative',
  },
  planCardSelected: {
    borderColor: '#6c63ff',
  },
  planHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  planName: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  planPrice: {
    color: '#6c63ff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  planDescription: {
    color: '#8888aa',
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
    borderColor: '#2d2d44',
  },
  planRadioSelected: {
    borderColor: '#6c63ff',
    backgroundColor: '#6c63ff',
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
    borderColor: '#2d2d44',
  },
  backButtonText: {
    color: '#8888aa',
    fontSize: 16,
    fontWeight: '600',
  },
  signupButton: {
    flex: 2,
    backgroundColor: '#6c63ff',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
  },
  signupButtonPressed: {
    backgroundColor: '#5a52e0',
  },
  signupButtonDisabled: {
    opacity: 0.6,
  },
  signupButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
  },
  loginLink: {
    alignItems: 'center',
    marginTop: 24,
  },
  loginLinkText: {
    color: '#6c63ff',
    fontSize: 14,
    fontWeight: '600',
  },
});
