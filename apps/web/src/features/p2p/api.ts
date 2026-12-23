import { request } from '../../api/dyahanApi';

export interface Offer {
  id: string;
  ownerId: string;
  nickname: string;
  side: 'BUY' | 'SELL';
  quantity: number;
  price: number;
  terms: string;
  status: string;
  expiresAt: string;
}

export interface Trade {
  id: string;
  offer: Offer;
  takerId: string;
  status: string;
  makerConfirmed: boolean;
  takerConfirmed: boolean;
  expiresAt: string;
}

const base = '/api/v1/p2p';

export const p2pApi = {
  offers: (token: string) => request<Offer[]>(base + '/offers', { method: 'GET', token }),
  create: (
    token: string,
    key: string,
    body: Pick<Offer, 'side' | 'quantity' | 'price' | 'terms'>,
  ) => request<Offer>(base + '/offers', { method: 'POST', token, body, idempotencyKey: key }),
  cancelOffer: (token: string, id: string) =>
    request<Offer>(base + '/offers/' + encodeURIComponent(id) + '/cancel', {
      method: 'POST',
      token,
    }),
  take: (token: string, id: string) =>
    request<Trade>(base + '/offers/' + encodeURIComponent(id) + '/take', { method: 'POST', token }),
  trades: (token: string) => request<Trade[]>(base + '/trades', { method: 'GET', token }),
  trade: (token: string, id: string) =>
    request<Trade>(base + '/trades/' + encodeURIComponent(id), { method: 'GET', token }),
  confirm: (token: string, id: string) =>
    request<Trade>(base + '/trades/' + encodeURIComponent(id) + '/confirm', {
      method: 'POST',
      token,
    }),
  cancelTrade: (token: string, id: string) =>
    request<Trade>(base + '/trades/' + encodeURIComponent(id) + '/cancel', {
      method: 'POST',
      token,
    }),
};
