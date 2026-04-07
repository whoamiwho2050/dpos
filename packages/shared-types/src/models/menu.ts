// ---------------------------------------------------------------------------
// Menu Models
// Source: schema.js — menu_items, menu_categories, modifiers, modifier_groups,
//         menu_item_modifiers, menu_item_modifier_groups, dietary_tags,
//         menu_item_tags, combo_meals, combo_meal_items, courses,
//         menu_bundles, menu_bundle_items, daily_specials,
//         menu_item_recommendations, menu_item_components, menu_item_recipes
// ---------------------------------------------------------------------------

export interface MenuItem {
  id: number;
  name: string;
  description: string | null;
  price: number;
  category: string | null;
  category_id: number | null;
  image_url: string | null;
  is_available: boolean;
  preparation_time: number | null;
  calories: number | null;
  tax_rate: number;
  display_order: number;
  is_featured: boolean;
  is_seasonal: boolean;
  course_type: string | null;
  default_course_id: number | null;
  spice_level: number;
  serving_size: string | null;
  print_station_id: number | null;
  /** Whether item is currently unavailable (86'd in kitchen slang) */
  is_86d: boolean;
  /** When the item was 86'd */
  '86d_at': string | null;
  /** User who 86'd the item */
  '86d_by': number | null;
  allergens: string | null;
  created_at: string;
  updated_at: string;
}

export interface MenuCategory {
  id: number;
  name: string;
  description: string | null;
  parent_id: number | null;
  display_order: number;
  icon: string | null;
  color: string | null;
  is_active: boolean;
  /** Time-of-day availability start (HH:MM) */
  available_from: string | null;
  /** Time-of-day availability end (HH:MM) */
  available_until: string | null;
  /** JSON-encoded array of available days */
  available_days: string | null;
  print_station_id: number | null;
  created_at: string;
  updated_at: string;
}

export interface Modifier {
  id: number;
  name: string;
  type: string;
  price_adjustment: number;
  group_id: number | null;
  display_order: number;
  is_available: boolean;
  max_quantity: number;
  created_at: string;
}

export interface ModifierGroup {
  id: number;
  name: string;
  display_order: number;
  is_required: boolean;
  min_selections: number;
  max_selections: number;
  created_at: string;
}

export interface MenuItemModifier {
  id: number;
  menu_item_id: number;
  modifier_id: number;
}

export interface MenuItemModifierGroup {
  id: number;
  menu_item_id: number;
  modifier_group_id: number;
}

export interface DietaryTag {
  id: number;
  name: string;
  /** 'dietary' or 'allergen' */
  type: string;
  icon: string | null;
  color: string | null;
  created_at: string;
}

export interface MenuItemTag {
  id: number;
  menu_item_id: number;
  tag_id: number;
}

export interface ComboMeal {
  id: number;
  name: string;
  description: string | null;
  price: number;
  discount_type: string;
  discount_value: number;
  is_active: boolean;
  category_id: number | null;
  image_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface ComboMealItem {
  id: number;
  combo_id: number;
  menu_item_id: number;
  is_required: boolean;
  group_name: string | null;
}

export interface Course {
  id: number;
  name: string;
  display_order: number;
  default_fire_delay_minutes: number;
  is_active: boolean;
  created_at: string;
}

export interface MenuBundle {
  id: number;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  is_active: boolean;
  created_at: string;
}

export interface MenuBundleItem {
  id: number;
  bundle_id: number;
  menu_item_id: number;
  quantity: number;
}

export interface DailySpecial {
  id: number;
  menu_item_id: number;
  special_price: number | null;
  start_time: string | null;
  end_time: string | null;
  day_of_week: number | null;
  is_active: boolean;
}

export interface MenuItemRecommendation {
  id: number;
  menu_item_id: number;
  recommended_item_id: number;
  recommendation_type: string;
  priority: number;
}

/** Bridges menu items to the unified kitchen_items BOM model */
export interface MenuItemComponent {
  id: number;
  menu_item_id: number;
  kitchen_item_id: number;
  quantity: number;
}

/** Legacy bridge: menu item to recipe mapping */
export interface MenuItemRecipe {
  id: number;
  menu_item_id: number;
  recipe_id: number;
  quantity: number;
}
