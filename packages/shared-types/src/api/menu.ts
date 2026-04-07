// ---------------------------------------------------------------------------
// Menu API Types
// ---------------------------------------------------------------------------

import type { MenuItem, MenuCategory, Modifier, ModifierGroup } from '../models/menu';

export interface CreateMenuItemRequest {
  name: string;
  description?: string;
  price: number;
  category?: string;
  category_id?: number;
  image_url?: string;
  is_available?: boolean;
  preparation_time?: number;
  calories?: number;
  tax_rate?: number;
  display_order?: number;
  is_featured?: boolean;
  is_seasonal?: boolean;
  course_type?: string;
  default_course_id?: number;
  spice_level?: number;
  serving_size?: string;
  print_station_id?: number;
  allergens?: string;
  /** Tag IDs to attach */
  tag_ids?: number[];
  /** Modifier group IDs to attach */
  modifier_group_ids?: number[];
  /** Ingredients: array of { stock_id, quantity_required } */
  ingredients?: Array<{ stock_id: number; quantity_required: number }>;
}

export interface UpdateMenuItemRequest extends Partial<CreateMenuItemRequest> {
  id: number;
}

export interface MenuItemResponse extends MenuItem {
  tags?: Array<{ id: number; name: string; type: string; icon: string | null; color: string | null }>;
  modifier_groups?: Array<ModifierGroup & { modifiers: Modifier[] }>;
  category_name?: string;
}

export interface CreateMenuCategoryRequest {
  name: string;
  description?: string;
  parent_id?: number;
  display_order?: number;
  icon?: string;
  color?: string;
  is_active?: boolean;
  available_from?: string;
  available_until?: string;
  available_days?: string;
  print_station_id?: number;
}

export interface UpdateMenuCategoryRequest extends Partial<CreateMenuCategoryRequest> {
  id: number;
}

export interface MenuCategoryResponse extends MenuCategory {
  item_count?: number;
  children?: MenuCategoryResponse[];
}

export interface CreateModifierRequest {
  name: string;
  type: string;
  price_adjustment?: number;
  group_id?: number;
  display_order?: number;
  is_available?: boolean;
  max_quantity?: number;
}

export interface CreateModifierGroupRequest {
  name: string;
  display_order?: number;
  is_required?: boolean;
  min_selections?: number;
  max_selections?: number;
  modifier_ids?: number[];
}

export interface Toggle86Request {
  menu_item_id: number;
  is_86d: boolean;
}
