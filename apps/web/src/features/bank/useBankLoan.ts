import { useCallback, useEffect, useState } from 'react';
import { dyahanApi, type BankLoan } from '../../api/dyahanApi';
import { session } from '../../auth/session';

export function useBankLoan() {
  const [loan, setLoan] = useState<BankLoan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    const token = session.getToken();
    setLoading(true);
    setError('');
    try {
      if (!token) throw new Error('Войдите в аккаунт, чтобы открыть ДяханБанк.');
      setLoan(await dyahanApi.activeLoan(token));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить кредит.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { loan, loading, error, refresh };
}
