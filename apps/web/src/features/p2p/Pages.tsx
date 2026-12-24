import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Shell } from '../../app/Shell';
import { session } from '../../auth/session';
import { p2pApi, type Offer, type Trade } from './api';
import './p2p.css';

const money = (n: number) =>
  n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' дР';
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Не удалось выполнить запрос');
const token = () => {
  const value = session.getToken();
  if (!value) throw new Error('Войдите в аккаунт');
  return value;
};
function requestKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

const statuses: Record<string, string> = {
  ACTIVE: 'Ожидает подтверждения',
  COMPLETED: 'Завершена',
  CANCELLED: 'Отменена',
  EXPIRED: 'Истекла',
};

function Layout({
  title,
  children,
  book = false,
}: {
  title: string;
  children: ReactNode;
  book?: boolean;
}) {
  return (
    <Shell>
      <main className="feature-page p2p-screen">
        <div className="p2p-crumb">Торговля / P2P</div>
        <div className="p2p-title">
          <h1>{title}</h1>
          {book && (
            <Link className="p2p-primary" to="/p2p/create">
              Создать заявку
            </Link>
          )}
        </div>
        {!book && (
          <nav className="p2p-nav">
            <Link to="/p2p">Стакан</Link>
            <Link to="/p2p/trades">Мои сделки</Link>
          </nav>
        )}
        {children}
      </main>
    </Shell>
  );
}

function Notice({ error }: { error: string }) {
  return error ? (
    <p className="p2p-error" role="alert">
      {error}
    </p>
  ) : null;
}

