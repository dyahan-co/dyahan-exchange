import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { Shell } from '../app/Shell';
import { MiniBalance } from '../components/MiniBalance';
import { session } from '../auth/session';
import { refreshP2PBalance } from '../features/p2p/balance';
import { P2PApiError, p2pApi, type P2POrder, type P2PSide } from '../features/p2p/api';
import { decimalCents, formatCents, orderPriceCents } from '../features/p2p/format';
import type { AppStore } from '../store';
import './feature-pages.css';

export default function P2POrderBookPage() {
  const dispatch = useDispatch<AppStore['dispatch']>();
  const location = useLocation();
  const navigate = useNavigate();
  const [tabIndex, setTabIndex] = useState(0);
  const [quantity, setQuantity] = useState('1');
  const [price, setPrice] = useState('');
  const [filters, setFilters] = useState({
    minQuantityKum: 1,
    maxPriceDrub: undefined as number | undefined,
  });
  const [orders, setOrders] = useState<P2POrder[]>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(
    (location.state as { notice?: string } | null)?.notice ?? null,
  );
  const [pendingOrder, setPendingOrder] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const takeKeys = useRef(new Map<string, string>());
  const userId = session.getUser()?.userId;
  const viewingBuyOrders = tabIndex === 0;
  const orderSide: P2PSide = viewingBuyOrders ? 'SELL_KUM' : 'BUY_KUM';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void p2pApi
      .listOrders({ side: orderSide, ...filters, page: pageIndex })
      .then((result) => {
        if (active) {
          setOrders((current) => (pageIndex === 0 ? result.items : [...current, ...result.items]));
          setTotalPages(result.totalPages);
        }
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(
            requestError instanceof Error ? requestError.message : 'Не удалось загрузить заявки.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [orderSide, filters, pageIndex, reload]);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const minQuantity = quantity.trim() === '' ? 1 : Number(quantity);
    const maxPriceCents = price.trim() === '' ? null : decimalCents(price);

    if (!Number.isInteger(minQuantity) || minQuantity < 1 || minQuantity > 1_000_000) {
      setError('Минимальное количество должно быть целым числом от 1 до 1 000 000 КУМ.');
      return;
    }
    if (price.trim() !== '' && (maxPriceCents === null || maxPriceCents < 1)) {
      setError('Укажите максимальную цену с точностью до двух знаков после запятой.');
      return;
    }

    setPageIndex(0);
    setFilters({
      minQuantityKum: minQuantity,
      maxPriceDrub: maxPriceCents === null ? undefined : maxPriceCents / 100,
    });
  }

  async function trade(order: P2POrder) {
    if (!session.getToken()) {
      navigate('/login', { state: { from: '/p2p' } });
      return;
    }

    setPendingOrder(order.orderId);
    setError(null);
    const key = takeKeys.current.get(order.orderId) ?? crypto.randomUUID();
    takeKeys.current.set(order.orderId, key);

    try {
      await p2pApi.takeOrder(order.orderId, key);
      takeKeys.current.delete(order.orderId);
      setNotice('Сделка заключена.');
      try {
        await refreshP2PBalance(dispatch);
      } catch (balanceError) {
        const detail = balanceError instanceof Error ? balanceError.message : 'ошибка сервера.';
        setNotice(`Сделка заключена. Не удалось обновить баланс: ${detail}`);
      }
      setReload((value) => value + 1);
      setPageIndex(0);
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Не удалось заключить сделку.',
      );
      if (
        requestError instanceof P2PApiError &&
        requestError.status >= 400 &&
        requestError.status < 500
      ) {
        takeKeys.current.delete(order.orderId);
      }
    } finally {
      setPendingOrder(null);
    }
  }

  async function cancel(order: P2POrder) {
    setPendingOrder(order.orderId);
    setError(null);

    try {
      await p2pApi.cancelOrder(order.orderId);
      setNotice('Заявка отменена.');
      try {
        await refreshP2PBalance(dispatch);
      } catch (balanceError) {
        const detail = balanceError instanceof Error ? balanceError.message : 'ошибка сервера.';
        setNotice(`Заявка отменена. Не удалось обновить баланс: ${detail}`);
      }
      setReload((value) => value + 1);
      setPageIndex(0);
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Не удалось отменить заявку.',
      );
    } finally {
      setPendingOrder(null);
    }
  }

  return (
    <Shell>
      <main className="feature-page p2p-page">
        <div className="crumb-row">
          <span>Торговля / P2P</span>
          <span>{session.getToken() ? <MiniBalance /> : 'Гостевой доступ'}</span>
        </div>

        <div className="p2p-heading">
          <div>
            <p className="feature-eyebrow">ОТКРЫТЫЙ РЫНОК</p>
            <h1>Стакан P2P</h1>
            <p className="feature-lead">Заявки игроков на обмен игровых КУМ и дР.</p>
          </div>
          <Link className="feature-button primary" to="/p2p/create">
            Создать заявку <span aria-hidden="true">↗</span>
          </Link>
        </div>

        <div className="p2p-tabs" role="group" aria-label="Направление сделки">
          <button
            type="button"
            className={tabIndex === 0 ? 'selected' : ''}
            aria-pressed={tabIndex === 0}
            onClick={() => {
              setTabIndex(0);
              setPageIndex(0);
            }}
          >
            Купить КУМ
          </button>
          <button
            type="button"
            className={tabIndex === 1 ? 'selected' : ''}
            aria-pressed={tabIndex === 1}
            onClick={() => {
              setTabIndex(1);
              setPageIndex(0);
            }}
          >
            Продать КУМ
          </button>
        </div>

        <form className="p2p-filters" onSubmit={applyFilters}>
          <label>
            Количество
            <input
              inputMode="numeric"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </label>
          <label>
            Макс. цена за КУМ
            <input
              inputMode="decimal"
              placeholder="Любая"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
          </label>
          <button className="feature-button secondary" type="submit">
            Применить фильтры
          </button>
          <p className="p2p-sort">
            Цена: {viewingBuyOrders ? 'по возрастанию ↑' : 'по убыванию ↓'}
          </p>
        </form>

        {notice && (
          <p className="feature-note" role="status">
            {notice}
          </p>
        )}
        {error && (
          <p className="form-message" role="alert">
            {error}
          </p>
        )}
        <section className="p2p-orders" aria-label="Список заявок">
          <div className="p2p-order-head" aria-hidden="true">
            <span>КОНТРАГЕНТ</span>
            <span>КУРС</span>
            <span>ОБЪЁМ</span>
            <span>ВСЕГО</span>
          </div>
          {loading && <p role="status">Загружаем заявки…</p>}
          {!loading && !error && orders.length === 0 && (
            <p role="status">Подходящих заявок пока нет.</p>
          )}
          {orders.map((order) => {
            const ownOrder = userId !== undefined && order.ownerId === userId;
            const priceCents = orderPriceCents(order.priceDrub);
            const totalCents = BigInt(order.quantityKum) * priceCents;
            const isPending = pendingOrder === order.orderId;

            return (
              <article className="p2p-order-row" key={order.orderId}>
                <div className="p2p-counterparty">
                  <strong>{order.ownerNickname}</strong>
                  <small>
                    {order.quantityKum.toLocaleString('ru-RU')} КУМ · до{' '}
                    {new Date(order.expiresAt).toLocaleString('ru-RU')}
                  </small>
                  {order.comment && <p className="p2p-order-comment">{order.comment}</p>}
                </div>
                <strong className="p2p-rate">{formatCents(priceCents)} дР</strong>
                <span className="p2p-volume">{order.quantityKum.toLocaleString('ru-RU')} КУМ</span>
                <div className="p2p-order-total">
                  <strong>{formatCents(totalCents)} дР</strong>
                  {ownOrder ? (
                    <button
                      className="feature-button primary"
                      type="button"
                      disabled={isPending}
                      onClick={() => void cancel(order)}
                    >
                      {isPending ? 'Отменяем…' : 'Отменить'}
                    </button>
                  ) : (
                    <button
                      className="feature-button primary"
                      type="button"
                      disabled={isPending || loading}
                      onClick={() => void trade(order)}
                    >
                      {isPending
                        ? 'Заключаем…'
                        : session.getToken()
                          ? viewingBuyOrders
                            ? 'Купить'
                            : 'Продать'
                          : 'Войти и торговать'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
        {pageIndex + 1 < totalPages && (
          <button
            className="feature-button secondary"
            type="button"
            disabled={loading}
            onClick={() => setPageIndex((value) => value + 1)}
          >
            {loading ? 'Загружаем…' : 'Показать ещё'}
          </button>
        )}

        <p className="feature-note">
          Заявки исполняются целиком. Только игровые расчёты, без банковских переводов.
        </p>
      </main>
    </Shell>
  );
}
