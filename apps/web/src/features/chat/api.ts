import { session } from '../../auth/session';

export interface Thread {
  id: string;
  peer: string;
  tradeId: string | null;
  lastMessage: string | null;
  lastAt: string | null;
}

export interface Message {
  id: string;
  senderId: string;
  body: string;
  createdAt: string;
  hasPhoto?: boolean;
}
export interface ChatPhoto {
  contentType: 'image/jpeg' | 'image/png';
  base64: string;
}

interface History {
  messages: Message[];
  hasMore: boolean;
}

async function request<T>(path = '', body?: object, signal?: AbortSignal): Promise<T> {
  const token = session.getToken();
  if (!token) throw new Error('Войдите в аккаунт');
  const response = await fetch('/api/v1/chat/threads' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache: 'no-store',
  });

  if (!response.ok) {
    if (response.status === 413) {
      throw new Error('Фотография слишком большая. Максимум — 5 МиБ.');
    }

    if (response.status === 409) {
      throw new Error('Ключ отправки уже использован для другого сообщения.');
    }
    if (response.status === 401) throw new Error('Сессия истекла. Войдите снова.');
    if (response.status === 404) throw new Error('Диалог или собеседник не найден');
    if (response.status === 400) throw new Error('Проверьте никнейм или текст сообщения');
    throw new Error('Чат временно недоступен. Попробуйте ещё раз.');
  }
  return (await response.json()) as T;
}

function messagesPath(id: string) {
  return '/' + encodeURIComponent(id) + '/messages';
}

export const chatApi = {
  list: (signal?: AbortSignal) => request<Thread[]>('', undefined, signal),
  open: (target: { nickname: string } | { tradeId: string }, signal?: AbortSignal) =>
    request<Thread>('', target, signal),
  history: (id: string, cursor?: { before: string } | { after: string }, signal?: AbortSignal) =>
    request<History>(
      messagesPath(id) + (cursor ? '?' + new URLSearchParams(cursor).toString() : ''),
      undefined,
      signal,
    ),
  send: (id: string, body: string, clientId: string) =>
    request<Message>(messagesPath(id), { body, clientId }),

  sendPhoto: (id: string, base64: string, clientId: string) =>
    request<Message>('/' + encodeURIComponent(id) + '/photos', { base64, clientId }),

  photo: (id: string, messageId: string, signal?: AbortSignal) =>
    request<ChatPhoto>(
      messagesPath(id) + '/' + encodeURIComponent(messageId) + '/photo',
      undefined,
      signal,
    ),
};