export function P2pBook() {
  const navigate = useNavigate();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [filters, setFilters] = useState({ quantity: '', price: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const user = session.getUser()?.userId;

  const load = useCallback(async () => {
    try {
      setOffers(await p2pApi.offers(token()));
      setError('');
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function act(offer: Offer) {
    setBusy(true);
    setError('');
    try {
      if (offer.ownerId === user) {
        await p2pApi.cancelOffer(token(), offer.id);
        await load();
      } else {
        const trade = await p2pApi.take(token(), offer.id);
        navigate('/p2p/trades/' + trade.id);
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const rows = offers
    .filter(
      (o) =>
        o.side === (side === 'BUY' ? 'SELL' : 'BUY') &&
        (!filters.quantity || o.quantity >= Number(filters.quantity)) &&
        (!filters.price ||
          (side === 'BUY' ? o.price <= Number(filters.price) : o.price >= Number(filters.price))),
    )
    .sort((a, b) => (side === 'BUY' ? a.price - b.price : b.price - a.price));

  return (
    <Layout title="P2P-стакан" book>
      <div className="p2p-tabs">
        <button className={side === 'BUY' ? 'selected' : ''} onClick={() => setSide('BUY')}>
          Купить КУМ
        </button>
        <button className={side === 'SELL' ? 'selected' : ''} onClick={() => setSide('SELL')}>
          Продать КУМ
        </button>
      </div>
      <form
        className="p2p-filters"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters({ quantity, price });
        }}
      >
        <label>
          Количество
          <input
            placeholder="От 1 КУМ"
            type="number"
            min="1"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </label>
        <label>
          Цена за КУМ
          <input
            placeholder="Любая"
            type="number"
            min="1"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </label>
        <button>Применить</button>
        <span className="p2p-sort">Цена: по {side === 'BUY' ? 'возрастанию' : 'убыванию'} ↓</span>
      </form>
      <Notice error={error} />
      {loading ? (
        <p>Загрузка…</p>
      ) : rows.length ? (
        <div className="p2p-list">
          <div className="p2p-row p2p-head">
            <span>Контрагент</span>
            <span>Курс</span>
            <span>Объём</span>
            <span>Всего</span>
            <span />
          </div>
          {rows.map((o) => (
            <article className="p2p-row" key={o.id}>
              <strong>{o.nickname}</strong>
              <span>{money(o.price)}</span>
              <span>{o.quantity} КУМ</span>
              <span>{money(o.quantity * o.price)}</span>
              <button className="p2p-primary" disabled={busy} onClick={() => void act(o)}>
                {o.ownerId === user ? 'Отменить' : side === 'BUY' ? 'Купить' : 'Продать'}
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="p2p-panel">
          <h2>Нет подходящих заявок</h2>
          <p>Попробуйте изменить количество или убрать ограничение цены.</p>
          <button
            className="p2p-primary"
            onClick={() => {
              setQuantity('');
              setPrice('');
              setFilters({ quantity: '', price: '' });
            }}
          >
            Сбросить фильтры
          </button>
        </div>
      )}
      <div className="p2p-footer">
        <p>Заявки исполняются целиком. Только игровые расчёты, без банковских переводов.</p>
        <div className="p2p-nav">
          <Link to="/p2p/trades">Мои сделки</Link>
          <button onClick={() => void load()}>Обновить</button>
        </div>
      </div>
    </Layout>
  );
}

export function P2pCreate() {
  const navigate = useNavigate();
  const [side, setSide] = useState<'BUY' | 'SELL'>('SELL');
  const [quantity, setQuantity] = useState('10');
  const [price, setPrice] = useState('42');
  const [terms, setTerms] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const key = useRef(requestKey());
  const valid = [Number(quantity), Number(price), Number(quantity) * Number(price)].every(
    (n) => Number.isSafeInteger(n) && n > 0,
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      await p2pApi.create(token(), key.current, {
        side,
        quantity: Number(quantity),
        price: Number(price),
        terms,
      });
      navigate('/p2p');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Layout title="Новая заявка">
      <div className="p2p-tabs">
        <button className={side === 'SELL' ? 'selected' : ''} onClick={() => setSide('SELL')}>
          Продать КУМ
        </button>
        <button className={side === 'BUY' ? 'selected' : ''} onClick={() => setSide('BUY')}>
          Купить КУМ
        </button>
      </div>
      <div className="p2p-layout">
        <form className="p2p-form" onSubmit={(e) => void submit(e)}>
          <label>
            Количество КУМ
            <input
              type="number"
              min="1"
              step="1"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </label>
          <label>
            Цена за 1 КУМ, дР
            <input
              type="number"
              min="1"
              step="1"
              required
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <label>
            Условия заявки
            <textarea maxLength={500} value={terms} onChange={(e) => setTerms(e.target.value)} />
          </label>
          <Notice error={error} />
          <button className="p2p-primary" disabled={!valid || busy}>
            Опубликовать заявку
          </button>
          <Link to="/p2p">Отмена</Link>
        </form>
        <aside className="p2p-summary" aria-live="polite">
          <h2>Итого</h2>
          <strong className="p2p-total">
            {valid ? money(Number(quantity) * Number(price)) : '—'}
          </strong>
          <dl>
            <div>
              <dt>В резерве до сделки</dt>
              <dd>
                {valid
                  ? side === 'SELL'
                    ? quantity + ' КУМ'
                    : money(Number(quantity) * Number(price))
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Срок заявки</dt>
              <dd>24 часа</dd>
            </div>
          </dl>
          <p>Резерв нельзя потратить в игре.</p>
          <p>После отмены он снова доступен.</p>
        </aside>
      </div>
    </Layout>
  );
}

export function P2pTrades() {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    void p2pApi
      .trades(token())
      .then(setTrades)
      .catch((e) => setError(errorText(e)));
  }, []);
  return (
    <Layout title="Мои сделки">
      <Notice error={error} />
      {trades.length ? (
        trades.map((t) => (
          <article className="p2p-panel" key={t.id}>
            <strong>
              {t.offer.quantity} КУМ · {money(t.offer.quantity * t.offer.price)}
            </strong>
            <p>{statuses[t.status] ?? t.status}</p>
            <Link to={'/p2p/trades/' + t.id}>Открыть сделку</Link>
          </article>
        ))
      ) : (
        <p>Сделок пока нет.</p>
      )}
    </Layout>
  );
}

export function P2pTrade() {
  const { id = '' } = useParams();
  const [trade, setTrade] = useState<Trade | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () =>
      void p2pApi
        .trade(token(), id)
        .then((t) => {
          if (active) setTrade(t);
        })
        .catch((e) => {
          if (active) setError(errorText(e));
        });
    load();
    const timer = window.setInterval(load, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [id]);

  async function act(cancel: boolean) {
    setBusy(true);
    setError('');
    try {
      setTrade(await (cancel ? p2pApi.cancelTrade(token(), id) : p2pApi.confirm(token(), id)));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const maker = trade?.offer.ownerId === session.getUser()?.userId;
  return (
    <Layout title="Сделка">
      <Notice error={error} />
      {trade && (
        <div className="p2p-layout">
          <section className="p2p-panel">
            <h2>{trade.offer.quantity} КУМ</h2>
            <strong>{money(trade.offer.quantity * trade.offer.price)}</strong>
            <p>{statuses[trade.status] ?? trade.status}</p>
            <p>До завершения: {new Date(trade.expiresAt).toLocaleString('ru-RU')}</p>
            <p>Условия: {trade.offer.terms || 'Без дополнительных условий'}</p>
            <Link to={'/chat/trade/' + id}>Открыть чат сделки ↗</Link>
            <p>Автор: {trade.makerConfirmed ? 'подтвердил' : 'ожидается подтверждение'}</p>
            <p>Участник: {trade.takerConfirmed ? 'подтвердил' : 'ожидается подтверждение'}</p>
            {trade.status === 'ACTIVE' && (
              <>
                <button
                  className="p2p-primary"
                  disabled={busy || (maker ? trade.makerConfirmed : trade.takerConfirmed)}
                  onClick={() => void act(false)}
                >
                  Подтвердить обмен
                </button>
                <button disabled={busy} onClick={() => void act(true)}>
                  Отменить сделку
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </Layout>
  );
}
