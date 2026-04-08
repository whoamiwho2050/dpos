import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Pressable,
  FlatList,
  TextInput,
  ScrollView,
  StyleSheet,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Modal,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApi } from '@/hooks/useApi';

import { useTheme, typography, spacing, radius, type ThemeColors } from '@/lib/theme';
// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Campaign {
  id: number;
  name: string;
  type: 'email' | 'sms' | 'push';
  status: 'draft' | 'scheduled' | 'sent' | 'active';
  message?: string;
  segment_id?: number;
  segment_name?: string;
  sent_count?: number;
  open_rate?: number;
  click_rate?: number;
  scheduled_at?: string;
  sent_at?: string;
  created_at: string;
}

interface Segment {
  id: number;
  name: string;
  criteria?: Record<string, any>;
  customer_count?: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

function getTypeConfig(theme: ThemeColors): Record<string, { icon: keyof typeof Ionicons.glyphMap; color: string }> {
  return {
    email: { icon: 'mail', color: theme.accent },
    sms: { icon: 'chatbubble', color: theme.success },
    push: { icon: 'notifications', color: theme.warning },
  };
}

function getStatusConfig(theme: ThemeColors): Record<string, { color: string }> {
  return {
    draft: { color: theme.textSecondary },
    scheduled: { color: theme.warning },
    sent: { color: theme.success },
    active: { color: theme.accent },
  };
}

const CAMPAIGN_TYPES = ['email', 'sms', 'push'] as const;

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function CampaignsScreen() {
  const theme = useTheme();
  const styles = createStyles(theme);
  const api = useApi();

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'campaigns' | 'segments'>('campaigns');

  // Create campaign modal
  const [showCampaignModal, setShowCampaignModal] = useState(false);
  const [campaignForm, setCampaignForm] = useState({
    name: '',
    type: 'email' as Campaign['type'],
    segment_id: '',
    message: '',
    scheduled_at: '',
  });
  const [saving, setSaving] = useState(false);

  // Create segment modal
  const [showSegmentModal, setShowSegmentModal] = useState(false);
  const [segmentForm, setSegmentForm] = useState({
    name: '',
    tier: '',
    min_spend: '',
    min_orders: '',
    last_visit_days: '',
  });

  // Campaign detail modal
  const [selectedCampaign, setSelectedCampaign] = useState<Campaign | null>(null);

  // --------------------------------------------------
  // Data fetching
  // --------------------------------------------------
  const fetchData = useCallback(async () => {
    try {
      setError(null);
      const [campaignsRes, segmentsRes] = await Promise.all([
        api.get('/campaigns').catch(() => ({ data: [] })),
        api.get('/campaigns/segments').catch(() => ({ data: [] })),
      ]);
      setCampaigns(Array.isArray(campaignsRes.data) ? campaignsRes.data : []);
      setSegments(Array.isArray(segmentsRes.data) ? segmentsRes.data : []);
    } catch (err: any) {
      setError(err.message || 'Failed to load campaigns');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    fetchData();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  // --------------------------------------------------
  // Create campaign
  // --------------------------------------------------
  const handleCreateCampaign = async () => {
    if (!campaignForm.name.trim()) {
      Alert.alert('Validation', 'Campaign name is required');
      return;
    }
    if (!campaignForm.message.trim()) {
      Alert.alert('Validation', 'Message content is required');
      return;
    }
    setSaving(true);
    try {
      await api.post('/campaigns', {
        name: campaignForm.name,
        type: campaignForm.type,
        segment_id: campaignForm.segment_id ? parseInt(campaignForm.segment_id) : null,
        message: campaignForm.message,
        scheduled_at: campaignForm.scheduled_at || null,
      });
      setShowCampaignModal(false);
      setCampaignForm({ name: '', type: 'email', segment_id: '', message: '', scheduled_at: '' });
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to create campaign');
    } finally {
      setSaving(false);
    }
  };

  // --------------------------------------------------
  // Create segment
  // --------------------------------------------------
  const handleCreateSegment = async () => {
    if (!segmentForm.name.trim()) {
      Alert.alert('Validation', 'Segment name is required');
      return;
    }
    setSaving(true);
    try {
      const criteria: Record<string, any> = {};
      if (segmentForm.tier) criteria.tier = segmentForm.tier;
      if (segmentForm.min_spend) criteria.min_spend = parseFloat(segmentForm.min_spend);
      if (segmentForm.min_orders) criteria.min_orders = parseInt(segmentForm.min_orders);
      if (segmentForm.last_visit_days) criteria.last_visit_days = parseInt(segmentForm.last_visit_days);

      await api.post('/campaigns/segments', {
        name: segmentForm.name,
        criteria,
      });
      setShowSegmentModal(false);
      setSegmentForm({ name: '', tier: '', min_spend: '', min_orders: '', last_visit_days: '' });
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to create segment');
    } finally {
      setSaving(false);
    }
  };

  // --------------------------------------------------
  // Delete
  // --------------------------------------------------
  const handleDeleteCampaign = (campaign: Campaign) => {
    Alert.alert('Delete Campaign', `Delete "${campaign.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/campaigns/${campaign.id}`);
            fetchData();
          } catch (err: any) {
            Alert.alert('Error', err.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  const handleDeleteSegment = (segment: Segment) => {
    Alert.alert('Delete Segment', `Delete "${segment.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/campaigns/segments/${segment.id}`);
            fetchData();
          } catch (err: any) {
            Alert.alert('Error', err.response?.data?.error || 'Failed to delete');
          }
        },
      },
    ]);
  };

  // --------------------------------------------------
  // Render
  // --------------------------------------------------
  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text style={styles.loadingText}>Loading campaigns...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Ionicons name="alert-circle" size={48} color={theme.error} />
        <Text style={styles.errorText}>{error}</Text>
        <Pressable style={styles.retryBtn} onPress={fetchData}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Campaigns</Text>
        <Pressable
          style={styles.addBtn}
          onPress={() => {
            if (activeTab === 'campaigns') setShowCampaignModal(true);
            else setShowSegmentModal(true);
          }}
        >
          <Ionicons name="add" size={20} color={theme.text} />
          <Text style={styles.addBtnText}>
            {activeTab === 'campaigns' ? 'Create' : 'Add Segment'}
          </Text>
        </Pressable>
      </View>

      {/* Tabs */}
      <View style={styles.tabRow}>
        <Pressable
          style={[styles.tab, activeTab === 'campaigns' && styles.tabActive]}
          onPress={() => setActiveTab('campaigns')}
        >
          <Text style={[styles.tabText, activeTab === 'campaigns' && styles.tabTextActive]}>
            Campaigns ({campaigns.length})
          </Text>
        </Pressable>
        <Pressable
          style={[styles.tab, activeTab === 'segments' && styles.tabActive]}
          onPress={() => setActiveTab('segments')}
        >
          <Text style={[styles.tabText, activeTab === 'segments' && styles.tabTextActive]}>
            Segments ({segments.length})
          </Text>
        </Pressable>
      </View>

      <FlatList
        data={activeTab === 'campaigns' ? campaigns : (segments as any[])}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.accent} />
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Ionicons
              name={activeTab === 'campaigns' ? 'megaphone' : 'filter'}
              size={48}
              color={theme.textSecondary}
            />
            <Text style={styles.emptyText}>
              {activeTab === 'campaigns'
                ? 'No campaigns yet. Create your first campaign.'
                : 'No segments yet. Create customer segments to target.'}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          if (activeTab === 'campaigns') {
            const campaign = item as Campaign;
            const typeConf = getTypeConfig(theme)[campaign.type] || getTypeConfig(theme).email;
            const statusConf = getStatusConfig(theme)[campaign.status] || getStatusConfig(theme).draft;
            return (
              <Pressable
                style={styles.campaignCard}
                onPress={() => setSelectedCampaign(campaign)}
              >
                <View style={styles.campaignHeader}>
                  <View style={[styles.typeIcon, { backgroundColor: typeConf.color + '22' }]}>
                    <Ionicons name={typeConf.icon} size={18} color={typeConf.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.campaignName}>{campaign.name}</Text>
                    <Text style={styles.campaignType}>{campaign.type.toUpperCase()}</Text>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: statusConf.color + '22' }]}>
                    <Text style={[styles.statusBadgeText, { color: statusConf.color }]}>
                      {campaign.status}
                    </Text>
                  </View>
                </View>

                {campaign.segment_name && (
                  <Text style={styles.campaignSegment}>
                    Target: {campaign.segment_name}
                  </Text>
                )}

                <View style={styles.campaignStats}>
                  <View style={styles.campaignStatItem}>
                    <Ionicons name="send" size={12} color={theme.textSecondary} />
                    <Text style={styles.campaignStatText}>
                      {campaign.sent_count || 0} sent
                    </Text>
                  </View>
                  {campaign.open_rate != null && (
                    <View style={styles.campaignStatItem}>
                      <Ionicons name="eye" size={12} color={theme.textSecondary} />
                      <Text style={styles.campaignStatText}>
                        {campaign.open_rate.toFixed(1)}% opened
                      </Text>
                    </View>
                  )}
                  {campaign.click_rate != null && (
                    <View style={styles.campaignStatItem}>
                      <Ionicons name="hand-left" size={12} color={theme.textSecondary} />
                      <Text style={styles.campaignStatText}>
                        {campaign.click_rate.toFixed(1)}% clicked
                      </Text>
                    </View>
                  )}
                </View>

                <View style={styles.campaignFooter}>
                  <Text style={styles.campaignDate}>
                    {campaign.sent_at
                      ? `Sent ${new Date(campaign.sent_at).toLocaleDateString()}`
                      : campaign.scheduled_at
                      ? `Scheduled ${new Date(campaign.scheduled_at).toLocaleDateString()}`
                      : `Created ${new Date(campaign.created_at).toLocaleDateString()}`}
                  </Text>
                  <Pressable
                    style={styles.deleteBtn}
                    onPress={() => handleDeleteCampaign(campaign)}
                  >
                    <Ionicons name="trash" size={14} color={theme.error} />
                  </Pressable>
                </View>
              </Pressable>
            );
          }

          // Segment
          const segment = item as Segment;
          return (
            <View style={styles.segmentCard}>
              <View style={styles.segmentHeader}>
                <View style={[styles.typeIcon, { backgroundColor: theme.accent + '22' }]}>
                  <Ionicons name="filter" size={18} color={theme.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.segmentName}>{segment.name}</Text>
                  <Text style={styles.segmentCount}>
                    {segment.customer_count || 0} customers
                  </Text>
                </View>
                <Pressable onPress={() => handleDeleteSegment(segment)}>
                  <Ionicons name="trash" size={16} color={theme.error} />
                </Pressable>
              </View>
              {segment.criteria && Object.keys(segment.criteria).length > 0 && (
                <View style={styles.segmentCriteria}>
                  {Object.entries(segment.criteria).map(([key, value]) => (
                    <View key={key} style={styles.criteriaChip}>
                      <Text style={styles.criteriaText}>
                        {key.replace('_', ' ')}: {String(value)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        }}
      />

      {/* Campaign Detail Modal */}
      {selectedCampaign && (
        <Modal visible={!!selectedCampaign} animationType="slide" transparent>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{selectedCampaign.name}</Text>
                <Pressable onPress={() => setSelectedCampaign(null)}>
                  <Ionicons name="close" size={24} color={theme.text} />
                </Pressable>
              </View>
              <ScrollView style={styles.modalBody}>
                <View style={styles.detailGrid}>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Type</Text>
                    <Text style={styles.detailValue}>{selectedCampaign.type}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Status</Text>
                    <Text style={[styles.detailValue, { color: getStatusConfig(theme)[selectedCampaign.status]?.color }]}>
                      {selectedCampaign.status}
                    </Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Sent</Text>
                    <Text style={styles.detailValue}>{selectedCampaign.sent_count || 0}</Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Open Rate</Text>
                    <Text style={styles.detailValue}>
                      {selectedCampaign.open_rate != null ? `${selectedCampaign.open_rate.toFixed(1)}%` : '-'}
                    </Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Click Rate</Text>
                    <Text style={styles.detailValue}>
                      {selectedCampaign.click_rate != null ? `${selectedCampaign.click_rate.toFixed(1)}%` : '-'}
                    </Text>
                  </View>
                  <View style={styles.detailItem}>
                    <Text style={styles.detailLabel}>Segment</Text>
                    <Text style={styles.detailValue}>{selectedCampaign.segment_name || 'All'}</Text>
                  </View>
                </View>

                {selectedCampaign.message && (
                  <View style={styles.messageBox}>
                    <Text style={styles.messageLabel}>Message</Text>
                    <Text style={styles.messageText}>{selectedCampaign.message}</Text>
                  </View>
                )}
              </ScrollView>
              <View style={styles.modalFooter}>
                <Pressable
                  style={[styles.footerBtn, styles.saveBtn]}
                  onPress={() => setSelectedCampaign(null)}
                >
                  <Text style={styles.saveBtnText}>Close</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Create Campaign Modal */}
      <Modal visible={showCampaignModal} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create Campaign</Text>
              <Pressable onPress={() => setShowCampaignModal(false)}>
                <Ionicons name="close" size={24} color={theme.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Name *</Text>
              <TextInput
                style={styles.input}
                value={campaignForm.name}
                onChangeText={(v) => setCampaignForm({ ...campaignForm, name: v })}
                placeholder="Campaign name"
                placeholderTextColor={theme.textSecondary}
              />

              <Text style={styles.fieldLabel}>Type *</Text>
              <View style={styles.typePickerRow}>
                {CAMPAIGN_TYPES.map((t) => {
                  const conf = getTypeConfig(theme)[t];
                  return (
                    <Pressable
                      key={t}
                      style={[
                        styles.typePicker,
                        campaignForm.type === t && { backgroundColor: conf.color + '33', borderColor: conf.color },
                      ]}
                      onPress={() => setCampaignForm({ ...campaignForm, type: t })}
                    >
                      <Ionicons name={conf.icon} size={18} color={campaignForm.type === t ? conf.color : theme.textSecondary} />
                      <Text
                        style={[
                          styles.typePickerText,
                          campaignForm.type === t && { color: conf.color },
                        ]}
                      >
                        {t.toUpperCase()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.fieldLabel}>Target Segment</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 4 }}>
                <Pressable
                  style={[styles.segChip, !campaignForm.segment_id && styles.segChipActive]}
                  onPress={() => setCampaignForm({ ...campaignForm, segment_id: '' })}
                >
                  <Text style={[styles.segChipText, !campaignForm.segment_id && styles.segChipTextActive]}>
                    All Customers
                  </Text>
                </Pressable>
                {segments.map((seg) => (
                  <Pressable
                    key={seg.id}
                    style={[
                      styles.segChip,
                      campaignForm.segment_id === String(seg.id) && styles.segChipActive,
                    ]}
                    onPress={() => setCampaignForm({ ...campaignForm, segment_id: String(seg.id) })}
                  >
                    <Text
                      style={[
                        styles.segChipText,
                        campaignForm.segment_id === String(seg.id) && styles.segChipTextActive,
                      ]}
                    >
                      {seg.name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>

              <Text style={styles.fieldLabel}>Message *</Text>
              <TextInput
                style={[styles.input, { minHeight: 100 }]}
                value={campaignForm.message}
                onChangeText={(v) => setCampaignForm({ ...campaignForm, message: v })}
                placeholder="Write your campaign message..."
                placeholderTextColor={theme.textSecondary}
                multiline
                textAlignVertical="top"
              />

              <Text style={styles.fieldLabel}>Schedule (optional)</Text>
              <TextInput
                style={styles.input}
                value={campaignForm.scheduled_at}
                onChangeText={(v) => setCampaignForm({ ...campaignForm, scheduled_at: v })}
                placeholder="YYYY-MM-DD HH:MM (leave empty to save as draft)"
                placeholderTextColor={theme.textSecondary}
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowCampaignModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={handleCreateCampaign}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={theme.text} />
                ) : (
                  <Text style={styles.saveBtnText}>Create</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Create Segment Modal */}
      <Modal visible={showSegmentModal} animationType="slide" transparent>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Create Segment</Text>
              <Pressable onPress={() => setShowSegmentModal(false)}>
                <Ionicons name="close" size={24} color={theme.text} />
              </Pressable>
            </View>
            <ScrollView style={styles.modalBody}>
              <Text style={styles.fieldLabel}>Segment Name *</Text>
              <TextInput
                style={styles.input}
                value={segmentForm.name}
                onChangeText={(v) => setSegmentForm({ ...segmentForm, name: v })}
                placeholder="e.g. VIP Customers"
                placeholderTextColor={theme.textSecondary}
              />

              <Text style={[styles.fieldLabel, { marginTop: 16 }]}>Filters</Text>

              <Text style={styles.filterLabel}>Loyalty Tier</Text>
              <View style={styles.typePickerRow}>
                {['', 'Bronze', 'Silver', 'Gold'].map((t) => (
                  <Pressable
                    key={t}
                    style={[
                      styles.typePicker,
                      segmentForm.tier === t && styles.typePickerActive,
                    ]}
                    onPress={() => setSegmentForm({ ...segmentForm, tier: t })}
                  >
                    <Text
                      style={[
                        styles.typePickerText,
                        segmentForm.tier === t && { color: theme.accent },
                      ]}
                    >
                      {t || 'Any'}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.filterLabel}>Min Total Spend ($)</Text>
              <TextInput
                style={styles.input}
                value={segmentForm.min_spend}
                onChangeText={(v) => setSegmentForm({ ...segmentForm, min_spend: v })}
                keyboardType="decimal-pad"
                placeholder="e.g. 100"
                placeholderTextColor={theme.textSecondary}
              />

              <Text style={styles.filterLabel}>Min Orders</Text>
              <TextInput
                style={styles.input}
                value={segmentForm.min_orders}
                onChangeText={(v) => setSegmentForm({ ...segmentForm, min_orders: v })}
                keyboardType="numeric"
                placeholder="e.g. 5"
                placeholderTextColor={theme.textSecondary}
              />

              <Text style={styles.filterLabel}>Last Visit Within (days)</Text>
              <TextInput
                style={styles.input}
                value={segmentForm.last_visit_days}
                onChangeText={(v) => setSegmentForm({ ...segmentForm, last_visit_days: v })}
                keyboardType="numeric"
                placeholder="e.g. 30"
                placeholderTextColor={theme.textSecondary}
              />
            </ScrollView>
            <View style={styles.modalFooter}>
              <Pressable
                style={[styles.footerBtn, styles.cancelBtn]}
                onPress={() => setShowSegmentModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.footerBtn, styles.saveBtn]}
                onPress={handleCreateSegment}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={theme.text} />
                ) : (
                  <Text style={styles.saveBtnText}>Create</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------
const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.background },
  centered: { flex: 1, backgroundColor: theme.background, justifyContent: 'center', alignItems: 'center', padding: 20 },
  loadingText: { color: theme.textSecondary, marginTop: 12, fontSize: 14 },
  errorText: { color: theme.error, marginTop: 12, fontSize: 14, textAlign: 'center' },
  retryBtn: { marginTop: 16, paddingHorizontal: 24, paddingVertical: 10, backgroundColor: theme.accent, borderRadius: 8 },
  retryText: { color: theme.text, fontWeight: '600' },

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  headerTitle: { fontSize: 22, fontWeight: '700', color: theme.text },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: theme.accent, borderRadius: 8 },
  addBtnText: { color: theme.text, fontWeight: '600', fontSize: 14 },

  tabRow: { flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 10, gap: 8 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border, alignItems: 'center' },
  tabActive: { backgroundColor: theme.accent + '33', borderColor: theme.accent },
  tabText: { color: theme.textSecondary, fontSize: 13, fontWeight: '500' },
  tabTextActive: { color: theme.accent },

  listContent: { paddingHorizontal: 16, paddingBottom: 40 },

  // Campaign card
  campaignCard: { backgroundColor: theme.surface, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: theme.border },
  campaignHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  typeIcon: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  campaignName: { color: theme.text, fontSize: 15, fontWeight: '600' },
  campaignType: { color: theme.textSecondary, fontSize: 11, marginTop: 2 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 8 },
  statusBadgeText: { fontSize: 11, fontWeight: '600' },
  campaignSegment: { color: theme.textSecondary, fontSize: 12, marginBottom: 8 },
  campaignStats: { flexDirection: 'row', gap: 16, marginBottom: 8 },
  campaignStatItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  campaignStatText: { color: theme.textSecondary, fontSize: 12 },
  campaignFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 8 },
  campaignDate: { color: theme.textSecondary, fontSize: 11 },
  deleteBtn: { padding: 4 },

  // Segment card
  segmentCard: { backgroundColor: theme.surface, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: theme.border },
  segmentHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  segmentName: { color: theme.text, fontSize: 15, fontWeight: '600' },
  segmentCount: { color: theme.textSecondary, fontSize: 12, marginTop: 2 },
  segmentCriteria: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  criteriaChip: { backgroundColor: theme.background, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: theme.border },
  criteriaText: { color: theme.textSecondary, fontSize: 12 },

  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyText: { color: theme.textSecondary, fontSize: 14, marginTop: 12, textAlign: 'center' },

  // Detail
  detailGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  detailItem: { width: '47%', backgroundColor: theme.background, borderRadius: 10, padding: 12 },
  detailLabel: { color: theme.textSecondary, fontSize: 11 },
  detailValue: { color: theme.text, fontSize: 16, fontWeight: '600', marginTop: 4 },
  messageBox: { backgroundColor: theme.background, borderRadius: 10, padding: 14, marginTop: 14 },
  messageLabel: { color: theme.textSecondary, fontSize: 12, marginBottom: 6 },
  messageText: { color: theme.text, fontSize: 14 },

  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: theme.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '90%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, borderBottomWidth: 1, borderBottomColor: theme.border },
  modalTitle: { fontSize: 18, fontWeight: '700', color: theme.text },
  modalBody: { padding: 16 },
  modalFooter: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: theme.border },
  footerBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  cancelBtn: { backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border },
  cancelBtnText: { color: theme.textSecondary, fontWeight: '600' },
  saveBtn: { backgroundColor: theme.accent },
  saveBtnText: { color: theme.text, fontWeight: '600' },
  fieldLabel: { color: theme.textSecondary, fontSize: 13, fontWeight: '500', marginBottom: 6, marginTop: 12 },
  filterLabel: { color: theme.textSecondary, fontSize: 12, marginBottom: 4, marginTop: 10 },
  input: { backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: theme.text, fontSize: 15 },
  typePickerRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  typePicker: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border },
  typePickerActive: { backgroundColor: theme.accent + '33', borderColor: theme.accent },
  typePickerText: { color: theme.textSecondary, fontSize: 13, fontWeight: '500' },
  segChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border, marginRight: 6 },
  segChipActive: { backgroundColor: theme.accent + '33', borderColor: theme.accent },
  segChipText: { color: theme.textSecondary, fontSize: 13, fontWeight: '500' },
  segChipTextActive: { color: theme.accent },
});
