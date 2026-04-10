import { View, Text, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { useState } from 'react';
import { useTheme, spacing } from '@/lib/theme';
import marketplaceApi from '@/lib/marketplaceApi';

export default function MarketplaceRedemption() {
  const theme = useTheme();
  const [code, setCode] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [lookupResult, setLookupResult] = useState<any>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);

  const inputStyle = {
    backgroundColor: theme.surface,
    borderWidth: 1,
    borderColor: theme.border,
    borderRadius: 10,
    padding: spacing.md,
    color: theme.text,
    fontSize: 16,
    marginBottom: spacing.md,
  };

  const buttonStyle = (disabled?: boolean) => ({
    backgroundColor: disabled ? theme.border : theme.accent,
    padding: spacing.md,
    borderRadius: 10,
    alignItems: 'center' as const,
    marginBottom: spacing.md,
    opacity: disabled ? 0.6 : 1,
  });

  async function handleLookup() {
    if (!code.trim()) return;
    setLookupLoading(true);
    setLookupResult(null);
    try {
      const res = await marketplaceApi.post('/api/vendor/redemptions/scan', { code: code.trim() });
      setLookupResult(res.data);
    } catch (err: any) {
      Alert.alert('Lookup Failed', err?.response?.data?.error ?? 'Could not find redemption code.');
    }
    setLookupLoading(false);
  }

  async function handleConfirm() {
    if (!lookupResult?.id) return;
    const amount = parseFloat(billAmount);
    if (isNaN(amount) || amount <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid bill amount.');
      return;
    }
    setConfirmLoading(true);
    try {
      await marketplaceApi.post('/api/vendor/redemptions/confirm', {
        redemption_id: lookupResult.id,
        bill_amount: amount,
      });
      Alert.alert('Success', 'Redemption confirmed!', [
        {
          text: 'OK',
          onPress: () => {
            setCode('');
            setBillAmount('');
            setLookupResult(null);
          },
        },
      ]);
    } catch (err: any) {
      Alert.alert('Confirm Failed', err?.response?.data?.error ?? 'Could not confirm redemption.');
    }
    setConfirmLoading(false);
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ padding: spacing.lg }}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={{ fontSize: 22, fontWeight: 'bold', color: theme.text, marginBottom: spacing.lg }}>
        Scan Redemption
      </Text>

      <Text style={{ fontSize: 14, fontWeight: '600', color: theme.textSecondary, marginBottom: spacing.sm }}>
        REDEMPTION CODE
      </Text>
      <TextInput
        style={inputStyle}
        placeholder="Enter code..."
        placeholderTextColor={theme.textSecondary}
        value={code}
        onChangeText={setCode}
        autoCapitalize="characters"
        returnKeyType="done"
        onSubmitEditing={handleLookup}
      />

      <TouchableOpacity
        style={buttonStyle(!code.trim() || lookupLoading)}
        onPress={handleLookup}
        disabled={!code.trim() || lookupLoading}
      >
        {lookupLoading
          ? <ActivityIndicator color="#fff" />
          : <Text style={{ color: '#fff', fontWeight: '600', fontSize: 16 }}>Look Up Code</Text>
        }
      </TouchableOpacity>

      {lookupResult && (
        <View
          style={{
            backgroundColor: theme.surface,
            borderRadius: 12,
            padding: spacing.lg,
            borderWidth: 1,
            borderColor: theme.border,
            marginBottom: spacing.lg,
          }}
        >
          <Text style={{ fontSize: 16, fontWeight: '700', color: theme.text, marginBottom: spacing.sm }}>
            Redemption Found
          </Text>
          {lookupResult.customer_name && (
            <Text style={{ fontSize: 14, color: theme.textSecondary }}>
              Customer: {lookupResult.customer_name}
            </Text>
          )}
          {lookupResult.offer_title && (
            <Text style={{ fontSize: 14, color: theme.textSecondary }}>
              Offer: {lookupResult.offer_title}
            </Text>
          )}
          {lookupResult.discount_value && (
            <Text style={{ fontSize: 14, color: theme.textSecondary }}>
              Discount: {lookupResult.discount_value}
            </Text>
          )}

          <Text style={{ fontSize: 14, fontWeight: '600', color: theme.textSecondary, marginTop: spacing.lg, marginBottom: spacing.sm }}>
            BILL AMOUNT ($)
          </Text>
          <TextInput
            style={inputStyle}
            placeholder="0.00"
            placeholderTextColor={theme.textSecondary}
            value={billAmount}
            onChangeText={setBillAmount}
            keyboardType="decimal-pad"
            returnKeyType="done"
          />

          <TouchableOpacity
            style={buttonStyle(!billAmount || confirmLoading)}
            onPress={handleConfirm}
            disabled={!billAmount || confirmLoading}
          >
            {confirmLoading
              ? <ActivityIndicator color="#fff" />
              : <Text style={{ color: '#fff', fontWeight: '600', fontSize: 16 }}>Confirm Redemption</Text>
            }
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
}
