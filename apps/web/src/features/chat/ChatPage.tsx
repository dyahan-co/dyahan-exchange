import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Shell } from '../../app/Shell';
import { session } from '../../auth/session';
import { chatApi, type Message, type Thread } from './api';
import './chat.css';

const POLL_DELAY = 3000;
const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Чат временно недоступен';
}

function mergeMessages(a: Message[], b: Message[]) {
  return [...new Map([...a, ...b].map((message) => [message.id, message])).values()].sort(
    (x, y) => {
      return x.id.length - y.id.length || x.id.localeCompare(y.id);
    },
  );
}

function usePoll(load: (signal: AbortSignal) => Promise<void>, delay: number) {
  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    async function tick() {
      await load(controller.signal);
      if (!controller.signal.aborted) timer = window.setTimeout(() => void tick(), delay);
    }
    void tick();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [load, delay]);
}

function Conversation({ thread, onSent }: { thread: Thread; onSent: (thread: Thread) => void }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [olderCursor, setOlderCursor] = useState<string>();
  const [draft, setDraft] = useState('');
  const [pollError, setPollError] = useState('');
  const [actionError, setActionError] = useState('');
  const [sending, setSending] = useState(false);
  const [paging, setPaging] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const retry = useRef<{ body: string; clientId: string }>();
  const first = useRef(true);
  const latestPolled = useRef<string>();
  const historyRegion = useRef<HTMLDivElement>(null);
  const me = session.getUser()?.userId;

  const refresh = useCallback(
    async (signal: AbortSignal) => {
      try {
        const after = latestPolled.current;
        const page = await chatApi.history(thread.id, after ? { after } : undefined, signal);
        if (signal.aborted) return;
        setMessages((current) => mergeMessages(current, page.messages));
        if (first.current) {
          first.current = false;
          setOlderCursor(page.hasMore ? page.messages[0]?.id : undefined);
        }
        latestPolled.current = page.messages.at(-1)?.id ?? after;
        setLoaded(true);
        setPollError('');
      } catch (error) {
        if (!signal.aborted) setPollError(errorText(error));
      }
    },
    [thread.id],
  );
  usePoll(refresh, POLL_DELAY);

  const latestMessageId = messages.at(-1)?.id;

  useEffect(() => {
    const region = historyRegion.current;
    if (region) region.scrollTop = region.scrollHeight;
  }, [latestMessageId]);

  async function loadOlder() {
    if (!olderCursor || paging) return;
    setPaging(true);
    setActionError('');
    try {
      const page = await chatApi.history(thread.id, { before: olderCursor });
      setMessages((current) => mergeMessages(current, page.messages));
      setOlderCursor(page.hasMore ? page.messages[0]?.id : undefined);
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setPaging(false);
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    const pending =
      retry.current?.body === body ? retry.current : { body, clientId: crypto.randomUUID() };
    retry.current = pending;
    setSending(true);
    setActionError('');
    try {
      const result = await chatApi.send(thread.id, pending.body, pending.clientId);
      setMessages((current) => mergeMessages(current, [result]));
      setDraft((current) => (current.trim() === pending.body ? '' : current));
      retry.current = undefined;
      onSent({ ...thread, lastMessage: result.body, lastAt: result.createdAt });
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="chat-pane" aria-label="Переписка">
      <header className="chat-peer">
        <span className="chat-avatar" aria-hidden="true">
          {Array.from(thread.peer)[0]?.toUpperCase()}
        </span>
        <div>
          <h2>{thread.peer}</h2>
          {thread.tradeId ? (
            <Link to={'/p2p/trades/' + thread.tradeId}>К сделке ↗</Link>
          ) : (
            <small>Личный чат</small>
          )}
        </div>
      </header>
      {pollError && (
        <p className="chat-notice" role="status">
          {pollError} Чат повторит загрузку автоматически.
        </p>
      )}
      <div
        className="chat-history"
        ref={historyRegion}
        role="log"
        aria-label="Сообщения"
        tabIndex={0}
      >
        {olderCursor && (
          <button
            type="button"
            className="chat-older"
            disabled={paging}
            onClick={() => void loadOlder()}
          >
            {paging ? 'Загрузка…' : 'Загрузить предыдущие'}
          </button>
        )}
        {!loaded && !pollError && <p role="status">Загружаем сообщения…</p>}
        {loaded && messages.length === 0 && <p>Пока нет сообщений. Напишите первым.</p>}
        {messages.map((message) => (
          <article
            key={message.id}
            className={message.senderId === me ? 'chat-message is-mine' : 'chat-message'}
          >
            <div className="chat-message-meta">
              <strong>{message.senderId === me ? 'Вы' : thread.peer}</strong>
              <time dateTime={message.createdAt}>{time.format(new Date(message.createdAt))}</time>
            </div>
            <p>{message.body}</p>
          </article>
        ))}
      </div>
      <form className="chat-composer" onSubmit={(event) => void send(event)}>
        <label htmlFor="chat-message">Ваше сообщение</label>
        <textarea
          id="chat-message"
          rows={3}
          maxLength={2000}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        {actionError && (
          <p role="alert" className="chat-notice">
            {actionError}
          </p>
        )}
        <button type="submit" disabled={!draft.trim() || sending}>
          {sending ? 'Отправляем…' : 'Отправить'}
        </button>
      </form>
    </section>
  );
}

export function ChatPage() {
  const { threadId, tradeId } = useParams();
  const navigate = useNavigate();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const selected = threads.find((thread) => thread.id === threadId);

  const refresh = useCallback(async (signal: AbortSignal) => {
    try {
      const items = await chatApi.list(signal);
      if (!signal.aborted) {
        setThreads(items);
        setLoaded(true);
      }
    } catch (error) {
      if (!signal.aborted) {
        setError(errorText(error));
      }
    }
  }, []);
  usePoll(refresh, 8000);

  const upsert = useCallback((thread: Thread) => {
    setThreads((current) => [thread, ...current.filter((item) => item.id !== thread.id)]);
  }, []);

  useEffect(() => {
    if (!tradeId) return;
    const controller = new AbortController();
    chatApi
      .open({ tradeId }, controller.signal)
      .then((thread) => {
        if (controller.signal.aborted) return;
        upsert(thread);
        navigate('/chat/' + thread.id, { replace: true });
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(errorText(failure));
      });
    return () => controller.abort();
  }, [tradeId, navigate, upsert]);

  async function open(event: FormEvent) {
    event.preventDefault();
    if (!nickname.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const thread = await chatApi.open({ nickname: nickname.trim() });
      upsert(thread);
      setNickname('');
      navigate('/chat/' + thread.id);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <main className="chat-page">
        <p className="chat-breadcrumb">Обзор / Чат</p>
        <h1>Сообщения</h1>
        {error && (
          <p className="chat-notice" role="alert">
            {error}
          </p>
        )}
        <div className="chat-layout">
          <aside className="chat-pane chat-sidebar">
            <h2>Диалоги</h2>
            <form className="chat-start" onSubmit={(event) => void open(event)}>
              <label htmlFor="chat-nickname">Никнейм игрока</label>
              <input
                id="chat-nickname"
                maxLength={24}
                value={nickname}
                onChange={(event) => setNickname(event.target.value)}
              />
              <button type="submit" disabled={busy || !nickname.trim()}>
                Начать диалог
              </button>
            </form>
            <nav aria-label="Диалоги">
              {threads.map((thread) => (
                <Link
                  key={thread.id}
                  to={'/chat/' + thread.id}
                  aria-current={threadId === thread.id ? 'page' : undefined}
                >
                  <strong>{thread.peer}</strong>
                  {thread.tradeId && <small>Сделка P2P</small>}
                  <span>{thread.lastMessage ?? 'Новый диалог'}</span>
                </Link>
              ))}
            </nav>
            {loaded && threads.length === 0 && <p>У вас пока нет диалогов.</p>}
          </aside>
          {selected ? (
            <Conversation key={selected.id} thread={selected} onSent={upsert} />
          ) : (
            <section className="chat-pane chat-empty">
              {tradeId
                ? error || 'Открываем чат сделки…'
                : threadId && loaded
                  ? 'Диалог не найден'
                  : 'Выберите диалог или начните новый'}
            </section>
          )}
        </div>
      </main>
    </Shell>
  );
}
