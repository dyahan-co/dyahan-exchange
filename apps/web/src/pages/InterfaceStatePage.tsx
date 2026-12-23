import { Link } from 'react-router-dom';
import { Shell } from '../app/Shell';
import scamImage from '../assets/states/scam.webp';
import offlineImage from '../assets/states/offline.webp';
import './interface-state.css';

type InterfaceState = 'overdue' | 'offline';

export function InterfaceStatePage({
  state,
  onRetry,
  retrying = false,
}: {
  state: InterfaceState;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  const overdue = state === 'overdue';
  return (
    <Shell>
      <main className="feature-page interface-state">
        <p className="feature-eyebrow">Состояние интерфейса</p>
        <h1>{overdue ? 'Кредит просрочен' : 'Соединение потеряно'}</h1>
        <section className="interface-state-body">
          <div className="interface-state-copy">
            {overdue ? <h2 className="interface-state-scam">SCAM</h2> : <h2>—</h2>}
            <p>
              {overdue
                ? 'Статус SCAM. Экономические действия недоступны.'
                : 'Показаны последние данные. Обновим баланс после подключения.'}
            </p>
            <p className="interface-state-note">
              {overdue
                ? 'Вход, история операций и публичные разделы доступны.'
                : 'Обновление страницы не создаёт повторных списаний.'}
            </p>
            {overdue ? (
              <div className="interface-state-actions">
                <Link className="bank-action bank-action-link" to="/profile">
                  Открыть профиль
                </Link>
                <Link className="interface-state-secondary" to="/bank/active?details=1">
                  Перейти к погашению
                </Link>
              </div>
            ) : (
              <button className="bank-action" type="button" onClick={onRetry} disabled={retrying}>
                {retrying ? 'Подключаемся…' : 'Повторить'}
              </button>
            )}
          </div>
          <img className="interface-state-image" src={overdue ? scamImage : offlineImage} alt="" />
        </section>
      </main>
    </Shell>
  );
}
