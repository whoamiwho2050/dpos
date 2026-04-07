// ---------------------------------------------------------------------------
// Auth API Types
// ---------------------------------------------------------------------------

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: {
    id: number;
    username: string;
    email: string | null;
    role: string;
    role_id: number | null;
    permissions: string[];
  };
  tenant?: {
    id: number;
    name: string;
    slug: string;
    plan: string;
  };
}

export interface RegisterRequest {
  username: string;
  email: string;
  password: string;
  restaurant_name?: string;
}

export interface PinLoginRequest {
  pin: string;
  terminal_code: string;
}

export interface RefreshTokenRequest {
  refresh_token: string;
}

export interface RefreshTokenResponse {
  token: string;
  refresh_token: string;
}

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

export interface CustomerLoginRequest {
  phone?: string;
  email?: string;
  password: string;
}

export interface CustomerRegisterRequest {
  name: string;
  phone?: string;
  email?: string;
  password: string;
}
