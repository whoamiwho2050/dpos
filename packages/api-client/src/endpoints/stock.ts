import type { AxiosInstance } from 'axios';
import type {
  Stock,
  StockCategory,
  StockBatch,
  StockTransaction,
  Supplier,
  CreateStockRequest,
  UpdateStockRequest,
  RestockRequest,
  StockAdjustmentRequest,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Stock
// ---------------------------------------------------------------------------
export function createStockAPI(client: AxiosInstance) {
  return {
    getAll: () =>
      client.get<Stock[]>('/stock'),
    getLowStock: () =>
      client.get<Stock[]>('/stock/low-stock'),
    getById: (id: number) =>
      client.get<Stock>(`/stock/${id}`),
    create: (data: CreateStockRequest) =>
      client.post<Stock>('/stock', data),
    update: (id: number, data: UpdateStockRequest) =>
      client.put<Stock>(`/stock/${id}`, data),
    restock: (id: number, data: RestockRequest) =>
      client.post(`/stock/${id}/restock`, data),
    delete: (id: number) =>
      client.delete(`/stock/${id}`),
    getTransactions: (params?: Record<string, any>) =>
      client.get<StockTransaction[]>('/stock/transactions', { params }),
    getItemTransactions: (id: number, params?: Record<string, any>) =>
      client.get<StockTransaction[]>(`/stock/${id}/transactions`, { params }),
    getValuation: () =>
      client.get<any>('/stock/valuation'),
    getValuationByCategory: () =>
      client.get<any>('/stock/valuation/by-category'),
    getCOGS: (params?: Record<string, any>) =>
      client.get<any>('/stock/cogs', { params }),
    getCategories: () =>
      client.get<StockCategory[]>('/stock/categories'),
    createCategory: (data: Partial<StockCategory>) =>
      client.post<StockCategory>('/stock/categories', data),
    deleteCategory: (id: number) =>
      client.delete(`/stock/categories/${id}`),
    getExpiring: (params?: Record<string, any>) =>
      client.get<Stock[]>('/stock/expiring', { params }),
    getExpired: () =>
      client.get<Stock[]>('/stock/expired'),
    getBatches: (id: number) =>
      client.get<StockBatch[]>(`/stock/${id}/batches`),
    createBatch: (id: number, data: Partial<StockBatch>) =>
      client.post<StockBatch>(`/stock/${id}/batches`, data),
    adjust: (id: number, data: StockAdjustmentRequest) =>
      client.post(`/stock/${id}/adjust`, data),
    getReorderSuggestions: () =>
      client.get<any[]>('/stock/reorder-suggestions'),
    lookupByBarcode: (barcode: string) =>
      client.get<Stock>(`/stock/barcode/${encodeURIComponent(barcode)}`),
  };
}

// ---------------------------------------------------------------------------
// Suppliers
// ---------------------------------------------------------------------------
export function createSuppliersAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<Supplier[]>('/suppliers', { params }),
    getById: (id: number) =>
      client.get<Supplier>(`/suppliers/${id}`),
    create: (data: Partial<Supplier>) =>
      client.post<Supplier>('/suppliers', data),
    update: (id: number, data: Partial<Supplier>) =>
      client.put<Supplier>(`/suppliers/${id}`, data),
    delete: (id: number) =>
      client.delete(`/suppliers/${id}`),
    getStats: (id: number) =>
      client.get<any>(`/suppliers/${id}/stats`),
  };
}
