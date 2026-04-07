// ---------------------------------------------------------------------------
// Common API Types
// ---------------------------------------------------------------------------

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    per_page: number;
    total: number;
    total_pages: number;
  };
}

export interface ApiError {
  error: string;
  message: string;
  status: number;
  details?: Record<string, string[]>;
}

export interface SuccessResponse<T = void> {
  success: true;
  message?: string;
  data?: T;
}

export interface ListQueryParams {
  page?: number;
  per_page?: number;
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
  search?: string;
}
