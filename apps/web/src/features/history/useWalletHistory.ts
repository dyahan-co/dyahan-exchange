import { useCallback, useEffect, useState } from 'react';
import { dyahanApi, type WalletHistoryEntry } from '../../api/dyahanApi';
import { session } from '../../auth/session';

export function useWalletHistory(enabled = true) {
  const [entries, setEntries] = useState<WalletHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const refresh = useCallback(async () => {
    const token = session.getToken();
    if (!token || !enabled) return;
    setLoading(true);
    setError('');
    try {
      const page = await dyahanApi.walletHistory(token);
      setEntries(page);
      setHasMore(page.length === 100);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить историю.');
    } finally {
      setLoading(false);
    }
  }, [enabled]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  async function loadMore() {
    const token = session.getToken();
    if (!token || loading || !hasMore) return;
    setLoading(true);
    setError('');
    try {
      const page = await dyahanApi.walletHistory(token, entries.length);
      setEntries((previous) => [...previous, ...page]);
      setHasMore(page.length === 100);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить историю.');
    } finally {
      setLoading(false);
    }
  }
  return { entries, loading, error, refresh, hasMore, loadMore };
}

export function historyCategory(type: string): 'games' | 'p2p' | 'credit' | 'other' {
  if (/^(GUESS|ROULETTE|DUEL)/.test(type)) return 'games';
  if (/^P2P/.test(type)) return 'p2p';
  if (/^LOAN/.test(type)) return 'credit';
  return 'other';
}

const labels: Record<string, string> = {
  REGISTRATION_BONUS: 'Стартовый баланс',
  DEMO_RUB_BONUS: 'Стартовый баланс ₽',
  GUESS_REWARD: 'Награда за угадайку',
  ROULETTE_WIN: 'Выигрыш в рулетке',
  ROULETTE_LOSS: 'Проигрыш в рулетке',
  ROULETTE_GREEN: 'Зелёная семёрка',
  DUEL_SETTLEMENT: 'Результат дуэли',
  LOAN_ISSUE: 'Выдача кредита',
  LOAN_REPAY: 'Погашение кредита',
  P2P_TRADE: 'Сделка P2P',
};

export function historyLabel(type: string) {
  return labels[type] ?? (type.startsWith('P2P') ? 'Сделка P2P' : 'Операция');
}

export function historyAmount(entry: WalletHistoryEntry) {
  const value = Number(entry.deltaMinor);
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toLocaleString('ru-RU')} ${entry.currency === 'KUM' ? 'КУМ' : 'д₽'}`;
}

export function historyDate(date: string) {
  return new Date(date).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
}
