import { session } from '../../auth/session';

const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export type P2PSide = 'BUY_KUM' | 'SELL_KUM';

export interface P2POrder {
  orderId: string;
  ownerId: string;
  ownerNickname: string;
  comment: string | null;
  side: P2PSide;
  quantityKum: number;
  priceDrub: number;
  totalDrub: number;
  status: string;
  createdAt: string;
  expiresAt: string;
  closedAt: string | null;
}

export interface P2PTrade {
  tradeId: string;
  orderId: string;
  sellerId: string;
  buyerId: string;
  quantityKum: number;
  priceDrub: number;
  totalDrub: number;
  settledAt: string;
}

export interface P2PPage<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export class P2PApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'P2PApiError';
  }
}

function requireToken(): string {
  const token = session.getToken();
  if (!token) {
    throw new P2PApiError(401, 'Войдите в аккаунт, чтобы торговать.', 'UNAUTHORIZED');
  }
  return token;
}

async function request<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'DELETE';
    body?: unknown;
    idempotencyKey?: string;
    authenticated?: boolean;
  } = {},
): Promise<T> {
  const token = options.authenticated ? requireToken() : session.getToken();
  const headers: Record<string, string> = { Accept: 'application/json' };

  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/api/v1/p2p${path}`, {
      method: options.method ?? 'GET',
      cache: 'no-store',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new P2PApiError(
      0,
      'Не удалось связаться с сервером. Проверьте соединение.',
      'NETWORK_ERROR',
    );
  }

  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      throw new P2PApiError(
        response.ok ? 0 : response.status,
        'Сервер вернул некорректный ответ.',
        'INVALID_RESPONSE',
      );
    }
  }

  if (!response.ok) {
    const error = body as { message?: unknown; code?: unknown } | null;
    throw new P2PApiError(
      response.status,
      typeof error?.message === 'string'
        ? error.message
        : `Не удалось выполнить запрос (${response.status}).`,
      typeof error?.code === 'string' ? error.code : undefined,
    );
  }

  return body as T;
}

function page<T>(result: P2PPage<T> | null, type: string): P2PPage<T> {
  if (!result || !Array.isArray(result.items)) {
    throw new Error(`Сервер вернул некорректный список ${type}.`);
  }
  return result;
}

export const p2pApi = {
  async listOrders(filters: {
    side: P2PSide;
    minQuantityKum?: number;
    maxPriceDrub?: number;
    page?: number;
  }): Promise<P2PPage<P2POrder>> {
    const query = new URLSearchParams({
      side: filters.side,
      page: String(filters.page ?? 0),
      size: '20',
    });
    if (filters.minQuantityKum !== undefined) {
      query.set('minQuantityKum', String(filters.minQuantityKum));
    }
    if (filters.maxPriceDrub !== undefined) {
      query.set('maxPriceDrub', String(filters.maxPriceDrub));
    }

    return page(await request<P2PPage<P2POrder>>(`/orders?${query.toString()}`), 'заявок');
  },

  async createOrder(
    order: {
      side: P2PSide;
      quantityKum: number;
      priceDrub: number;
      comment?: string | null;
    },
    idempotencyKey: string,
  ): Promise<P2POrder> {
    const result = await request<P2POrder>('/orders', {
      method: 'POST',
      body: order,
      idempotencyKey,
      authenticated: true,
    });
    if (!result?.orderId) throw new Error('Сервер не вернул созданную заявку.');
    return result;
  },

  async takeOrder(orderId: string, idempotencyKey: string): Promise<P2PTrade> {
    const result = await request<P2PTrade>(`/orders/${encodeURIComponent(orderId)}/take`, {
      method: 'POST',
      idempotencyKey,
      authenticated: true,
    });
    if (!result?.tradeId) throw new Error('Сервер не вернул данные сделки.');
    return result;
  },

  async cancelOrder(orderId: string): Promise<P2POrder> {
    const result = await request<P2POrder>(`/orders/${encodeURIComponent(orderId)}`, {
      method: 'DELETE',
      authenticated: true,
    });
    if (!result?.orderId) throw new Error('Сервер не вернул отменённую заявку.');
    return result;
  },

  async listMyOrders(pageIndex = 0): Promise<P2PPage<P2POrder>> {
    return page(
      await request<P2PPage<P2POrder>>(`/orders/mine?page=${pageIndex}&size=20`, {
        authenticated: true,
      }),
      'заявок',
    );
  },

  async listMyTrades(pageIndex = 0): Promise<P2PPage<P2PTrade>> {
    return page(
      await request<P2PPage<P2PTrade>>(`/trades?page=${pageIndex}&size=20`, {
        authenticated: true,
      }),
      'сделок',
    );
  },
};
