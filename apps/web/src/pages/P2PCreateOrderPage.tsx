import { useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { Shell } from '../app/Shell';
import { MiniBalance } from '../components/MiniBalance';
import { session } from '../auth/session';
import { refreshP2PBalance } from '../features/p2p/balance';
import { P2PApiError, p2pApi, type P2PSide } from '../features/p2p/api';
import { decimalCents, formatCents } from '../features/p2p/format';
import type { AppStore } from '../store';
import './feature-pages.css';

export default function P2PCreateOrderPage() {
  const navigate = useNavigate();
  const dispatch = useDispatch<AppStore['dispatch']>();
  const [tabIndex, setTabIndex] = useState(0);
  const [quantity, setQuantity] = useState('10');
  const [price, setPrice] = useState('42,00');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestKey = useRef<string | null>(null);

  const parsedQuantity = /^\d+$/.test(quantity) ? Number(quantity) : 0;
  const qtyNum = Number.isSafeInteger(parsedQuantity) ? parsedQuantity : 0;
  const priceCents = decimalCents(price) ?? 0;
  const total = formatCents(BigInt(qtyNum) * BigInt(priceCents));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session.getToken()) {
      navigate('/login', { state: { from: '/p2p/create' } });
      return;
    }

    if (!Number.isInteger(qtyNum) || qtyNum < 1 || qtyNum > 1_000_000) {
      setError('Количество должно быть целым числом от 1 до 1 000 000 КУМ.');
      return;
    }
    if (priceCents < 1 || priceCents > 999_999_999_999) {
      setError('Укажите цену от 0,01 до 9 999 999 999,99 дР с точностью до копейки.');
      return;
    }

    setSubmitting(true);
    setError(null);
    requestKey.current ??= crypto.randomUUID();

    try {
      const side: P2PSide = tabIndex === 0 ? 'SELL_KUM' : 'BUY_KUM';
      await p2pApi.createOrder(
        {
          side,
          quantityKum: qtyNum,
          priceDrub: priceCents / 100,
          comment: comment.trim() || null,
        },
        requestKey.current,
      );
      requestKey.current = null;
      let notice = 'Заявка опубликована.';
      try {
        await refreshP2PBalance(dispatch);
      } catch (balanceError) {
        const detail = balanceError instanceof Error ? balanceError.message : 'ошибка сервера.';
        notice += ` Не удалось обновить баланс: ${detail}`;
      }
      navigate('/p2p', { state: { notice } });
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Не удалось создать заявку. Попробуйте ещё раз.',
      );

      if (
        requestError instanceof P2PApiError &&
        requestError.status >= 400 &&
        requestError.status < 500
      ) {
        requestKey.current = null;
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Shell>
      <main className="feature-page p2p-page">
        <div className="crumb-row">
          <span>Торговля / P2P / Создание заявки</span>
          <span>{session.getToken() ? <MiniBalance /> : 'Гостевой доступ'}</span>
        </div>

        <div className="p2p-heading">
          <div>
            <p className="feature-eyebrow">НОВАЯ СДЕЛКА</p>
            <h1>Создать заявку</h1>
            <p className="feature-lead">Укажите условия обмена и проверьте сумму сделки.</p>
          </div>
        </div>

        <div className="p2p-create-layout">
          <section className="p2p-create-form-panel" aria-label="Условия заявки">
            <div className="p2p-tabs" role="group" aria-label="Тип заявки">
              <button
                type="button"
                className={tabIndex === 0 ? 'selected' : ''}
                aria-pressed={tabIndex === 0}
                onClick={() => setTabIndex(0)}
              >
                Продать КУМ
              </button>
              <button
                type="button"
                className={tabIndex === 1 ? 'selected' : ''}
                aria-pressed={tabIndex === 1}
                onClick={() => setTabIndex(1)}
              >
                Купить КУМ
              </button>
            </div>

            <form className="p2p-order-form" onSubmit={submit}>
              <label>
                Количество КУМ
                <input
                  inputMode="numeric"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  aria-describedby="p2p-order-limits"
                  required
                />
              </label>
              <label>
                Цена за 1 КУМ, дР
                <input
                  inputMode="decimal"
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                  required
                />
              </label>
              <label>
                Комментарий к заявке (необязательно)
                <textarea
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  maxLength={500}
                  rows={4}
                  aria-describedby="p2p-order-comment-limit"
                />
              </label>
              <p id="p2p-order-comment-limit" className="p2p-summary-note">
                До 500 символов. Комментарий увидят другие участники рынка.
              </p>
              <p id="p2p-order-limits" className="p2p-summary-note">
                Заявка действует 24 часа.
              </p>
              {error && (
                <p className="form-message" role="alert">
                  {error}
                </p>
              )}
              <button className="feature-button primary" type="submit" disabled={submitting}>
                {submitting ? 'Публикуем…' : 'Опубликовать заявку'}{' '}
                {!submitting && <span aria-hidden="true">↗</span>}
              </button>
            </form>
          </section>

          <aside className="p2p-summary" aria-labelledby="p2p-summary-title">
            <p className="feature-eyebrow">ПРОВЕРЬТЕ ПЕРЕД ПУБЛИКАЦИЕЙ</p>
            <h2 id="p2p-summary-title">Итого</h2>
            <strong className="p2p-total">
              {total} <small>дР</small>
            </strong>

            <div className="p2p-summary-row">
              <span>В резерве до сделки</span>
              <strong>{qtyNum.toLocaleString('ru-RU')} КУМ</strong>
            </div>
            <div className="p2p-summary-row">
              <span>Срок заявки</span>
              <strong>24 часа</strong>
            </div>

            <p className="p2p-summary-note">
              Резерв нельзя потратить в игре. После отмены он снова доступен.
            </p>
            <Link className="feature-button secondary" to="/p2p">
              Отменить
            </Link>
          </aside>
        </div>
      </main>
    </Shell>
  );
}
