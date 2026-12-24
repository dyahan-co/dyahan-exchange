import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Shell } from '../../app/Shell';
import { session } from '../../auth/session';
import { chatApi, type Message, type Thread } from './api';
import { ChatPhoto } from './ChatPhoto';
import { PhotoComposer } from './PhotoComposer';
import './chat.css';
import { RewriteControls } from './RewriteControls';
import { createMessageId } from './createMessageId';
const POLL_DELAY = 3000;

const time = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
});

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Чат временно недоступен';
}

function mergeMessages(current: Message[], incoming: Message[]) {
  const messages = new Map([...current, ...incoming].map((message) => [message.id, message]));

  return [...messages.values()].sort(
    (a, b) => a.id.length - b.id.length || a.id.localeCompare(b.id),
  );
}

function usePoll(load: (signal: AbortSignal) => Promise<void>, delay: number) {
  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;

    async function tick() {
      try {
        await load(controller.signal);
      } finally {
        if (!controller.signal.aborted) {
          timer = window.setTimeout(() => void tick(), delay);
        }
      }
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

  const scrollToBottom = useCallback(() => {
    const region = historyRegion.current;

    if (region) {
      region.scrollTop = region.scrollHeight;
    }
  }, []);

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
        if (!signal.aborted) {
          setPollError(errorText(error));
        }
      }
    },
    [thread.id],
  );

  usePoll(refresh, POLL_DELAY);

  const latestMessageId = messages.at(-1)?.id;

  useEffect(() => {
    scrollToBottom();
  }, [latestMessageId, scrollToBottom]);

  function acceptMessage(message: Message) {
    setMessages((current) => mergeMessages(current, [message]));

    onSent({
      ...thread,
      lastMessage: message.body,
      lastAt: message.createdAt,
    });
  }

  async function loadOlder() {
    if (!olderCursor || paging) return;

    setPaging(true);
    setActionError('');

    try {
      const page = await chatApi.history(thread.id, {
        before: olderCursor,
      });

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
      retry.current?.body === body ? retry.current : { body, clientId: createMessageId() };

    retry.current = pending;
    setSending(true);
    setActionError('');

    try {
      const message = await chatApi.send(thread.id, pending.body, pending.clientId);

      acceptMessage(message);
      setDraft((current) => (current.trim() === pending.body ? '' : current));
      retry.current = undefined;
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
        onLoadCapture={(event) => {
          // После загрузки фото сохраняем прокрутку возле конца переписки.
          const region = historyRegion.current;
          const target = event.target;

          if (
            region &&
            target instanceof HTMLImageElement &&
            region.scrollHeight - region.scrollTop - region.clientHeight < target.height + 100
          ) {
            scrollToBottom();
          }
        }}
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

            {message.hasPhoto ? (
              <ChatPhoto threadId={thread.id} messageId={message.id} />
            ) : (
              <p>{message.body}</p>
            )}
          </article>
        ))}
      </div>
      <RewriteControls
        threadId={thread.id}
        draft={draft}
        disabled={sending}
        onApply={(text) => {
          setDraft(text);
          retry.current = undefined;
          setActionError('');
        }}
      />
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

      <PhotoComposer threadId={thread.id} onSent={acceptMessage} />
    </section>
  );
}

export function ChatPage() {
  const { threadId, tradeId } = useParams();
  const navigate = useNavigate();

  const [threads, setThreads] = useState<Thread[]>([]);
  const [nickname, setNickname] = useState('');
  const [pollError, setPollError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const selected = threads.find((thread) => thread.id === threadId);

  const refresh = useCallback(async (signal: AbortSignal) => {
    try {
      const items = await chatApi.list(signal);

      if (signal.aborted) return;

      setThreads(items);
      setLoaded(true);
      setPollError('');
    } catch (error) {
      if (!signal.aborted) {
        setPollError(errorText(error));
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
    setActionError('');

    chatApi
      .open({ tradeId }, controller.signal)
      .then((thread) => {
        if (controller.signal.aborted) return;

        upsert(thread);
        navigate('/chat/' + thread.id, { replace: true });
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setActionError(errorText(failure));
        }
      });

    return () => controller.abort();
  }, [tradeId, navigate, upsert]);

  async function open(event: FormEvent) {
    event.preventDefault();

    if (!nickname.trim() || busy) return;

    setBusy(true);
    setActionError('');

    try {
      const thread = await chatApi.open({
        nickname: nickname.trim(),
      });

      upsert(thread);
      setNickname('');
      navigate('/chat/' + thread.id);
    } catch (failure) {
      setActionError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  const error = actionError || pollError;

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
                {busy ? 'Открываем…' : 'Начать диалог'}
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

            {!loaded && !pollError && <p role="status">Загружаем диалоги…</p>}

            {loaded && threads.length === 0 && <p>У вас пока нет диалогов.</p>}
          </aside>

          {selected ? (
            <Conversation key={selected.id} thread={selected} onSent={upsert} />
          ) : (
            <section className="chat-pane chat-empty">
              {tradeId
                ? actionError || 'Открываем чат сделки…'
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
