import * as SecureStore from 'expo-secure-store';

const KEYS = {
  ACCESS_TOKEN: 'tkawa_access_token',
  REFRESH_TOKEN: 'tkawa_refresh_token',
  TERMINAL_ID: 'tkawa_terminal_id',
  TERMINAL_CODE: 'tkawa_terminal_code',
  USER_PIN: 'tkawa_user_pin',
  LAST_USER: 'tkawa_last_user',
  TENANT_SLUG: 'tkawa_tenant_slug',
} as const;

export async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(KEYS.ACCESS_TOKEN);
}

export async function setToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(KEYS.ACCESS_TOKEN, token);
}

export async function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(KEYS.REFRESH_TOKEN);
}

export async function setRefreshToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(KEYS.REFRESH_TOKEN, token);
}

export async function getTerminalId(): Promise<string | null> {
  return SecureStore.getItemAsync(KEYS.TERMINAL_ID);
}

export async function setTerminalId(id: string): Promise<void> {
  await SecureStore.setItemAsync(KEYS.TERMINAL_ID, id);
}

export async function getTerminalCode(): Promise<string | null> {
  return SecureStore.getItemAsync(KEYS.TERMINAL_CODE);
}

export async function setTerminalCode(code: string): Promise<void> {
  await SecureStore.setItemAsync(KEYS.TERMINAL_CODE, code);
}

export async function getLastUser(): Promise<string | null> {
  return SecureStore.getItemAsync(KEYS.LAST_USER);
}

export async function setLastUser(username: string): Promise<void> {
  await SecureStore.setItemAsync(KEYS.LAST_USER, username);
}

export async function getTenantSlug(): Promise<string | null> {
  return SecureStore.getItemAsync(KEYS.TENANT_SLUG);
}

export async function setTenantSlug(slug: string): Promise<void> {
  await SecureStore.setItemAsync(KEYS.TENANT_SLUG, slug);
}

export async function clearAll(): Promise<void> {
  await Promise.all(
    Object.values(KEYS).map((key) => SecureStore.deleteItemAsync(key))
  );
}
