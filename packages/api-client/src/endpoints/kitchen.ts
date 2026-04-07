import type { AxiosInstance } from 'axios';
import type {
  KitchenItem,
  KitchenStation,
  Recipe,
  PrepList,
  PrepListItem,
  WasteLog,
  PrepCount,
  ChecklistTemplate,
  ChecklistInstance,
  ChecklistInstanceItem,
  ParLevelSchedule,
  SpecialOccasion,
  OccasionParOverride,
  SalesDayPattern,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Kitchen Stations
// ---------------------------------------------------------------------------
export function createKitchenStationsAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<KitchenStation[]>('/kitchen-stations'),
    create: (data: Partial<KitchenStation>) =>
      client.post<KitchenStation>('/kitchen-stations', data),
    update: (id: number, data: Partial<KitchenStation>) =>
      client.put<KitchenStation>(`/kitchen-stations/${id}`, data),
  };
}

// ---------------------------------------------------------------------------
// Kitchen Items (BOM model)
// ---------------------------------------------------------------------------
export function createKitchenItemsAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<KitchenItem[]>('/kitchen-items', { params }),
    getById: (id: number) =>
      client.get<KitchenItem>(`/kitchen-items/${id}`),
    create: (data: Partial<KitchenItem>) =>
      client.post<KitchenItem>('/kitchen-items', data),
    update: (id: number, data: Partial<KitchenItem>) =>
      client.put<KitchenItem>(`/kitchen-items/${id}`, data),
    remove: (id: number) =>
      client.delete(`/kitchen-items/${id}`),
    adjust: (id: number, data: { quantity: number; reason?: string }) =>
      client.post(`/kitchen-items/${id}/adjust`, data),
    // BOM management
    addBOM: (id: number, data: { child_id: number; quantity: number; unit?: string }) =>
      client.post(`/kitchen-items/${id}/bom`, data),
    removeBOM: (id: number, childId: number) =>
      client.delete(`/kitchen-items/${id}/bom/${childId}`),
    // Cost & availability
    getCost: (id: number) =>
      client.get<any>(`/kitchen-items/${id}/cost`),
    recalculateAllCosts: () =>
      client.post('/kitchen-items/recalculate-costs'),
    explodeBOM: (id: number, qty?: number) =>
      client.get<any>(`/kitchen-items/${id}/explode`, { params: { quantity: qty } }),
    checkAvailability: (id: number, qty?: number) =>
      client.get<any>(`/kitchen-items/${id}/availability`, { params: { quantity: qty } }),
    // Prep production
    completePrepProduction: (id: number, data: { quantity: number; [key: string]: any }) =>
      client.post(`/kitchen-items/${id}/prep`, data),
    // Transactions
    getTransactions: (id: number, params?: Record<string, any>) =>
      client.get<any[]>(`/kitchen-items/${id}/transactions`, { params }),
    // Reorder suggestions (demand-driven)
    getReorderSuggestions: (params?: Record<string, any>) =>
      client.get<any[]>('/kitchen-items/reorder-suggestions', { params }),
    // Menu item components
    getMenuItemComponents: (menuItemId: number) =>
      client.get<any[]>(`/menu-items/${menuItemId}/components`),
    setMenuItemComponents: (menuItemId: number, components: any[]) =>
      client.put(`/menu-items/${menuItemId}/components`, { components }),
    getMenuItemFoodCost: (menuItemId: number) =>
      client.get<any>(`/menu-items/${menuItemId}/food-cost`),
  };
}

// ---------------------------------------------------------------------------
// Recipes
// ---------------------------------------------------------------------------
export function createRecipesAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<Recipe[]>('/recipes', { params }),
    getById: (id: number) =>
      client.get<Recipe>(`/recipes/${id}`),
    create: (data: Partial<Recipe>) =>
      client.post<Recipe>('/recipes', data),
    update: (id: number, data: Partial<Recipe>) =>
      client.put<Recipe>(`/recipes/${id}`, data),
    remove: (id: number) =>
      client.delete(`/recipes/${id}`),
    linkToMenuItem: (menuItemId: number, data: { recipe_id: number; [key: string]: any }) =>
      client.post(`/menu-items/${menuItemId}/recipes`, data),
    unlinkFromMenuItem: (menuItemId: number, recipeId: number) =>
      client.delete(`/menu-items/${menuItemId}/recipes/${recipeId}`),
    uploadImage: (id: number, file: File | Blob) => {
      const fd = new FormData();
      fd.append('image', file);
      return client.post(`/recipes/${id}/image`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    },
    costBreakdown: (id: number) =>
      client.get<any>(`/recipes/${id}/cost-breakdown`),
    duplicate: (id: number) =>
      client.post<Recipe>(`/recipes/${id}/duplicate`),
  };
}

// ---------------------------------------------------------------------------
// Prep Lists
// ---------------------------------------------------------------------------
export function createPrepListsAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<PrepList[]>('/prep-lists', { params }),
    getById: (id: number) =>
      client.get<PrepList>(`/prep-lists/${id}`),
    generate: (data: any) =>
      client.post<PrepList>('/prep-lists/generate', data),
    create: (data: Partial<PrepList>) =>
      client.post<PrepList>('/prep-lists', data),
    update: (id: number, data: Partial<PrepList>) =>
      client.put<PrepList>(`/prep-lists/${id}`, data),
    updateItem: (listId: number, itemId: number, data: Partial<PrepListItem>) =>
      client.put(`/prep-lists/${listId}/items/${itemId}`, data),
    completeItem: (listId: number, itemId: number, data?: Record<string, any>) =>
      client.post(`/prep-lists/${listId}/complete-item`, { item_id: itemId, ...data }),
  };
}

