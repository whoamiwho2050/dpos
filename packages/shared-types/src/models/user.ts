// ---------------------------------------------------------------------------
// User, Role, Permission & Super Admin Models
// Source: schema.js — users, roles, permissions, role_permissions,
//         user_permissions, super_admins
// ---------------------------------------------------------------------------

export interface User {
  id: number;
  username: string;
  email: string | null;
  password_hash: string;
  role: string;
  role_id: number | null;
  is_active: boolean;
  employee_id: string | null;
  hire_date: string | null;
  position: string | null;
  created_at: string;
  last_login: string | null;
}

export interface Role {
  id: number;
  name: string;
  description: string | null;
  is_system: boolean;
  tenant_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface Permission {
  id: number;
  key: string;
  name: string;
  module: string;
  description: string | null;
  created_at: string;
}

export interface RolePermission {
  id: number;
  role_id: number;
  permission_id: number;
}

export interface UserPermission {
  id: number;
  user_id: number;
  permission_id: number;
  /** 'grant' or 'deny' */
  grant_type: string;
}

export interface SuperAdmin {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  full_name: string | null;
  role: string;
  is_active: boolean;
  totp_secret: string | null;
  totp_enabled: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}
