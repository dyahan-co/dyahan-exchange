import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Shell } from '../app/Shell';
import { dyahanApi } from '../api/dyahanApi';
import './bank-board.css';

function elapsedLabel(dueAt: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - new Date(dueAt).getTime()) / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  return `${days} д · ${hours} ч · ${minutes % 60} мин`;
}

export function BankBoardPage() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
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
      <main className="feature-page shame-page">
        <p className="shame-breadcrumb">Сообщество / Должники</p>
        <h1>Сообщество</h1>
        <div className="shame-layout">
          <aside className="shame-nav" aria-label="Разделы банка">
            <Link to="/bank">ДяханБанк</Link>
            <Link to="/bank/board" aria-current="page">
              Доска позора
            </Link>
          </aside>
          <section className="shame-board" aria-labelledby="shame-title">
            <header className="shame-heading">
              <h2 id="shame-title">Доска позора</h2>
              <p>Кредит взяли. Слово не сдержали.</p>
            </header>
            {error && <p role="alert">{error}</p>}
            {!entries && error ? null : !entries ? (
              <p role="status">Загрузка…</p>
            ) : entries.length === 0 ? (
              <p className="shame-empty">Просроченных кредитов нет.</p>
            ) : (
              <div className="shame-grid">
                {entries.map((entry, index) => (
                  <article
                    className="shame-poster"
                    key={`${entry.nickname}-${entry.dueAt}-${index}`}
                  >
                    <div className="shame-paper-content">
                      <p className="shame-wanted">WANTED</p>
                      <p className="shame-label">Должник</p>
                      <h3>{entry.nickname}</h3>
                      <div className="shame-rule" />
                      <p className="shame-amount">10 КУМ</p>
                      <p className="shame-description">Не вернул ДяханБанку</p>
                      <span className="shame-stamp">SCAM</span>
                      <p className="shame-duration">Просрочка · {elapsedLabel(entry.dueAt, now)}</p>
                    </div>
                  </article>
                ))}
              </div>
            )}
            {more && (
              <button type="button" disabled={loadingMore} onClick={() => void loadMore()}>
                Загрузить ещё
              </button>
            )}
            <footer className="shame-footer">
              Только игровые ники. Никаких фамилий, телефонов и реальных реквизитов. SCAM
              ограничивает действия, но не удаляет аккаунт и историю.
            </footer>
          </section>
        </div>
      </main>
    </Shell>
  );
}

export default BankBoardPage;
