import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { InterfaceStatePage } from './InterfaceStatePage';
import { Shell } from '../app/Shell';
import { useBankLoan } from '../features/bank/useBankLoan';
import { dyahanApi } from '../api/dyahanApi';
import { session } from '../auth/session';
import { useWalletSnapshot } from '../features/bank/useWalletSnapshot';
import './bank-pages.css';

function formatKum(value: number) {
  return `${value.toLocaleString('ru-RU')} КУМ`;
}

function formatTime(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return `${hours} ч ${String(minutes).padStart(2, '0')} мин ${String(remainder).padStart(2, '0')} сек`;
}

export function BankActiveLoanPage() {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const { wallet, loading, error, refresh } = useWalletSnapshot();
  const { loan, loading: loanLoading, error: loanError, refresh: refreshLoan } = useBankLoan();
  const [now, setNow] = useState(Date.now());
  const [repaying, setRepaying] = useState(false);
  const [message, setMessage] = useState('');
  const remaining = loan ? new Date(loan.dueAt).getTime() - now : 0;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function repay() {
    const token = session.getToken();
    if (!loan || repaying || !token) return;
    setRepaying(true);
    setMessage('');
    try {
      await dyahanApi.repayLoan(token, loan.id);
      await refresh();
      navigate('/bank');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Не удалось погасить кредит.');
    } finally {
      setRepaying(false);
    }
  }

  async function resetDemo() {
    const token = session.getToken();
    if (!loan || !token || repaying) return;
    setRepaying(true);
    setMessage('');
    try {
      await dyahanApi.resetDemoLoan(token, loan.id);
      navigate('/bank');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Не удалось сбросить кредит.');
    } finally {
      setRepaying(false);
    }
  }

  if (!loanLoading && !loanError && loan && remaining <= 0 && !search.has('details')) {
    return <InterfaceStatePage state="overdue" />;
  }

  return (
    <Shell>
      <main className="feature-page bank-page">
        <div className="bank-topline">
          <p className="feature-breadcrumb">
            БАНК <span>/</span> АКТИВНЫЙ КРЕДИТ
          </p>
          <div className="bank-wallet-chip" aria-label="Доступный баланс">
            {loading
              ? 'Загружаем баланс…'
              : wallet
                ? `${formatKum(wallet.available)} · в резерве ${wallet.held}`
                : 'Баланс недоступен'}
          </div>
        </div>

        <div className="bank-title-row">
          <div>
            <p className="feature-eyebrow">ДЯХАН EXCHANGE · БАНК</p>
            <h1>ДяханБанк</h1>
          </div>
          <span className="bank-demo-tag">КУМ</span>
        </div>

        {(error || loanError) && (
          <div className="bank-alert" role="alert">
            <span>{error || loanError}</span>
            <button
              type="button"
              onClick={() => {
                void refresh();
                void refreshLoan();
              }}
            >
              Повторить
            </button>
          </div>
        )}

        {loanLoading ? (
          <p>Загружаем кредит…</p>
        ) : loanError ? null : !loan ? (
          <section className="bank-empty-state">
            <span className="bank-empty-icon" aria-hidden="true">
              —
            </span>
            <h2>Активного кредита нет</h2>
            <p>Когда появится кредит, здесь будут сумма, срок и кнопка погашения.</p>
            <Link className="bank-action bank-action-link" to="/bank">
              Посмотреть условия
            </Link>
          </section>
        ) : (
          <div className="bank-layout">
            <section className="bank-offer-card bank-loan-card" aria-labelledby="active-loan-title">
              <p className="bank-card-eyebrow">КРЕДИТ #{loan.id}</p>
              <h2 id="active-loan-title">
                {loan.amount} <span>КУМ</span>
              </h2>
              <p className={`bank-countdown ${remaining <= 0 ? 'overdue' : ''}`} aria-live="polite">
                {remaining > 0 ? `До возврата: ${formatTime(remaining)}` : 'Срок возврата истёк'}
              </p>

              <div className="bank-terms-table">
                <div>
                  <span>Получили</span>
                  <strong>{formatKum(loan.amount)}</strong>
                </div>
                <div>
                  <span>Возвращаете</span>
                  <strong>{formatKum(loan.amount)}</strong>
                </div>
                <div>
                  <span>Доступный баланс</span>
                  <strong>{formatKum(wallet?.available ?? 0)}</strong>
                </div>
              </div>

              <p className="bank-repay-note">
                При погашении 10 КУМ будут списаны с доступного баланса.
              </p>
              <button className="bank-action" type="button" onClick={repay} disabled={repaying}>
                {repaying ? 'Погашаем кредит…' : 'Погасить кредит'}
              </button>
              {loan.demoResetAvailable && (
                <button
                  type="button"
                  className="bank-action"
                  disabled={repaying}
                  onClick={() => void resetDemo()}
                >
                  Сбросить долг в демо
                </button>
              )}
              {message && (
                <p className="bank-alert" role="alert">
                  {message}
                </p>
              )}
            </section>

            <aside className="bank-info" aria-labelledby="bank-info-title">
              <p className="feature-eyebrow">ПРАВИЛА СЕРВИСА</p>
              <h2 id="bank-info-title">Что нужно знать</h2>
              <section>
                <h3>Условия выдачи</h3>
                <p>Ноль доступных КУМ. Нет действующего долга и средств в резерве.</p>
              </section>
              <section>
                <h3>При просрочке</h3>
                <p>
                  Статус SCAM и попадание на <Link to="/shameboard">доску позора</Link>.
                </p>
              </section>
              <section>
                <h3>Что останется доступно</h3>
                <p>Вход, история и публичные разделы.</p>
              </section>
              <strong className="bank-warning">Закрытие вкладки не останавливает срок.</strong>
            </aside>
          </div>
        )}
      </main>
    </Shell>
  );
}

export default BankActiveLoanPage;
