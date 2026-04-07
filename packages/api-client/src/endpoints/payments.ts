import type { AxiosInstance } from 'axios';
import type {
  GiftCard,
} from '@tkawa/shared-types';

// ---------------------------------------------------------------------------
// Gift Cards
// ---------------------------------------------------------------------------
export function createGiftCardsAPI(client: AxiosInstance) {
  return {
    getAll: (params?: Record<string, any>) =>
      client.get<GiftCard[]>('/gift-cards', { params }),
    issue: (data: Partial<GiftCard>) =>
      client.post<GiftCard>('/gift-cards', data),
    redeem: (id: number, data: { amount: number; order_id?: number }) =>
      client.post(`/gift-cards/${id}/redeem`, data),
    checkBalance: (cardNumber: string) =>
      client.get<GiftCard>(`/gift-cards/${cardNumber}`),
  };
}
