import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { chatApi, type Message } from './api';
import { createMessageId } from './createMessageId';
const MAX_BYTES = 5 * 1024 * 1024;

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const result = reader.result;

      if (typeof result !== 'string') {
        reject(new Error('Не удалось прочитать фотографию'));
        return;
      }

      const separator = result.indexOf(',');
      if (separator < 0) {
        reject(new Error('Не удалось прочитать фотографию'));
        return;
      }

      resolve(result.slice(separator + 1));
    };

    reader.onerror = () => reject(new Error('Не удалось прочитать фотографию'));
    reader.onabort = () => reject(new Error('Чтение фотографии отменено'));
    reader.readAsDataURL(file);
  });
}

export function PhotoComposer({
  threadId,
  onSent,
}: {
  threadId: string;
  onSent: (message: Message) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const pending = useRef<{ file: File; clientId: string }>();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }

    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function clear() {
    setFile(undefined);
    pending.current = undefined;
    if (input.current) input.current.value = '';
  }

  function select(event: ChangeEvent<HTMLInputElement>) {
    const selected = event.target.files?.[0];
    clear();
    setError('');

    if (!selected) return;

    if (
      selected.size === 0 ||
      selected.size > MAX_BYTES ||
      !['image/jpeg', 'image/png'].includes(selected.type)
    ) {
      setError('Выберите JPEG или PNG размером до 5 МиБ.');
      return;
    }

    setFile(selected);
    pending.current = {
      file: selected,
      clientId: createMessageId(),
    };
  }

  async function send() {
    const current = pending.current;
    if (!current || busy) return;

    setBusy(true);
    setError('');

    try {
      const base64 = await readBase64(current.file);
      const message = await chatApi.sendPhoto(threadId, base64, current.clientId);

      clear();
      onSent(message);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Не удалось отправить фотографию');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="chat-photo-composer">
      <label>
        Прикрепить фотографию — JPEG или PNG, до 5 МиБ
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png"
          disabled={busy}
          onChange={select}
        />
      </label>

      {file && (
        <div>
          {preview && (
            <img
              className="chat-photo-preview"
              src={preview}
              alt="Предпросмотр выбранной фотографии"
            />
          )}

          <p>{file.name}</p>

          <div className="chat-photo-actions">
            <button type="button" disabled={busy} onClick={() => void send()}>
              {busy ? 'Отправляем фото…' : 'Отправить фото'}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                clear();
                setError('');
              }}
            >
              Убрать фото
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="chat-notice" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
