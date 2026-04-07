import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, Pressable, ScrollView, TextInput, Switch, StyleSheet,
  SafeAreaView, RefreshControl, ActivityIndicator, Alert, Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useApi } from '@/hooks/useApi';
import { useAuth } from '@/contexts/AuthContext';
import { config, APP_VERSION } from '@/lib/config';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Settings {
  [key: string]: string | undefined;
  restaurant_name?: string;
  restaurant_address?: string;
  restaurant_phone?: string;
  restaurant_email?: string;
  timezone?: string;
  tax_rate?: string;
  currency?: string;
  currency_symbol?: string;
  default_order_type?: string;
  auto_print_receipts?: string;
  order_number_format?: string;
  receipt_header?: string;
  receipt_footer?: string;
  payment_method_cash_enabled?: string;
  payment_method_card_enabled?: string;
  payment_method_online_enabled?: string;
  tipping_enabled?: string;
  tip_preset_1?: string;
  tip_preset_2?: string;
  tip_preset_3?: string;
  order_alerts_enabled?: string;
  low_stock_alerts_enabled?: string;
  reservation_alerts_enabled?: string;
  auto_lock_timeout?: string;
  require_pin_for_voids?: string;
  force_password_change?: string;
  min_password_length?: string;
  session_timeout_minutes?: string;
  branding_primary_color?: string;
  branding_secondary_color?: string;
  stripe_connected?: string;
  api_base_url?: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const COLORS = {
  background: '#1a1a2e', card: '#16213e', accent: '#6c63ff', text: '#ffffff',
  textSecondary: '#8888aa', success: '#00c853', warning: '#ffa726',
  error: '#ef5350', border: '#2d2d44',
};

const TIMEZONES = [
  'Pacific/Auckland', 'Australia/Sydney', 'Australia/Melbourne',
  'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Asia/Kolkata',
];

const CURRENCIES = [
  { code: 'NZD', label: 'NZD - New Zealand Dollar' },
  { code: 'AUD', label: 'AUD - Australian Dollar' },
  { code: 'USD', label: 'USD - US Dollar' },
  { code: 'GBP', label: 'GBP - British Pound' },
  { code: 'EUR', label: 'EUR - Euro' },
  { code: 'INR', label: 'INR - Indian Rupee' },
];

const ORDER_TYPES = ['dine_in', 'takeaway', 'delivery'];

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------
function SectionHeader({ title }: { title: string }) {
  return <Text style={styles.sectionHeader}>{title}</Text>;
}

function SettingRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.settingRow}>
      <Text style={styles.settingLabel}>{label}</Text>
      {children}
    </View>
  );
}

function ToggleRow({ label, desc, value, onToggle }: {
  label: string; desc?: string; value: boolean; onToggle: (v: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.settingLabel}>{label}</Text>
        {desc ? <Text style={styles.settingDesc}>{desc}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onToggle}
        trackColor={{ false: COLORS.border, true: COLORS.accent + '88' }}
        thumbColor={value ? COLORS.accent : '#666'}
      />
    </View>
  );
}

function NavRow({ label, desc, onPress }: { label: string; desc?: string; onPress: () => void }) {
  return (
    <Pressable style={styles.navRow} onPress={onPress}>
      <View style={{ flex: 1 }}>
        <Text style={styles.settingLabel}>{label}</Text>
        {desc ? <Text style={styles.settingDesc}>{desc}</Text> : null}
      </View>
      <Text style={styles.navArrow}>{'>'}</Text>
    </Pressable>
  );
}

