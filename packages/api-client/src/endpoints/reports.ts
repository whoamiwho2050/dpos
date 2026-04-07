import type { AxiosInstance } from 'axios';

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------
export function createReportsAPI(client: AxiosInstance) {
  return {
    sales: (params?: Record<string, any>) =>
      client.get<any>('/reports/sales', { params }),
    inventory: (params?: Record<string, any>) =>
      client.get<any>('/reports/inventory', { params }),
    customers: (params?: Record<string, any>) =>
      client.get<any>('/reports/customers', { params }),
    payments: (params?: Record<string, any>) =>
      client.get<any>('/reports/payments', { params }),
    tax: (params?: Record<string, any>) =>
      client.get<any>('/reports/tax', { params }),
    profitLoss: (params?: Record<string, any>) =>
      client.get<any>('/reports/profit-loss', { params }),
    hourlySales: (params?: Record<string, any>) =>
      client.get<any>('/reports/hourly-sales', { params }),
    productMix: (params?: Record<string, any>) =>
      client.get<any>('/reports/product-mix', { params }),
    voidWaste: (params?: Record<string, any>) =>
      client.get<any>('/reports/void-waste', { params }),
    salesCSV: (params?: Record<string, any>) =>
      client.get('/reports/sales', {
        params: { ...params, format: 'csv' },
        responseType: 'blob',
      }),
  };
}

// ---------------------------------------------------------------------------
// Accounting Export
// ---------------------------------------------------------------------------
export function createAccountingAPI(client: AxiosInstance) {
  return {
    xeroJournal: (params?: Record<string, any>) =>
      client.get('/export/xero-journal', { params, responseType: 'blob' }),
  };
}

// ---------------------------------------------------------------------------
// Dashboard / Staff Performance
// ---------------------------------------------------------------------------
export function createStaffAPI(client: AxiosInstance) {
  return {
    getPerformance: (params?: Record<string, any>) =>
      client.get<any>('/staff/performance', { params }),
    getStats: (id: number, params?: Record<string, any>) =>
      client.get<any>(`/staff/${id}/stats`, { params }),
  };
}

// ---------------------------------------------------------------------------
// Audit Logs
// ---------------------------------------------------------------------------
export function createAuditLogsAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<any[]>('/audit-logs', { params }),
  };
}
