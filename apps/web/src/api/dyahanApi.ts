const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface AuthResponse {
  userId: string;
  nickname: string;
  role: string;
  sessionToken: string;
  sessionExpiresAt: string;
}

export interface MeResponse {
  userId: string;
  nickname: string;
  role: string;
  status: string;
}

export interface GuessRound {
  roundId: string;
  imageObjectKey: string;
  imageUrl: string;
  hint: string;
  expiresAt: string;
}

export interface GuessSubmissionResult {
  roundId: string;
  status: 'WON' | 'LOST' | 'EXPIRED';
  score: number;
  rewardTransactionId: string | null;
  closedAt: string | null;
  correct: boolean;
}

export interface BankLoan {
  id: string;
  amount: number;
  status: 'ACTIVE' | 'OVERDUE' | 'REPAID' | 'RESET';
  dueAt: string;
  demoResetAvailable?: boolean;
}

export interface WalletHistoryEntry {
  id: string;
  type: string;
  currency: 'KUM' | 'DRUB';
  deltaMinor: string;
  createdAt: string;
}

export interface WalletSnapshot {
  currency: 'KUM';
  balanceMinor: string;
  availableMinor: string;
  heldMinor: string;
  p2pBlockedUntil: string | null;
  availableDrMinor?: string;
  heldDrMinor?: string;
}

export interface SlopDuel {
  duelId: string;
  status: 'WAITING' | 'ANSWERING' | 'VOTING' | 'SETTLED' | 'CANCELLED';
  yourSide: 'A' | 'B' | null;
  imageUrl: string;
  playerANickname: string;
  playerBNickname: string | null;
  answerA: string | null;
  answerB: string | null;
  votesA: number;
  votesB: number;
  yourVote: 'A' | 'B' | null;
  deadline: string | null;
  winnerSide: 'A' | 'B' | 'DRAW' | null;
  createdAt: string;
  settledAt: string | null;
}

export interface SlopDuelSummary {
  duelId: string;
  status: 'ANSWERING' | 'VOTING';
  playerANickname: string;
  playerBNickname: string;
  spectatorCount: number;
  createdAt: string;
}

interface ApiErrorBody {
  message?: string | string[];
  code?: string;
}

export async function request<T>(
  path: string,
  options: {
    method: 'GET' | 'POST';
    token?: string;
    body?: unknown;
    idempotencyKey?: string;
    cache?: RequestCache;
  },
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      ...(options.cache ? { cache: options.cache } : {}),
    });
  } catch {
    window.dispatchEvent(new Event('dyahan:connection-lost'));
    throw new ApiError('Не удалось связаться с сервером', 0, 'NETWORK_ERROR');
  }

  if ([502, 504].includes(response.status)) {
    window.dispatchEvent(new Event('dyahan:connection-lost'));
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let data: unknown;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    const errorBody = data as ApiErrorBody | null;
    const message = Array.isArray(errorBody?.message)
      ? errorBody.message.join(', ')
      : errorBody?.message || `Ошибка запроса (${response.status})`;

    throw new ApiError(message, response.status, errorBody?.code);
  }

  return data as T;
}

export interface AddedGuessQuestion {
  id: string;
  imageObjectKey: string;
  imageUrl: string;
  answerNormalized: string;
  hint: string;
}