function PickerRow({ label, value, options, onChange }: {
  label: string; value: string; options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <View style={styles.settingRow}>
      <Text style={styles.settingLabel}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
        {options.map((opt) => (
          <Pressable
            key={opt.value}
            style={[styles.optionChip, value === opt.value && styles.optionChipActive]}
            onPress={() => onChange(opt.value)}
          >
            <Text style={[styles.optionChipText, value === opt.value && styles.optionChipTextActive]}>
              {opt.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
export default function SettingsScreen() {
  const api = useApi();
  const router = useRouter();
  const { user } = useAuth();
  const [settings, setSettings] = useState<Settings>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverVersion, setServerVersion] = useState<string>('');

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchSettings = useCallback(async () => {
    try {
      setError(null);
      const [settingsRes, healthRes] = await Promise.all([
        api.get('/settings'),
        api.get('/health').catch(() => ({ data: { version: 'unknown' } })),
      ]);
      setSettings(settingsRes.data || {});
      setServerVersion(healthRes.data?.version || 'unknown');
    } catch (err: any) {
      setError(err.message || 'Failed to load settings');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { fetchSettings(); }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchSettings();
    setRefreshing(false);
  }, [fetchSettings]);

  // --------------------------------------------------
  // Handlers
  // --------------------------------------------------
  const updateSetting = (key: string, value: string) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const toggleSetting = (key: string) => {
    const current = settings[key];
    updateSetting(key, current === 'true' ? 'false' : 'true');
  };

  const saveSettings = async () => {
    setSaving(true);
    try {
      await api.put('/settings', settings);
      setDirty(false);
      Alert.alert('Success', 'Settings saved successfully');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={COLORS.accent} />
          <Text style={styles.loadingText}>Loading settings...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={fetchSettings}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.accent} />}
      >
        {/* ============ RESTAURANT INFO ============ */}
        <SectionHeader title="Restaurant Info" />
        <View style={styles.card}>
          <SettingRow label="Restaurant Name">
            <TextInput
              style={styles.input}
              value={settings.restaurant_name || ''}
              onChangeText={(v) => updateSetting('restaurant_name', v)}
              placeholder="Enter name"
              placeholderTextColor={COLORS.textSecondary}
            />
          </SettingRow>
          <SettingRow label="Address">
            <TextInput
              style={[styles.input, { height: 60 }]}
              value={settings.restaurant_address || ''}
              onChangeText={(v) => updateSetting('restaurant_address', v)}
              placeholder="Enter address"
              placeholderTextColor={COLORS.textSecondary}
              multiline
            />
          </SettingRow>
          <SettingRow label="Phone">
            <TextInput
              style={styles.input}
              value={settings.restaurant_phone || ''}
              onChangeText={(v) => updateSetting('restaurant_phone', v)}
              placeholder="Enter phone"
              placeholderTextColor={COLORS.textSecondary}
              keyboardType="phone-pad"
            />
          </SettingRow>
          <SettingRow label="Email">
            <TextInput
              style={styles.input}
              value={settings.restaurant_email || ''}
              onChangeText={(v) => updateSetting('restaurant_email', v)}
              placeholder="Enter email"
              placeholderTextColor={COLORS.textSecondary}
              keyboardType="email-address"
              autoCapitalize="none"
            />
          </SettingRow>
          <PickerRow
            label="Timezone"
            value={settings.timezone || 'Pacific/Auckland'}
            options={TIMEZONES.map((tz) => ({ value: tz, label: tz.split('/')[1] }))}
            onChange={(v) => updateSetting('timezone', v)}
          />
        </View>

        {/* ============ ORDER SETTINGS ============ */}
        <SectionHeader title="Order Settings" />
        <View style={styles.card}>
          <SettingRow label="Tax Rate (%)">
            <TextInput
              style={styles.input}
              value={settings.tax_rate || '15'}
              onChangeText={(v) => updateSetting('tax_rate', v)}
              keyboardType="decimal-pad"
            />
          </SettingRow>
          <PickerRow
            label="Currency"
            value={settings.currency || 'NZD'}
            options={CURRENCIES.map((c) => ({ value: c.code, label: c.code }))}
            onChange={(v) => updateSetting('currency', v)}
          />
          <PickerRow
            label="Default Order Type"
            value={settings.default_order_type || 'dine_in'}
            options={ORDER_TYPES.map((t) => ({ value: t, label: t.replace('_', ' ').toUpperCase() }))}
            onChange={(v) => updateSetting('default_order_type', v)}
          />
          <ToggleRow
            label="Auto-Print Receipts"
            desc="Print receipt when order is completed"
            value={settings.auto_print_receipts === 'true'}
            onToggle={() => toggleSetting('auto_print_receipts')}
          />
          <SettingRow label="Order Number Format">
            <TextInput
              style={styles.input}
              value={settings.order_number_format || 'ORD-{num}'}
              onChangeText={(v) => updateSetting('order_number_format', v)}
              placeholder="ORD-{num}"
              placeholderTextColor={COLORS.textSecondary}
            />
          </SettingRow>
        </View>

        {/* ============ PAYMENT SETTINGS ============ */}
        <SectionHeader title="Payment Settings" />
        <View style={styles.card}>
          <ToggleRow
            label="Cash Payments"
            value={settings.payment_method_cash_enabled !== 'false'}
            onToggle={() => toggleSetting('payment_method_cash_enabled')}
          />
          <ToggleRow
            label="Card Payments"
            value={settings.payment_method_card_enabled !== 'false'}
            onToggle={() => toggleSetting('payment_method_card_enabled')}
          />
          <ToggleRow
            label="Online Payments (Stripe)"
            value={settings.payment_method_online_enabled !== 'false'}
            onToggle={() => toggleSetting('payment_method_online_enabled')}
          />
          <ToggleRow
            label="Enable Tipping"
            desc="Allow customers to add tips"
            value={settings.tipping_enabled === 'true'}
            onToggle={() => toggleSetting('tipping_enabled')}
          />
          {settings.tipping_enabled === 'true' && (
            <View style={styles.tipPresets}>
              <Text style={styles.settingDesc}>Tip Presets (%)</Text>
              <View style={styles.tipRow}>
                {['tip_preset_1', 'tip_preset_2', 'tip_preset_3'].map((key, i) => (
                  <TextInput
                    key={key}
                    style={styles.tipInput}
                    value={settings[key] || ['10', '15', '20'][i]}
                    onChangeText={(v) => updateSetting(key, v)}
                    keyboardType="number-pad"
                    placeholder={['10', '15', '20'][i]}
                    placeholderTextColor={COLORS.textSecondary}
                  />
                ))}
              </View>
            </View>
          )}
        </View>

        {/* ============ NOTIFICATION SETTINGS ============ */}
        <SectionHeader title="Notifications" />
        <View style={styles.card}>
          <ToggleRow
            label="Order Alerts"
            desc="Notify on new orders"
            value={settings.order_alerts_enabled !== 'false'}
            onToggle={() => toggleSetting('order_alerts_enabled')}
          />
          <ToggleRow
            label="Low Stock Alerts"
            desc="Notify when items fall below threshold"
            value={settings.low_stock_alerts_enabled !== 'false'}
            onToggle={() => toggleSetting('low_stock_alerts_enabled')}
          />
          <ToggleRow
            label="Reservation Alerts"
            desc="Notify on new reservations"
            value={settings.reservation_alerts_enabled !== 'false'}
            onToggle={() => toggleSetting('reservation_alerts_enabled')}
          />
        </View>

        {/* ============ PRINTER & TERMINAL ============ */}
        <SectionHeader title="Hardware" />
        <View style={styles.card}>
          <NavRow
            label="Printer Setup"
            desc="Configure receipt and kitchen printers"
            onPress={() => router.push('/(staff)/printers' as any)}
          />
          <NavRow
            label="Terminal Management"
            desc="Register and manage POS terminals"
            onPress={() => router.push('/(staff)/terminals' as any)}
          />
        </View>

        {/* ============ TERMINAL SETTINGS ============ */}
        <SectionHeader title="Terminal Settings" />
        <View style={styles.card}>
          <SettingRow label="Auto-Lock Timeout (min)">
            <TextInput
              style={styles.input}
              value={settings.auto_lock_timeout || '15'}
              onChangeText={(v) => updateSetting('auto_lock_timeout', v)}
              keyboardType="number-pad"
            />
          </SettingRow>
          <ToggleRow
            label="Require PIN for Voids"
            desc="Staff must enter PIN to void items"
            value={settings.require_pin_for_voids === 'true'}
            onToggle={() => toggleSetting('require_pin_for_voids')}
          />
        </View>

        {/* ============ APPEARANCE ============ */}
        <SectionHeader title="Appearance" />
        <View style={styles.card}>
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>Primary Color</Text>
            <View style={styles.colorPreview}>
              <View style={[styles.colorSwatch, { backgroundColor: settings.branding_primary_color || COLORS.accent }]} />
              <Text style={styles.colorText}>{settings.branding_primary_color || COLORS.accent}</Text>
            </View>
          </View>
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>Secondary Color</Text>
            <View style={styles.colorPreview}>
              <View style={[styles.colorSwatch, { backgroundColor: settings.branding_secondary_color || '#16213e' }]} />
              <Text style={styles.colorText}>{settings.branding_secondary_color || '#16213e'}</Text>
            </View>
          </View>
          <Text style={[styles.settingDesc, { marginTop: 8, fontStyle: 'italic' }]}>
            Edit branding colors from the web dashboard
          </Text>
        </View>

        {/* ============ INTEGRATIONS ============ */}
        <SectionHeader title="Integrations" />
        <View style={styles.card}>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingLabel}>Stripe</Text>
              <Text style={styles.settingDesc}>Payment processing</Text>
            </View>
            <View style={[styles.statusBadge, {
              backgroundColor: settings.stripe_connected === 'true' ? COLORS.success + '22' : COLORS.error + '22',
            }]}>
              <Text style={[styles.statusBadgeText, {
                color: settings.stripe_connected === 'true' ? COLORS.success : COLORS.error,
              }]}>
                {settings.stripe_connected === 'true' ? 'Connected' : 'Not Connected'}
              </Text>
            </View>
          </View>
          <View style={styles.settingRow}>
            <Text style={styles.settingLabel}>API Base URL</Text>
            <Text style={[styles.settingDesc, { fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }]}>
              {config.apiUrl}
            </Text>
          </View>
        </View>

        {/* ============ RECEIPT ============ */}
        <SectionHeader title="Receipt Settings" />
        <View style={styles.card}>
          <SettingRow label="Receipt Header">
            <TextInput
              style={[styles.input, { height: 60 }]}
              value={settings.receipt_header || ''}
              onChangeText={(v) => updateSetting('receipt_header', v)}
              placeholder="Thank you for visiting!"
              placeholderTextColor={COLORS.textSecondary}
              multiline
            />
          </SettingRow>
          <SettingRow label="Receipt Footer">
            <TextInput
              style={[styles.input, { height: 60 }]}
              value={settings.receipt_footer || ''}
              onChangeText={(v) => updateSetting('receipt_footer', v)}
              placeholder="See you again soon!"
              placeholderTextColor={COLORS.textSecondary}
              multiline
            />
          </SettingRow>
        </View>

        {/* ============ ABOUT ============ */}
        <SectionHeader title="About" />
        <View style={styles.card}>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>App Version</Text>
            <Text style={styles.aboutValue}>{APP_VERSION}</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>Server Version</Text>
            <Text style={styles.aboutValue}>{serverVersion}</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>Tenant</Text>
            <Text style={styles.aboutValue}>#{user?.tenant_id}</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>User</Text>
            <Text style={styles.aboutValue}>{user?.full_name || user?.username} ({user?.role})</Text>
          </View>
        </View>

        {/* Save Button */}
        {dirty && (
          <Pressable
            style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
            onPress={saveSettings}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.saveBtnText}>Save Settings</Text>
            )}
          </Pressable>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { padding: 16 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 60 },
  loadingText: { color: COLORS.textSecondary, marginTop: 12 },
  errorContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 60 },
  errorText: { color: COLORS.error, fontSize: 14, marginBottom: 12 },
  retryBtn: { backgroundColor: COLORS.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8 },
  retryBtnText: { color: '#fff', fontWeight: '600' },
  sectionHeader: {
    color: COLORS.textSecondary, fontSize: 12, fontWeight: '700',
    textTransform: 'uppercase', letterSpacing: 1, marginTop: 20, marginBottom: 8,
  },
  card: {
    backgroundColor: COLORS.card, borderRadius: 12, padding: 4,
    borderWidth: 1, borderColor: COLORS.border,
  },
  settingRow: { padding: 14, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  settingLabel: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  settingDesc: { color: COLORS.textSecondary, fontSize: 12, marginTop: 2 },
  input: {
    backgroundColor: COLORS.background, color: COLORS.text, borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 10, marginTop: 8, fontSize: 14,
    borderWidth: 1, borderColor: COLORS.border,
  },
  toggleRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 14, borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  navRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 14, borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  navArrow: { color: COLORS.textSecondary, fontSize: 18, fontWeight: '600' },
  optionChip: {
    paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16,
    backgroundColor: COLORS.background, marginRight: 8,
    borderWidth: 1, borderColor: COLORS.border,
  },
  optionChipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  optionChipText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  optionChipTextActive: { color: '#fff' },
  tipPresets: { padding: 14 },
  tipRow: { flexDirection: 'row', gap: 10, marginTop: 8 },
  tipInput: {
    flex: 1, backgroundColor: COLORS.background, color: COLORS.text,
    borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8,
    textAlign: 'center', borderWidth: 1, borderColor: COLORS.border,
  },
  colorPreview: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  colorSwatch: { width: 24, height: 24, borderRadius: 6, marginRight: 10 },
  colorText: { color: COLORS.textSecondary, fontSize: 13, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  statusBadgeText: { fontSize: 12, fontWeight: '700' },
  aboutRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: 14, borderBottomWidth: 1, borderBottomColor: COLORS.border,
  },
  aboutLabel: { color: COLORS.textSecondary, fontSize: 14 },
  aboutValue: { color: COLORS.text, fontSize: 14, fontWeight: '600' },
  saveBtn: {
    backgroundColor: COLORS.accent, paddingVertical: 14, borderRadius: 12,
    alignItems: 'center', marginTop: 20,
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
