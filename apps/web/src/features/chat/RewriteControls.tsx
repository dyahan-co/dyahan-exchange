import { useEffect, useRef, useState } from 'react';
import { session } from '../../auth/session';

interface RewriteControlsProps {
  threadId: string;
  draft: string;
  disabled: boolean;
  onApply: (text: string) => void;
}

export function RewriteControls({ threadId, draft, disabled, onApply }: RewriteControlsProps) {
  const [enabled, setEnabled] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const activeRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setResult(null);
    setError('');
    setBusy(false);

    return () => {
      activeRequest.current?.abort();
    };
  }, [draft, threadId, enabled]);

  async function rewrite() {
    const text = draft.trim();

    if (!enabled || !text || busy || disabled) return;

    if (text.length > 2000) {
      setError('Максимальная длина сообщения — 2000 символов.');
      return;
    }

    const token = session.getToken();

    if (!token) {
      setError('Войдите в аккаунт.');
      return;
    }

    const controller = new AbortController();
    activeRequest.current?.abort();
    activeRequest.current = controller;

    setBusy(true);
    setResult(null);
    setError('');

    const timeout = window.setTimeout(() => {
      if (activeRequest.current === controller) {
        controller.abort();
        activeRequest.current = null;
        setBusy(false);
        setError(
          'Модель не ответила вовремя. Можно повторить запрос или отправить исходный текст.',
        );
      }
    }, 35000);

    try {
      const response = await fetch(
        '/api/v1/chat/threads/' + encodeURIComponent(threadId) + '/rewrite',
        {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + token,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ text }),
          signal: controller.signal,
          cache: 'no-store',
        },
      );

      if (!response.ok) {
        if (response.status === 401) {
          throw new Error('Сессия истекла. Войдите снова.');
        }

        if (response.status === 422) {
          throw new Error(
            'Модель не смогла перефразировать сообщение. Измените формулировку или отправьте исходный текст.',
          );
        }

        if (response.status === 404) {
          throw new Error('Диалог не найден.');
        }

        if (response.status === 429) {
          throw new Error('Слишком много запросов или исчерпан лимит модели. Попробуйте позже.');
        }

        if (response.status === 400) {
          throw new Error('Проверьте текст сообщения.');
        }

        throw new Error('Перефразирование временно недоступно. Можно отправить исходный текст.');
      }

      const data: unknown = await response.json();

      if (
        typeof data !== 'object' ||
        data === null ||
        !('text' in data) ||
        typeof data.text !== 'string' ||
        !data.text.trim() ||
        data.text.length > 2000
      ) {
        throw new Error('Модель вернула некорректный ответ. Попробуйте ещё раз.');
      }

      if (!controller.signal.aborted) {
        setResult(data.text.trim());
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(
          failure instanceof Error ? failure.message : 'Не удалось перефразировать сообщение.',
        );
      }
    } finally {
      window.clearTimeout(timeout);

      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <div className="chat-rewrite">
      <label className="chat-rewrite-toggle">
        <input
          type="checkbox"
          checked={enabled}
          disabled={disabled}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        P2P-жаргон
      </label>

      {enabled && (
        <>
          <p className="chat-rewrite-hint">
            По кнопке черновик передаётся внешней AI-модели. Результат можно проверить и изменить
            перед отправкой.
          </p>

          <button
            type="button"
            disabled={disabled || busy || !draft.trim()}
            onClick={() => void rewrite()}
          >
            {busy ? 'Перефразируем…' : 'Перефразировать'}
          </button>

          {busy && <p role="status">Готовим вариант в P2P-жаргоне…</p>}

          {error && (
            <p className="chat-notice" role="alert">
              {error}
            </p>
          )}

          {result !== null && (
            <div className="chat-rewrite-preview">
              <label>
                Предпросмотр — можно отредактировать
                <textarea
                  rows={4}
                  maxLength={2000}
                  value={result}
                  disabled={disabled}
                  onChange={(event) => setResult(event.target.value)}
                />
              </label>

              <p className="chat-rewrite-hint">Проверьте смысл, суммы, валюты и условия сделки.</p>

              <div className="chat-rewrite-actions">
                <button
                  type="button"
                  disabled={disabled || !result.trim()}
                  onClick={() => onApply(result.trim())}
                >
                  Применить к черновику
                </button>

                <button type="button" disabled={disabled} onClick={() => setResult(null)}>
                  Оставить исходный текст
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
