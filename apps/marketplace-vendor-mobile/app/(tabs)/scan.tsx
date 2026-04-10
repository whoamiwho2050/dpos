import React, { useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as api from '@/lib/api';

type ScanMode = 'camera' | 'manual';

interface ScannedOffer {
  claimed_offer_id: number;
  consumer_name: string;
  offer_title: string;
  discount_type: string;
  discount_value: number;
  min_spend_cents: number | null;
}

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const [mode, setMode] = useState<ScanMode>('camera');
  const [manualCode, setManualCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scannedData, setScannedData] = useState<ScannedOffer | null>(null);
  const [billAmount, setBillAmount] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [scanActive, setScanActive] = useState(true);

  const lastScan = useRef<string>('');

  const handleScan = useCallback(
    async (token: string) => {
      if (!token || token === lastScan.current) return;
      lastScan.current = token;
      setScanActive(false);
      setScanning(true);

      try {
        const data = await api.scanRedemption(token);
        setScannedData(data);
        setBillAmount('');
      } catch (err: any) {
        const msg = err.response?.data?.error || 'Invalid or expired code. Please try again.';
        Alert.alert('Scan Failed', msg, [
          {
            text: 'Try Again',
            onPress: () => {
              lastScan.current = '';
              setScanActive(true);
            },
          },
        ]);
      } finally {
        setScanning(false);
      }
    },
    []
  );

  const handleCameraBarcode = useCallback(
    ({ data }: { data: string }) => {
      if (!scanActive || scanning) return;
      handleScan(data);
    },
    [scanActive, scanning, handleScan]
  );

  const handleManualSubmit = useCallback(() => {
    if (!manualCode.trim()) {
      Alert.alert('Enter Code', 'Please enter the 6-character short code.');
      return;
    }
    handleScan(manualCode.trim().toUpperCase());
  }, [manualCode, handleScan]);

  const handleConfirm = useCallback(async () => {
    if (!scannedData) return;

    const billCents = Math.round(parseFloat(billAmount) * 100);
    if (!billAmount || isNaN(billCents) || billCents <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid bill amount.');
      return;
    }

    if (scannedData.min_spend_cents && billCents < scannedData.min_spend_cents) {
      const minFormatted = (scannedData.min_spend_cents / 100).toFixed(2);
      Alert.alert(
        'Minimum Spend',
        `This offer requires a minimum spend of $${minFormatted}. The entered amount is too low.`
      );
      return;
    }

    setConfirming(true);
    try {
      await api.confirmRedemption(scannedData.claimed_offer_id, billCents);
      Alert.alert('Redemption Complete', `Successfully redeemed "${scannedData.offer_title}" for ${scannedData.consumer_name}.`, [
        { text: 'Done', onPress: resetScan },
      ]);
    } catch (err: any) {
      const msg = err.response?.data?.error || 'Failed to confirm redemption.';
      Alert.alert('Error', msg);
    } finally {
      setConfirming(false);
    }
  }, [scannedData, billAmount]);

  function resetScan() {
    setScannedData(null);
    setBillAmount('');
    setManualCode('');
    lastScan.current = '';
    setScanActive(true);
  }

  function formatDiscount(type: string, value: number): string {
    if (type === 'percent') return `${value}% off`;
    if (type === 'fixed') return `$${(value / 100).toFixed(2)} off`;
    return `${value}% off (time-based)`;
  }

  // --- Confirmed offer detail panel ---
  if (scannedData) {
    return (
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.confirmContent}>
          <View style={styles.successBadge}>
            <Ionicons name="checkmark-circle" size={48} color="#22c55e" />
            <Text style={styles.successTitle}>Valid QR Code</Text>
          </View>

          <View style={styles.offerCard}>
            <Text style={styles.offerLabel}>Customer</Text>
            <Text style={styles.offerValue}>{scannedData.consumer_name}</Text>

            <View style={styles.divider} />

            <Text style={styles.offerLabel}>Offer</Text>
            <Text style={styles.offerValue}>{scannedData.offer_title}</Text>

            <View style={styles.divider} />

            <Text style={styles.offerLabel}>Discount</Text>
            <Text style={[styles.offerValue, styles.discountValue]}>
              {formatDiscount(scannedData.discount_type, scannedData.discount_value)}
            </Text>

            {scannedData.min_spend_cents ? (
              <>
                <View style={styles.divider} />
                <Text style={styles.offerLabel}>Min Spend</Text>
                <Text style={styles.offerValue}>
                  ${(scannedData.min_spend_cents / 100).toFixed(2)}
                </Text>
              </>
            ) : null}
          </View>

          <View style={styles.billSection}>
            <Text style={styles.billLabel}>Enter Bill Amount ($)</Text>
            <TextInput
              style={styles.billInput}
              value={billAmount}
              onChangeText={setBillAmount}
              placeholder="0.00"
              placeholderTextColor="#bbb"
              keyboardType="decimal-pad"
              returnKeyType="done"
            />
          </View>

          <TouchableOpacity
            style={[styles.confirmBtn, confirming && styles.btnDisabled]}
            onPress={handleConfirm}
            disabled={confirming}
            activeOpacity={0.8}
          >
            {confirming ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.confirmBtnText}>Confirm Redemption</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.cancelBtn}
            onPress={resetScan}
            disabled={confirming}
          >
            <Text style={styles.cancelBtnText}>Cancel</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  // --- Scan mode ---
  return (
    <View style={styles.container}>
      {/* Mode toggle */}
      <View style={styles.modeToggle}>
        <TouchableOpacity
          style={[styles.modeBtn, mode === 'camera' && styles.modeBtnActive]}
          onPress={() => setMode('camera')}
        >
          <Ionicons
            name="camera"
            size={16}
            color={mode === 'camera' ? '#fff' : '#555'}
            style={{ marginRight: 6 }}
          />
          <Text style={[styles.modeBtnText, mode === 'camera' && styles.modeBtnTextActive]}>
            Camera
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, mode === 'manual' && styles.modeBtnActive]}
          onPress={() => setMode('manual')}
        >
          <Ionicons
            name="keypad"
            size={16}
            color={mode === 'manual' ? '#fff' : '#555'}
            style={{ marginRight: 6 }}
          />
          <Text style={[styles.modeBtnText, mode === 'manual' && styles.modeBtnTextActive]}>
            Enter Code
          </Text>
        </TouchableOpacity>
      </View>

      {mode === 'camera' ? (
        <CameraView
          style={styles.camera}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={scanActive ? handleCameraBarcode : undefined}
        >
          {!permission?.granted ? (
            <View style={styles.permissionOverlay}>
              <Ionicons name="camera-outline" size={52} color="#fff" />
              <Text style={styles.permissionText}>Camera permission required</Text>
              <TouchableOpacity style={styles.permissionBtn} onPress={requestPermission}>
                <Text style={styles.permissionBtnText}>Grant Access</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.scanOverlay}>
              <View style={styles.scanFrame}>
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
              </View>
              {scanning ? (
                <View style={styles.scanningIndicator}>
                  <ActivityIndicator color="#FF6B35" size="large" />
                  <Text style={styles.scanningText}>Looking up code...</Text>
                </View>
              ) : (
                <Text style={styles.scanHint}>Point camera at customer's QR code</Text>
              )}
            </View>
          )}
        </CameraView>
      ) : (
        <KeyboardAvoidingView
          style={styles.manualContainer}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.manualInner}>
            <Ionicons name="qr-code-outline" size={64} color="#ddd" />
            <Text style={styles.manualTitle}>Enter Short Code</Text>
            <Text style={styles.manualSubtitle}>
              Ask the customer for their 6-character code
            </Text>
            <TextInput
              style={styles.codeInput}
              value={manualCode}
              onChangeText={text => setManualCode(text.toUpperCase())}
              placeholder="ABC123"
              placeholderTextColor="#ccc"
              autoCapitalize="characters"
              maxLength={6}
              returnKeyType="go"
              onSubmitEditing={handleManualSubmit}
            />
            <TouchableOpacity
              style={[styles.lookupBtn, scanning && styles.btnDisabled]}
              onPress={handleManualSubmit}
              disabled={scanning}
              activeOpacity={0.8}
            >
              {scanning ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.lookupBtnText}>Look Up Code</Text>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const CORNER_SIZE = 24;
