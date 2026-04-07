// ---------------------------------------------------------------------------
// Checklist Models
// Source: schema.js — checklist_templates, checklist_template_items,
//         checklist_instances, checklist_instance_items,
//         checklist_generation_log
// ---------------------------------------------------------------------------

export interface ChecklistTemplate {
  id: number;
  tenant_id: number;
  name: string;
  /** 'opening', 'closing', 'custom', etc. */
  type: string;
  /** JSON-encoded array of role names */
  role_assignments: string | null;
  description: string | null;
  frequency: string;
  /** JSON-encoded recurrence config */
  recurrence_config: string | null;
  /** 'all_staff', 'specific_roles', 'specific_users' */
  assign_mode: string;
  is_active: boolean;
  created_at: string;
}

export interface ChecklistTemplateItem {
  id: number;
  template_id: number;
  label: string;
  description: string | null;
  category: string | null;
  is_critical: boolean;
  sort_order: number;
}

export interface ChecklistInstance {
  id: number;
  tenant_id: number;
  template_id: number;
  instance_date: string;
  type: string;
  assigned_to: number | null;
  status: string;
  completed_at: string | null;
  approved_by: number | null;
  approved_at: string | null;
  critical_acknowledged: boolean;
  notes: string | null;
  auto_generated: boolean;
  source_schedule_id: number | null;
}

export interface ChecklistInstanceItem {
  id: number;
  instance_id: number;
  template_item_id: number | null;
  label: string;
  category: string | null;
  is_critical: boolean;
  completed: boolean;
  completed_by: number | null;
  completed_at: string | null;
  notes: string | null;
  sort_order: number;
}

export interface ChecklistGenerationLog {
  id: number;
  tenant_id: number;
  generated_by: number | null;
  trigger_type: string;
  date_range_start: string;
  date_range_end: string;
  instances_created: number;
  created_at: string;
}
