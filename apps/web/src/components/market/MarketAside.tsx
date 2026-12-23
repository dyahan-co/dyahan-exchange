import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import {
  useWalletHistory,
  historyAmount,
  historyDate,
  historyLabel,
} from '../../features/history/useWalletHistory';
import { MarketEvents } from './MarketEvents';

export function MarketAside({ player = false }: { player?: boolean }) {
  const [history, setHistory] = useState(false);
  const { available, reserved, availableDr } = useSelector((state: RootState) => state.balance);
  const { entries, loading, error, refresh } = useWalletHistory(player && history);
  return (
    <aside className={`guest-card ${player ? 'player-balance' : ''}`}>
      {player ? (
        <>
          <h2>Ваш баланс</h2>
          <strong>{available.toLocaleString('ru-RU')} КУМ</strong>
          <p>Доступно для игр и сделок</p>
          <div className="guest-balance">
            <span>В резерве</span>
            <b>{reserved.toLocaleString('ru-RU')} КУМ</b>
            <span>Рубли</span>
            <b>{availableDr.toLocaleString('ru-RU')} д₽</b>
          </div>
          <button
            className="button history-button full"
            type="button"
            aria-expanded={history}
            onClick={() => setHistory((v) => !v)}
          >
            ▤ История операций
          </button>
          {history && (
            <div className="history-panel">
              {loading ? (
                <p role="status">Загрузка…</p>
              ) : error ? (
                <p role="alert">
                  {error}{' '}
                  <button type="button" onClick={() => void refresh()}>
                    Повторить
                  </button>
                </p>
              ) : entries.length ? (
                entries.slice(0, 5).map((entry) => (
                  <div key={`${entry.id}-${entry.currency}`}>
                    <span className="history-type reward" aria-hidden="true">
                      ↗
                    </span>
                    <b>{historyLabel(entry.type)}</b>
                    <small>{historyDate(entry.createdAt)}</small>
                    <strong>{historyAmount(entry)}</strong>
                  </div>
                ))
              ) : (
                <p>Операций пока нет.</p>
              )}
              <Link to="/profile">Вся история →</Link>
            </div>
          )}
        </>
      ) : (
        <>
          <h2>Попробовать бесплатно</h2>
          <strong>Начните с угадайки</strong>
          <p>Один верный ответ — один КУМ.</p>
          <div className="guest-balance">
            <span>В резерве</span>
            <b>—</b>
            <span>Рубли</span>
            <b>—</b>
          </div>
          <Link to="/register" className="button primary full">
            Создать аккаунт
          </Link>
        </>
      )}
      <MarketEvents player={player} />
    </aside>
  );
}