const CORNER_THICKNESS = 4;
const CORNER_COLOR = '#FF6B35';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  modeToggle: {
    flexDirection: 'row',
    backgroundColor: '#1a1a1a',
    margin: 12,
    borderRadius: 10,
    padding: 4,
  },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 8,
  },
  modeBtnActive: {
    backgroundColor: '#FF6B35',
  },
  modeBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#555',
  },
  modeBtnTextActive: {
    color: '#fff',
  },
  camera: {
    flex: 1,
  },
  permissionOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  permissionText: {
    color: '#fff',
    fontSize: 16,
    marginTop: 12,
    marginBottom: 20,
  },
  permissionBtn: {
    backgroundColor: '#FF6B35',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 10,
  },
  permissionBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 15,
  },
  scanOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanFrame: {
    width: 240,
    height: 240,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: CORNER_COLOR,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderTopLeftRadius: 4,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderTopRightRadius: 4,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderBottomLeftRadius: 4,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderBottomRightRadius: 4,
  },
  scanHint: {
    color: 'rgba(255,255,255,0.8)',
    fontSize: 14,
    marginTop: 24,
    textAlign: 'center',
  },
  scanningIndicator: {
    alignItems: 'center',
    marginTop: 24,
  },
  scanningText: {
    color: '#FF6B35',
    fontSize: 14,
    marginTop: 10,
    fontWeight: '600',
  },
  manualContainer: {
    flex: 1,
    backgroundColor: '#f5f5f7',
  },
  manualInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
  },
  manualTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#1a1a2e',
    marginTop: 20,
    marginBottom: 8,
  },
  manualSubtitle: {
    fontSize: 14,
    color: '#888',
    textAlign: 'center',
    marginBottom: 28,
  },
  codeInput: {
    borderWidth: 2,
    borderColor: '#FF6B35',
    borderRadius: 14,
    paddingHorizontal: 20,
    paddingVertical: 16,
    fontSize: 28,
    fontWeight: '700',
    color: '#1a1a2e',
    letterSpacing: 6,
    textAlign: 'center',
    width: '100%',
    backgroundColor: '#fff',
    marginBottom: 20,
  },
  lookupBtn: {
    backgroundColor: '#FF6B35',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    width: '100%',
  },
  lookupBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  // Confirm panel
  confirmContent: {
    flexGrow: 1,
    backgroundColor: '#f5f5f7',
    padding: 20,
    paddingBottom: 40,
  },
  successBadge: {
    alignItems: 'center',
    marginBottom: 20,
    paddingTop: 8,
  },
  successTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#22c55e',
    marginTop: 8,
  },
  offerCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 6,
    elevation: 3,
  },
  offerLabel: {
    fontSize: 12,
    color: '#999',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  offerValue: {
    fontSize: 16,
    color: '#1a1a2e',
    fontWeight: '600',
  },
  discountValue: {
    color: '#FF6B35',
    fontSize: 18,
    fontWeight: '800',
  },
  divider: {
    height: 1,
    backgroundColor: '#f0f0f0',
    marginVertical: 12,
  },
  billSection: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 6,
    elevation: 3,
  },
  billLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#555',
    marginBottom: 10,
  },
  billInput: {
    borderWidth: 2,
    borderColor: '#FF6B35',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 22,
    fontWeight: '700',
    color: '#1a1a2e',
    textAlign: 'center',
  },
  confirmBtn: {
    backgroundColor: '#22c55e',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 12,
  },
  confirmBtnText: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 16,
  },
  cancelBtn: {
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#ddd',
    backgroundColor: '#fff',
  },
  cancelBtnText: {
    color: '#888',
    fontWeight: '600',
    fontSize: 15,
  },
});
