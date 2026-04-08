import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { PinPad } from '@/components/common/PinPad';
import * as storage from '@/lib/storage';
import { useTheme, typography, spacing, radius } from '@/lib/theme';

const PIN_LENGTH = 4;

export default function PinScreen() {
  const { pinLogin, unlockWithBiometrics, isLoading, error, clearError } = useAuth();
  const theme = useTheme();
  const [pin, setPin] = useState('');
  const [staffName, setStaffName] = useState('');
  const [hasBiometrics, setHasBiometrics] = useState(false);

  useEffect(() => {
    loadStaffInfo();
    checkBiometrics();
  }, []);

  useEffect(() => {
    if (pin.length === PIN_LENGTH) {
      handlePinComplete(pin);
    }
  }, [pin]);

  async function loadStaffInfo() {
    const lastUser = await storage.getLastUser();
    if (lastUser) {
      setStaffName(lastUser);
    }
  }

  async function checkBiometrics() {
    try {
      const result = await unlockWithBiometrics();
      setHasBiometrics(true);
      // If biometric auth succeeded on mount, we're already navigated away
      if (result) return;
    } catch {
      setHasBiometrics(false);
    }
  }

  async function handlePinComplete(enteredPin: string) {
    try {
      await pinLogin(enteredPin);
    } catch {
      setPin('');
    }
  }

  function handleDigitPress(digit: string) {
    clearError();
    if (pin.length < PIN_LENGTH) {
      setPin((prev) => prev + digit);
    }
  }

  function handleDelete() {
    setPin((prev) => prev.slice(0, -1));
  }

  async function handleBiometric() {
    await unlockWithBiometrics();
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <View style={[styles.avatar, { backgroundColor: theme.accent }]}>
          <Text style={[styles.avatarText, { color: theme.text }]}>
            {staffName ? staffName.charAt(0).toUpperCase() : '?'}
          </Text>
        </View>
        <Text style={[styles.welcomeBack, { color: theme.textSecondary }]}>Welcome back</Text>
        <Text style={[styles.staffName, { color: theme.text }]}>{staffName || 'Staff'}</Text>
      </View>

      <View style={styles.pinDisplay}>
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <View
            key={i}
            style={[
              styles.pinDot,
              { borderColor: theme.border },
              i < pin.length && { backgroundColor: theme.accent, borderColor: theme.accent },
            ]}
          />
        ))}
      </View>

      {error && (
        <Text style={[styles.errorText, { color: theme.error }]}>{error}</Text>
      )}

      <PinPad
        onPress={handleDigitPress}
        onDelete={handleDelete}
        onBiometric={handleBiometric}
        showBiometric={hasBiometrics}
      />

      <Pressable style={styles.switchUser}>
        <Text style={[styles.switchUserText, { color: theme.accent }]}>Switch User</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  header: {
    alignItems: 'center',
    marginBottom: 32,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatarText: {
    fontSize: 30,
    fontWeight: 'bold',
  },
  welcomeBack: {
    fontSize: 14,
  },
  staffName: {
    fontSize: 22,
    fontWeight: 'bold',
    marginTop: 4,
  },
  pinDisplay: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 32,
  },
  pinDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    backgroundColor: 'transparent',
  },
  errorText: {
    fontSize: 14,
    marginBottom: 16,
    textAlign: 'center',
  },
  switchUser: {
    marginTop: 32,
  },
  switchUserText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
