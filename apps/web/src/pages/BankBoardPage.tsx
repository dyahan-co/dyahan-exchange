import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Shell } from '../app/Shell';
import { dyahanApi } from '../api/dyahanApi';
import './bank-pages.css';

export function BankBoardPage() {
  const [entries, setEntries] = useState<Array<{ nickname: string; dueAt: string }> | null>(null);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  async function loadMore() {
    if (!entries || loadingMore) return;
    setLoadingMore(true);
    setError('');
    try {
      const next = await dyahanApi.bankBoard(entries.length);
      setEntries([...entries, ...next]);
      setMore(next.length === 100);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить доску.');
    } finally {
      setLoadingMore(false);
    }
  }
  useEffect(() => {
    let mounted = true;
    dyahanApi.bankBoard().then(
      (data) => {
        if (mounted) {
          setEntries(data);
          setMore(data.length === 100);
        }
      },
      (e: unknown) => {
        if (mounted) setError(e instanceof Error ? e.message : 'Не удалось загрузить доску.');
      },
    );
    return () => {
      mounted = false;
    };
  }, []);
  return (
    <Shell>
      <main className="feature-page bank-page">
        <p className="feature-eyebrow">ДЯХАН EXCHANGE · БАНК</p>
        <h1>Доска позора</h1>
        <p>Пользователи с просроченным кредитом.</p>
        {error && <p role="alert">{error}</p>}
        {!entries && error ? null : !entries ? (
          <p>Загрузка…</p>
        ) : entries.length === 0 ? (
          <p>Просроченных кредитов нет.</p>
        ) : (
          <ul>
            {entries.map((entry) => (
              <li key={entry.nickname}>
                {entry.nickname} · SCAM · с {new Date(entry.dueAt).toLocaleString('ru-RU')}
              </li>
            ))}
          </ul>
        )}
        {more && (
          <button type="button" disabled={loadingMore} onClick={() => void loadMore()}>
            Загрузить ещё
          </button>
        )}
        <Link to="/bank">Условия банка</Link>
      </main>
    </Shell>
  );
}

export default BankBoardPage;