export const dyahanApi = {
  async uploadGuessQuestion(
    token: string,
    payload: { image: File; answer: string; hint: string },
  ): Promise<AddedGuessQuestion> {
    const form = new FormData();
    form.append('image', payload.image);
    form.append('answer', payload.answer);
    form.append('hint', payload.hint);

    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/api/v1/admin/guess-questions`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: form,
      });
    } catch {
      window.dispatchEvent(new Event('dyahan:connection-lost'));
      throw new ApiError('Не удалось связаться с сервером', 0, 'NETWORK_ERROR');
    }

    if ([502, 504].includes(response.status)) {
      window.dispatchEvent(new Event('dyahan:connection-lost'));
    }

    const text = await response.text();
    let data: unknown;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }

    if (!response.ok) {
      const errorBody = data as ApiErrorBody | null;
      const message = Array.isArray(errorBody?.message)
        ? errorBody.message.join(', ')
        : errorBody?.message || `Ошибка запроса (${response.status})`;
      throw new ApiError(message, response.status, errorBody?.code);
    }

    return data as AddedGuessQuestion;
  },

  bankBoard(offset = 0): Promise<Array<{ nickname: string; dueAt: string }>> {
    return request('/api/v1/bank/loans/board?offset=' + offset, { method: 'GET' });
  },

  activeLoan(token: string): Promise<BankLoan | null> {
    return request<BankLoan | null>('/api/v1/bank/loans/active', { method: 'GET', token });
  },

  issueLoan(token: string, key: string): Promise<BankLoan> {
    return request<BankLoan>('/api/v1/bank/loans', { method: 'POST', token, idempotencyKey: key });
  },

  resetDemoLoan(token: string, id: string): Promise<BankLoan> {
    return request(`/api/v1/bank/loans/${encodeURIComponent(id)}/demo-reset`, {
      method: 'POST',
      token,
    });
  },

  repayLoan(token: string, id: string): Promise<BankLoan> {
    return request<BankLoan>(`/api/v1/bank/loans/${encodeURIComponent(id)}/repay`, {
      method: 'POST',
      token,
    });
  },

  register(nickname: string, password: string): Promise<AuthResponse> {
    return request<AuthResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: { nickname, password, noticeAccepted: true },
    });
  },

  login(nickname: string, password: string): Promise<AuthResponse> {
    return request<AuthResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: { nickname, password },
    });
  },

  me(token: string): Promise<MeResponse> {
    return request<MeResponse>('/api/v1/auth/me', { method: 'GET', token });
  },

  walletHistory(token: string, offset = 0): Promise<WalletHistoryEntry[]> {
    return request<WalletHistoryEntry[]>(`/api/v1/wallet/history?offset=${offset}`, {
      method: 'GET',
      token,
      cache: 'no-store',
    });
  },

  wallet(token: string): Promise<WalletSnapshot> {
    return request<WalletSnapshot>('/api/v1/wallet', {
      method: 'GET',
      token,
      cache: 'no-store',
    });
  },

  logout(token: string): Promise<void> {
    return request<void>('/api/v1/auth/logout', { method: 'POST', token });
  },

  startGuessRound(token: string): Promise<GuessRound> {
    return request<GuessRound>('/api/v1/guess-rounds', { method: 'POST', token });
  },

  submitGuessAnswer(
    token: string,
    roundId: string,
    answer: string,
  ): Promise<GuessSubmissionResult> {
    return request<GuessSubmissionResult>(
      `/api/v1/guess-rounds/${encodeURIComponent(roundId)}/answers`,
      {
        method: 'POST',
        token,
        body: { answer },
      },
    );
  },

  activeSlopDuel(token: string): Promise<SlopDuel | null> {
    return request<SlopDuel | null>('/api/v1/duels/active', {
      method: 'GET',
      token,
      cache: 'no-store',
    }).then((duel) => duel ?? null);
  },

  openSlopDuels(token: string): Promise<SlopDuelSummary[]> {
    return request<SlopDuelSummary[]>('/api/v1/duels/open', {
      method: 'GET',
      token,
      cache: 'no-store',
    });
  },

  joinSlopDuelQueue(token: string): Promise<SlopDuel> {
    return request<SlopDuel>('/api/v1/duels/queue', { method: 'POST', token });
  },

  cancelSlopDuelQueue(token: string): Promise<SlopDuel> {
    return request<SlopDuel>('/api/v1/duels/queue/cancel', { method: 'POST', token });
  },

  slopDuel(token: string, duelId: string): Promise<SlopDuel> {
    return request<SlopDuel>(`/api/v1/duels/${encodeURIComponent(duelId)}`, {
      method: 'GET',
      token,
      cache: 'no-store',
    });
  },

  submitSlopDuelAnswer(token: string, duelId: string, answer: string): Promise<SlopDuel> {
    return request<SlopDuel>(`/api/v1/duels/${encodeURIComponent(duelId)}/answers`, {
      method: 'POST',
      token,
      body: { answer },
    });
  },

  voteSlopDuel(token: string, duelId: string, side: 'A' | 'B'): Promise<SlopDuel> {
    return request<SlopDuel>(`/api/v1/duels/${encodeURIComponent(duelId)}/votes`, {
      method: 'POST',
      token,
      body: { side },
    });
  },
};
