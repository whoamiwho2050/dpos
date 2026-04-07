import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { PinPad } from '@/components/common/PinPad';
import * as storage from '@/lib/storage';

const PIN_LENGTH = 4;

export default function PinScreen() {
  const { pinLogin, unlockWithBiometrics, isLoading, error, clearError } = useAuth();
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
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {staffName ? staffName.charAt(0).toUpperCase() : '?'}
          </Text>
        </View>
        <Text style={styles.welcomeBack}>Welcome back</Text>
        <Text style={styles.staffName}>{staffName || 'Staff'}</Text>
      </View>

      <View style={styles.pinDisplay}>
        {Array.from({ length: PIN_LENGTH }).map((_, i) => (
          <View
            key={i}
            style={[styles.pinDot, i < pin.length && styles.pinDotFilled]}
          />
        ))}
      </View>

      {error && (
        <Text style={styles.errorText}>{error}</Text>
      )}

      <PinPad
        onPress={handleDigitPress}
        onDelete={handleDelete}
        onBiometric={handleBiometric}
        showBiometric={hasBiometrics}
      />

      <Pressable style={styles.switchUser}>
        <Text style={styles.switchUserText}>Switch User</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1a1a2e',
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
    backgroundColor: '#6c63ff',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatarText: {
    color: '#fff',
    fontSize: 30,
    fontWeight: 'bold',
  },
  welcomeBack: {
    color: '#8888aa',
    fontSize: 14,
  },
  staffName: {
    color: '#fff',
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
    borderColor: '#2d2d44',
    backgroundColor: 'transparent',
  },
  pinDotFilled: {
    backgroundColor: '#6c63ff',
    borderColor: '#6c63ff',
  },
  errorText: {
    color: '#ef5350',
    fontSize: 14,
    marginBottom: 16,
    textAlign: 'center',
  },
  switchUser: {
    marginTop: 32,
  },
  switchUserText: {
    color: '#6c63ff',
    fontSize: 14,
    fontWeight: '600',
  },
});
