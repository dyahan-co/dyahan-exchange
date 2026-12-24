import { useEffect, useState } from 'react';
import { chatApi } from './api';

export function ChatPhoto({ threadId, messageId }: { threadId: string; messageId: string }) {
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    setSrc('');

    chatApi
      .photo(threadId, messageId, controller.signal)
      .then((photo) => {
        if (controller.signal.aborted) return;

        if (photo.contentType !== 'image/jpeg' && photo.contentType !== 'image/png') {
          throw new Error('Неподдерживаемый формат фотографии');
        }

        setSrc(`data:${photo.contentType};base64,${photo.base64}`);
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setError(failure instanceof Error ? failure.message : 'Не удалось загрузить фотографию');
        }
      });

    return () => controller.abort();
  }, [threadId, messageId, attempt]);

  if (error) {
    return (
      <div>
        <p role="status">{error}</p>
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>
          Загрузить фото повторно
        </button>
      </div>
    );
  }

  if (!src) return <p role="status">Загружаем фото…</p>;

  return <img className="chat-photo" src={src} alt="Фотография из переписки" />;
}
