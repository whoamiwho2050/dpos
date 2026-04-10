import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

interface QRDisplayProps {
  qrToken: string;
  shortCode: string;
  expiresAt: string;
  size?: number;
}

export default function QRDisplay({ qrToken, shortCode, expiresAt, size = 220 }: QRDisplayProps) {
  const [timeLeft, setTimeLeft] = useState('');
  const [isExpired, setIsExpired] = useState(false);

  useEffect(() => {
    function updateCountdown() {
      const now = new Date().getTime();
      const expiry = new Date(expiresAt).getTime();
      const diff = expiry - now;

      if (diff <= 0) {
        setTimeLeft('Expired');
        setIsExpired(true);
        return;
      }

      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      if (hours > 0) {
        setTimeLeft(`${hours}h ${minutes}m ${seconds}s`);
      } else if (minutes > 0) {
        setTimeLeft(`${minutes}m ${seconds}s`);
      } else {
        setTimeLeft(`${seconds}s`);
      }
    }

    updateCountdown();
    const interval = setInterval(updateCountdown, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);

  return (
    <View style={styles.container}>
      <View style={[styles.qrWrapper, isExpired && styles.qrWrapperExpired]}>
        <QRCode
          value={qrToken}
          size={size}
          backgroundColor="#fff"
          color={isExpired ? '#ccc' : '#1a1a2e'}
        />
        {isExpired && (
          <View style={styles.expiredOverlay}>
            <Text style={styles.expiredText}>EXPIRED</Text>
          </View>
        )}
      </View>

      <View style={styles.codeContainer}>
        <Text style={styles.codeLabel}>Short Code</Text>
        <Text style={styles.shortCode}>{shortCode}</Text>
        <Text style={styles.codeHint}>Show this to the staff if QR scan fails</Text>
      </View>

      <View style={[styles.timerContainer, isExpired && styles.timerExpired]}>
        <Text style={styles.timerLabel}>{isExpired ? 'This deal has expired' : 'Expires in'}</Text>
        {!isExpired && <Text style={styles.timerValue}>{timeLeft}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    padding: 20,
  },
  qrWrapper: {
    padding: 20,
    backgroundColor: '#fff',
    borderRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 5,
    position: 'relative',
  },
  qrWrapperExpired: {
    opacity: 0.5,
  },
  expiredOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },
  expiredText: {
    fontSize: 24,
    fontWeight: '800',
    color: '#e74c3c',
    letterSpacing: 2,
  },
  codeContainer: {
    marginTop: 24,
    alignItems: 'center',
  },
  codeLabel: {
    fontSize: 13,
    color: '#888',
    marginBottom: 4,
  },
  shortCode: {
    fontSize: 32,
    fontWeight: '800',
    color: '#1a1a2e',
    letterSpacing: 6,
  },
  codeHint: {
    fontSize: 12,
    color: '#aaa',
    marginTop: 4,
  },
  timerContainer: {
    marginTop: 20,
    backgroundColor: '#FFF0E8',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  timerExpired: {
    backgroundColor: '#fdecea',
  },
  timerLabel: {
    fontSize: 13,
    color: '#888',
  },
  timerValue: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FF6B35',
    marginTop: 2,
  },
});