// ---------------------------------------------------------------------------
// Waste Log
// ---------------------------------------------------------------------------
export function createWasteLogAPI(client: AxiosInstance) {
  return {
    create: (data: Partial<WasteLog>) =>
      client.post<WasteLog>('/waste-log', data),
    getAll: (params?: Record<string, any>) =>
      client.get<WasteLog[]>('/waste-log', { params }),
    getSummary: (params?: Record<string, any>) =>
      client.get<any>('/waste-log/summary', { params }),
  };
}

// ---------------------------------------------------------------------------
// Prep Counts (On-Hand)
// ---------------------------------------------------------------------------
export function createPrepCountsAPI(client: AxiosInstance) {
  return {
    record: (data: Partial<PrepCount>) =>
      client.post<PrepCount>('/prep-counts', data),
    getLatest: (params?: Record<string, any>) =>
      client.get<PrepCount[]>('/prep-counts', { params }),
  };
}

// ---------------------------------------------------------------------------
// Food Cost Variance
// ---------------------------------------------------------------------------
export function createVarianceAPI(client: AxiosInstance) {
  return {
    get: (params?: Record<string, any>) =>
      client.get<any>('/reports/food-cost-variance', { params }),
  };
}

// ---------------------------------------------------------------------------
// Checklists
// ---------------------------------------------------------------------------
export function createChecklistsAPI(client: AxiosInstance) {
  return {
    getTemplates: (params?: Record<string, any>) =>
      client.get<ChecklistTemplate[]>('/checklist-templates', { params }),
    getTemplate: (id: number) =>
      client.get<ChecklistTemplate>(`/checklist-templates/${id}`),
    createTemplate: (data: Partial<ChecklistTemplate>) =>
      client.post<ChecklistTemplate>('/checklist-templates', data),
    updateTemplate: (id: number, data: Partial<ChecklistTemplate>) =>
      client.put<ChecklistTemplate>(`/checklist-templates/${id}`, data),
    deleteTemplate: (id: number) =>
      client.delete(`/checklist-templates/${id}`),
    generate: (data: any) =>
      client.post<ChecklistInstance>('/checklists/generate', data),
    redistribute: (data: any) =>
      client.post('/checklists/redistribute', data),
    getGenerationLog: (params?: Record<string, any>) =>
      client.get<any[]>('/checklists/generation-log', { params }),
    getAll: (params?: Record<string, any>) =>
      client.get<ChecklistInstance[]>('/checklists', { params }),
    getById: (id: number) =>
      client.get<ChecklistInstance>(`/checklists/${id}`),
    updateItem: (checklistId: number, itemId: number, data: Partial<ChecklistInstanceItem>) =>
      client.put(`/checklists/${checklistId}/items/${itemId}`, data),
    approve: (id: number, data?: any) =>
      client.post(`/checklists/${id}/approve`, data),
    acknowledgeCritical: (id: number) =>
      client.post(`/checklists/${id}/acknowledge-critical`),
  };
}

// ---------------------------------------------------------------------------
// Par Levels & Occasions
// ---------------------------------------------------------------------------
export function createParLevelAPI(client: AxiosInstance) {
  return {
    getSchedule: (itemId: number) =>
      client.get<ParLevelSchedule[]>(`/kitchen-items/${itemId}/par-schedule`),
    setSchedule: (itemId: number, schedule: any) =>
      client.put(`/kitchen-items/${itemId}/par-schedule`, { schedule }),
    getEffectivePar: (itemId: number, date?: string) =>
      client.get<any>(`/kitchen-items/${itemId}/effective-par`, { params: { date } }),
    suggestSchedules: () =>
      client.get<any[]>('/kitchen-items/suggest-par-schedule'),
    // Occasions
    getOccasions: (params?: Record<string, any>) =>
      client.get<SpecialOccasion[]>('/occasions', { params }),
    createOccasion: (data: Partial<SpecialOccasion>) =>
      client.post<SpecialOccasion>('/occasions', data),
    updateOccasion: (id: number, data: Partial<SpecialOccasion>) =>
      client.put<SpecialOccasion>(`/occasions/${id}`, data),
    deleteOccasion: (id: number) =>
      client.delete(`/occasions/${id}`),
    getOccasionOverrides: (id: number) =>
      client.get<OccasionParOverride[]>(`/occasions/${id}/overrides`),
    setOccasionOverrides: (id: number, overrides: any[]) =>
      client.put(`/occasions/${id}/overrides`, { overrides }),
    seedDefaults: () =>
      client.post('/occasions/seed-defaults'),
    // Sales patterns
    computePatterns: (weeks?: number) =>
      client.post('/sales-patterns/compute', null, { params: { weeks } }),
    getPatterns: (dayOfWeek: number) =>
      client.get<SalesDayPattern[]>(`/sales-patterns/${dayOfWeek}`),
    // Smart forecast preview
    getForecast: (date: string, buffer?: number) =>
      client.get<any>('/prep-forecast', { params: { date, buffer } }),
  };
}
