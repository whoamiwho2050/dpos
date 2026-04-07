// ---------------------------------------------------------------------------
// System & Admin Models
// Source: schema.js — system_health_metrics, system_alerts,
//         super_admin_audit_logs, support_tickets, announcements,
//         announcement_reads, api_keys, webhooks, print_jobs
// ---------------------------------------------------------------------------

export interface SystemHealthMetric {
  id: number;
  tenant_id: number | null;
  metric_type: string;
  metric_value: number;
  threshold_warning: number | null;
  threshold_critical: number | null;
  status: string | null;
  recorded_at: string;
}

export interface SystemAlert {
  id: number;
  tenant_id: number | null;
  alert_type: string;
  severity: string;
  title: string;
  message: string | null;
  resolved: boolean;
  resolved_at: string | null;
  resolved_by: number | null;
  created_at: string;
}

export interface SuperAdminAuditLog {
  id: number;
  admin_user_id: number;
  action: string;
  resource_type: string | null;
  resource_id: number | null;
  /** JSON-encoded audit details */
  details_json: string | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface SupportTicket {
  id: number;
  tenant_id: number;
  user_id: number | null;
  title: string;
  description: string | null;
  category: string | null;
  priority: string;
  status: string;
  assigned_to: number | null;
  resolution_notes: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface Announcement {
  id: number;
  title: string;
  body: string;
  /** 'info', 'warning', 'success', etc. */
  type: string;
  /** 'all', 'basic', 'pro', 'enterprise' */
  target_type: string;
  target_filter: string | null;
  scheduled_at: string | null;
  published_at: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface AnnouncementRead {
  id: number;
  announcement_id: number;
  tenant_id: number;
  read_at: string;
}

export interface Report {
  id: number;
  name: string;
  type: string;
  parameters_json: string | null;
  generated_by: number | null;
  file_path: string | null;
  created_at: string;
}

export interface ApiKey {
  id: number;
  key_hash: string;
  name: string;
  /** JSON-encoded permission list */
  permissions: string | null;
  rate_limit: number;
  created_by: number | null;
  is_active: boolean;
  created_at: string;
}

export interface Webhook {
  id: number;
  url: string;
  /** JSON-encoded event list */
  events: string;
  secret: string | null;
  is_active: boolean;
  created_by: number | null;
  created_at: string;
}

export interface PrintJob {
  id: number;
  order_id: number;
  station_id: number;
  course_id: number | null;
  status: string;
  docket_content: string | null;
  created_at: string;
  printed_at: string | null;
  retry_count: number;
}
