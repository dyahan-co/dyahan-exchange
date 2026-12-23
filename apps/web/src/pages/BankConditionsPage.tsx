import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Shell } from '../app/Shell';
import { useBankLoan } from '../features/bank/useBankLoan';
import { dyahanApi } from '../api/dyahanApi';
import { session } from '../auth/session';
import { useWalletSnapshot } from '../features/bank/useWalletSnapshot';
import './bank-pages.css';

function formatKum(value: number) {
  return `${value.toLocaleString('ru-RU')} КУМ`;
}

export function BankConditionsPage() {
  const navigate = useNavigate();
  const { wallet, loading, error, refresh } = useWalletSnapshot();
  const [accepted, setAccepted] = useState(false);
  const [starting, setStarting] = useState(false);
  const {
    loan: activeLoan,
    loading: loanLoading,
    error: loanError,
    refresh: refreshLoan,
  } = useBankLoan();
  const key = useRef<string | null>(null);
  const [actionError, setActionError] = useState('');
  const eligible = Boolean(wallet && wallet.available === 0 && wallet.held === 0 && !activeLoan);

  async function takeLoan() {
    const token = session.getToken();
    if (!accepted || !eligible || starting || !token) return;
    setStarting(true);
    setActionError('');
    key.current ??= Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) =>
      v.toString(16).padStart(2, '0'),
    )
      .join('')
      .replace(/^(........)(....)(....)(....)(............)$/, '$1-$2-$3-$4-$5');
    try {
      await dyahanApi.issueLoan(token, key.current);
      navigate('/bank/active');
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Не удалось выдать кредит.');
      void refresh();
      void refreshLoan();
    } finally {
      setStarting(false);
    }
  }

  return (
    <Shell>
      <main className="feature-page bank-page">
        <div className="bank-topline">
          <p className="feature-breadcrumb">
            БАНК <span>/</span> УСЛОВИЯ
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

        {(error || loanError || actionError) && (
          <div className="bank-alert" role="alert">
            <span>{error || loanError || actionError}</span>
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

        {activeLoan && (
          <div className="bank-alert" role="status">
            У вас уже есть непогашенный кредит.
            <Link to="/bank/active">Открыть кредит →</Link>
          </div>
        )}

        <div className="bank-layout">
          <section className="bank-offer-card" aria-labelledby="bank-offer-title">
            <p className="bank-card-eyebrow">ПОД ЧЕСТНОЕ СЛОВО</p>
            <h2 id="bank-offer-title">
              10 <span>КУМ</span>
            </h2>
            <p className="bank-offer-subtitle">
              24 реальных часа <i>·</i> 0% годовых
            </p>

            <div className="bank-terms-table">
              <div>
                <span>Получаете</span>
                <strong>10 КУМ</strong>
              </div>
              <div>
                <span>Возвращаете</span>
                <strong>10 КУМ</strong>
              </div>
              <div>
                <span>Комиссия</span>
                <strong>0 КУМ</strong>
              </div>
            </div>

            <div className="bank-eligibility" aria-live="polite">
              <p className={wallet?.available === 0 ? 'condition-met' : 'condition-unmet'}>
                <span aria-hidden="true">{wallet?.available === 0 ? '✓' : '•'}</span>
                {wallet
                  ? `Доступно ${formatKum(wallet.available)} · для выдачи нужен ноль`
                  : 'Проверяем доступный баланс…'}
              </p>
              <p className={wallet?.held === 0 ? 'condition-met' : 'condition-unmet'}>
                <span aria-hidden="true">{wallet?.held === 0 ? '✓' : '•'}</span>
                {wallet
                  ? `В резерве ${formatKum(wallet.held)} · для выдачи нужен ноль`
                  : 'Проверяем резервы…'}
              </p>
              <p className={!activeLoan ? 'condition-met' : 'condition-unmet'}>
                <span aria-hidden="true">{!activeLoan ? '✓' : '•'}</span>
                {activeLoan ? 'Сначала погасите активный кредит' : 'Нет активного кредита'}
              </p>
            </div>

            <label className="bank-consent">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(event) => setAccepted(event.target.checked)}
                disabled={loading || Boolean(error) || Boolean(activeLoan)}
              />
              <span>Я прочитал условия и понимаю последствия.</span>
            </label>

            <button
              className="bank-action"
              type="button"
              onClick={takeLoan}
              disabled={
                !accepted || !eligible || loading || loanLoading || Boolean(loanError) || starting
              }
            >
              {starting ? 'Открываем кредит…' : 'Взять 10 КУМ'}
            </button>
            <p className="bank-prototype-note">
              Кредит поступит на ваш баланс КУМ. Верните 10 КУМ в течение 24 часов.
            </p>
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
                Статус SCAM и попадание на <Link to="/bank/board">доску позора</Link>.
              </p>
            </section>
            <section>
              <h3>Что останется доступно</h3>
              <p>Вход, история и публичные разделы.</p>
            </section>
            <strong className="bank-warning">Закрытие вкладки не останавливает срок.</strong>
          </aside>
        </div>
      </main>
    </Shell>
  );
}

export default BankConditionsPage;
