import type { AxiosInstance } from 'axios';
import type {
  MenuItem,
  MenuCategory,
  DietaryTag,
  ModifierGroup,
  Modifier,
  ComboMeal,
  Course,
  MenuItemRecommendation,
  CreateMenuItemRequest,
  UpdateMenuItemRequest,
  CreateMenuCategoryRequest,
  UpdateMenuCategoryRequest,
  CreateModifierRequest,
  CreateModifierGroupRequest,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Menu Items
// ---------------------------------------------------------------------------
export function createMenuItemsAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<MenuItem[]>('/menu-items', { params }),
    getAvailable: () =>
      client.get<MenuItem[]>('/menu-items/available'),
    getById: (id: number) =>
      client.get<MenuItem>(`/menu-items/${id}`),
    create: (data: CreateMenuItemRequest) =>
      client.post<MenuItem>('/menu-items', data),
    update: (id: number, data: UpdateMenuItemRequest) =>
      client.put<MenuItem>(`/menu-items/${id}`, data),
    delete: (id: number) =>
      client.delete(`/menu-items/${id}`),
    checkStock: (id: number) =>
      client.get<any>(`/menu-items/${id}/stock-check`),
    getTags: (id: number) =>
      client.get<DietaryTag[]>(`/menu-items/${id}/tags`),
    setTags: (id: number, tag_ids: number[]) =>
      client.post(`/menu-items/${id}/tags`, { tag_ids }),
    getModifierGroups: (id: number) =>
      client.get<ModifierGroup[]>(`/menu-items/${id}/modifier-groups`),
    setModifierGroups: (id: number, group_ids: number[]) =>
      client.post(`/menu-items/${id}/modifier-groups`, { group_ids }),
    mark86d: (id: number) =>
      client.post(`/menu-items/${id}/86`),
    unmark86d: (id: number) =>
      client.post(`/menu-items/${id}/un86`),
    uploadImage: (id: number, formData: FormData) =>
      client.post(`/menu-items/${id}/image`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      }),
    lookupByBarcode: (barcode: string) =>
      client.get<MenuItem>(`/menu-items/barcode/${encodeURIComponent(barcode)}`),
    importPreview: (formData: FormData) =>
      client.post('/menu-items/import-preview', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      }),
    importCommit: (payload: any) =>
      client.post('/menu-items/import-commit', payload),
  };
}

// ---------------------------------------------------------------------------
// Menu Categories
// ---------------------------------------------------------------------------
export function createMenuCategoriesAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<MenuCategory[]>('/menu-categories', { params }),
    getById: (id: number) =>
      client.get<MenuCategory>(`/menu-categories/${id}`),
    create: (data: CreateMenuCategoryRequest) =>
      client.post<MenuCategory>('/menu-categories', data),
    update: (id: number, data: UpdateMenuCategoryRequest) =>
      client.put<MenuCategory>(`/menu-categories/${id}`, data),
    delete: (id: number) =>
      client.delete(`/menu-categories/${id}`),
    reorder: (orders: Array<{ id: number; sort_order: number }>) =>
      client.put('/menu-categories/reorder', { orders }),
  };
}

// ---------------------------------------------------------------------------
// Dietary Tags
// ---------------------------------------------------------------------------
export function createDietaryTagsAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<DietaryTag[]>('/dietary-tags'),
    create: (data: Partial<DietaryTag>) =>
      client.post<DietaryTag>('/dietary-tags', data),
    delete: (id: number) =>
      client.delete(`/dietary-tags/${id}`),
  };
}

// ---------------------------------------------------------------------------
// Modifier Groups
// ---------------------------------------------------------------------------
export function createModifierGroupsAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<ModifierGroup[]>('/modifier-groups'),
    create: (data: CreateModifierGroupRequest) =>
      client.post<ModifierGroup>('/modifier-groups', data),
    update: (id: number, data: Partial<ModifierGroup>) =>
      client.put<ModifierGroup>(`/modifier-groups/${id}`, data),
    delete: (id: number) =>
      client.delete(`/modifier-groups/${id}`),
  };
}

// ---------------------------------------------------------------------------
// Modifiers
// ---------------------------------------------------------------------------
export function createModifiersAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<Modifier[]>('/modifiers'),
    create: (data: CreateModifierRequest) =>
      client.post<Modifier>('/modifiers', data),
    update: (id: number, data: Partial<Modifier>) =>
      client.put<Modifier>(`/modifiers/${id}`, data),
    delete: (id: number) =>
      client.delete(`/modifiers/${id}`),
  };
}

// ---------------------------------------------------------------------------
// Combo Meals
// ---------------------------------------------------------------------------
export function createComboMealsAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<ComboMeal[]>('/combo-meals'),
    getById: (id: number) =>
      client.get<ComboMeal>(`/combo-meals/${id}`),
    create: (data: Partial<ComboMeal>) =>
      client.post<ComboMeal>('/combo-meals', data),
    update: (id: number, data: Partial<ComboMeal>) =>
      client.put<ComboMeal>(`/combo-meals/${id}`, data),
    delete: (id: number) =>
      client.delete(`/combo-meals/${id}`),
  };
}

// ---------------------------------------------------------------------------
// Courses
// ---------------------------------------------------------------------------
export function createCoursesAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<Course[]>('/courses'),
    create: (data: Partial<Course>) =>
      client.post<Course>('/courses', data),
    update: (id: number, data: Partial<Course>) =>
      client.put<Course>(`/courses/${id}`, data),
    delete: (id: number) =>
      client.delete(`/courses/${id}`),
    getForOrder: (orderId: number) =>
      client.get<any[]>(`/orders/${orderId}/courses`),
    fireCourse: (orderId: number, courseId: number, call_type?: string) =>
      client.post(`/orders/${orderId}/courses/${courseId}/fire`, { call_type }),
    updateStatus: (orderId: number, courseId: number, status: string) =>
      client.put(`/orders/${orderId}/courses/${courseId}/status`, { status }),
  };
}

// ---------------------------------------------------------------------------
// Recommendations (admin)
// ---------------------------------------------------------------------------
export function createRecommendationsAPI(client: AxiosInstance) {
  return {
    getForItem: (itemId: number) =>
      client.get<MenuItemRecommendation[]>(`/menu-items/${itemId}/recommendations`),
    create: (itemId: number, data: Partial<MenuItemRecommendation>) =>
      client.post<MenuItemRecommendation>(`/menu-items/${itemId}/recommendations`, data),
    update: (itemId: number, recId: number, data: Partial<MenuItemRecommendation>) =>
      client.put<MenuItemRecommendation>(`/menu-items/${itemId}/recommendations/${recId}`, data),
    remove: (itemId: number, recId: number) =>
      client.delete(`/menu-items/${itemId}/recommendations/${recId}`),
  };
}
