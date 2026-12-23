import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dyahanApi, type WalletHistoryEntry } from '../../api/dyahanApi';
import { historyAmount, historyCategory, historyLabel, useWalletHistory } from './useWalletHistory';

const entry: WalletHistoryEntry = {
  id: 'one',
  type: 'LOAN_REPAY',
  currency: 'KUM',
  deltaMinor: '-10',
  createdAt: '2026-12-23T12:00:00Z',
};

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('wallet history', () => {
  it('formats and classifies signed postings', () => {
    expect(historyAmount(entry)).toBe('-10 КУМ');
    expect(historyCategory(entry.type)).toBe('credit');
    expect(historyCategory('DUEL_SETTLEMENT')).toBe('games');
    expect(historyCategory('P2P_TRADE')).toBe('p2p');
    expect(historyLabel(entry.type)).toBe('Погашение кредита');
  });

  it('loads the next page using the current offset', async () => {
    localStorage.setItem('dyahan.sessionToken', 'token');
    const api = vi
      .spyOn(dyahanApi, 'walletHistory')
      .mockResolvedValueOnce(Array.from({ length: 100 }, (_, i) => ({ ...entry, id: String(i) })))
      .mockResolvedValueOnce([entry]);
    const { result } = renderHook(() => useWalletHistory());
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    await act(async () => {
      await result.current.loadMore();
    });
    expect(api).toHaveBeenLastCalledWith('token', 100);
    expect(result.current.entries).toHaveLength(101);
    expect(result.current.hasMore).toBe(false);
  });

  it('reports server errors and retries', async () => {
    localStorage.setItem('dyahan.sessionToken', 'token');
    vi.spyOn(dyahanApi, 'walletHistory')
      .mockRejectedValueOnce(new Error('Ошибка'))
      .mockResolvedValueOnce([entry]);
    const { result } = renderHook(() => useWalletHistory());
    await waitFor(() => expect(result.current.error).toBe('Ошибка'));
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.entries).toEqual([entry]);
  });
});
