import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { session } from '../../auth/session';
import { chatApi } from './api';
import { ChatPhoto } from './ChatPhoto';
import { PhotoComposer } from './PhotoComposer';
import { RewriteControls } from './RewriteControls';

vi.mock('../../auth/session', () => ({
  session: { getToken: vi.fn() },
}));

vi.mock('./api', () => ({
  chatApi: {
    photo: vi.fn(),
    sendPhoto: vi.fn(),
  },
}));

const fetchMock = vi.fn<typeof fetch>();
const revokeObjectURL = vi.fn();
const NativeURL = globalThis.URL;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function enableRewrite() {
  fireEvent.click(screen.getByRole('checkbox', { name: 'P2P-жаргон' }));
}

function requestRewrite() {
  fireEvent.click(screen.getByRole('button', { name: 'Перефразировать' }));
}

function photoFile() {
  return new File(['photo'], 'photo.png', {
    type: 'image/png',
  });
}

function selectPhoto(file: File) {
  fireEvent.change(screen.getByLabelText(/Прикрепить фотографию/), { target: { files: [file] } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(session.getToken).mockReturnValue('test-session');

  vi.stubGlobal('fetch', fetchMock);

  vi.stubGlobal(
    'URL',
    class extends NativeURL {
      static createObjectURL() {
        return 'blob:test-photo';
      }

      static revokeObjectURL(url: string) {
        revokeObjectURL(url);
      }
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('loads a photo and displays its content', async () => {
  vi.mocked(chatApi.photo).mockResolvedValue({
    contentType: 'image/png',
    base64: 'aW1hZ2U=',
  });

  render(<ChatPhoto threadId="thread-1" messageId="42" />);

  const image = await screen.findByRole('img', {
    name: 'Фотография из переписки',
  });

  expect(image).toHaveAttribute('src', 'data:image/png;base64,aW1hZ2U=');

  expect(chatApi.photo).toHaveBeenCalledWith('thread-1', '42', expect.any(AbortSignal));
});

it('allows retrying a failed photo download', async () => {
  vi.mocked(chatApi.photo)
    .mockRejectedValueOnce(new Error('Связь потеряна'))
    .mockResolvedValueOnce({
      contentType: 'image/jpeg',
      base64: 'aW1hZ2U=',
    });

  render(<ChatPhoto threadId="thread-1" messageId="42" />);

  expect(await screen.findByText('Связь потеряна')).toBeVisible();

  fireEvent.click(
    screen.getByRole('button', {
      name: 'Загрузить фото повторно',
    }),
  );

  expect(
    await screen.findByRole('img', {
      name: 'Фотография из переписки',
    }),
  ).toHaveAttribute('src', 'data:image/jpeg;base64,aW1hZ2U=');
});

it('rejects unsupported files before uploading', async () => {
  render(<PhotoComposer threadId="thread-1" onSent={vi.fn()} />);

  selectPhoto(
    new File(['document'], 'document.txt', {
      type: 'text/plain',
    }),
  );

  expect(await screen.findByRole('alert')).toHaveTextContent('Выберите JPEG или PNG');

  expect(chatApi.sendPhoto).not.toHaveBeenCalled();
});

it('uploads a photo and clears the selected file', async () => {
  const onSent = vi.fn();

  const message = {
    id: '42',
    senderId: 'alice',
    body: '📷 Фотография',
    createdAt: '2026-12-24T00:00:00Z',
    hasPhoto: true,
  };

  vi.mocked(chatApi.sendPhoto).mockResolvedValue(message);

  render(<PhotoComposer threadId="thread-1" onSent={onSent} />);

  selectPhoto(photoFile());

  expect(
    await screen.findByRole('img', {
      name: 'Предпросмотр выбранной фотографии',
    }),
  ).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Отправить фото' }));

  await waitFor(() => {
    expect(onSent).toHaveBeenCalledWith(message);
  });

  expect(chatApi.sendPhoto).toHaveBeenCalledWith('thread-1', 'cGhvdG8=', expect.any(String));

  expect(screen.queryByRole('button', { name: 'Отправить фото' })).not.toBeInTheDocument();

  expect(revokeObjectURL).toHaveBeenCalledWith('blob:test-photo');
});

it('retries photo delivery with the same idempotency key', async () => {
  vi.mocked(chatApi.sendPhoto)
    .mockRejectedValueOnce(new Error('Связь потеряна'))
    .mockResolvedValueOnce({
      id: '42',
      senderId: 'alice',
      body: '📷 Фотография',
      createdAt: '2026-12-24T00:00:00Z',
      hasPhoto: true,
    });

  render(<PhotoComposer threadId="thread-1" onSent={vi.fn()} />);

  selectPhoto(photoFile());

  fireEvent.click(screen.getByRole('button', { name: 'Отправить фото' }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Связь потеряна');

  fireEvent.click(screen.getByRole('button', { name: 'Отправить фото' }));

  await waitFor(() => {
    expect(chatApi.sendPhoto).toHaveBeenCalledTimes(2);
  });

  expect(vi.mocked(chatApi.sendPhoto).mock.calls[0]).toEqual(
    vi.mocked(chatApi.sendPhoto).mock.calls[1],
  );

  await waitFor(() => {
    expect(screen.queryByRole('button', { name: 'Отправить фото' })).not.toBeInTheDocument();
  });
});

it('allows removing a selected photo without uploading', async () => {
  render(<PhotoComposer threadId="thread-1" onSent={vi.fn()} />);

  selectPhoto(photoFile());

  fireEvent.click(screen.getByRole('button', { name: 'Убрать фото' }));

  expect(screen.queryByRole('img')).not.toBeInTheDocument();

  expect(chatApi.sendPhoto).not.toHaveBeenCalled();
});

it('shows an editable rewrite and applies it only after confirmation', async () => {
  const onApply = vi.fn();

  fetchMock.mockResolvedValue(json({ text: 'Продашь 100 КУМ за 10 дР?' }));

  render(
    <RewriteControls
      threadId="thread-1"
      draft="Хочу купить 100 КУМ за 10 дР."
      disabled={false}
      onApply={onApply}
    />,
  );

  expect(fetchMock).not.toHaveBeenCalled();

  enableRewrite();
  requestRewrite();

  const preview = await screen.findByRole('textbox', {
    name: /Предпросмотр/,
  });

  expect(preview).toHaveValue('Продашь 100 КУМ за 10 дР?');
  expect(onApply).not.toHaveBeenCalled();

  expect(fetchMock).toHaveBeenCalledWith(
    '/api/v1/chat/threads/thread-1/rewrite',
    expect.objectContaining({
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-session',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: 'Хочу купить 100 КУМ за 10 дР.',
      }),
    }),
  );

  fireEvent.change(preview, {
    target: { value: 'Куплю 100 КУМ за 10 дР.' },
  });

  fireEvent.click(
    screen.getByRole('button', {
      name: 'Применить к черновику',
    }),
  );

  expect(onApply).toHaveBeenCalledWith('Куплю 100 КУМ за 10 дР.');
});

it('discards the rewrite without applying it', async () => {
  const onApply = vi.fn();

  fetchMock.mockResolvedValue(json({ text: 'На связи!' }));

  render(
    <RewriteControls threadId="thread-1" draft="Привет!" disabled={false} onApply={onApply} />,
  );

  enableRewrite();
  requestRewrite();

  await screen.findByRole('textbox', {
    name: /Предпросмотр/,
  });

  fireEvent.click(
    screen.getByRole('button', {
      name: 'Оставить исходный текст',
    }),
  );

  expect(screen.queryByRole('textbox', { name: /Предпросмотр/ })).not.toBeInTheDocument();

  expect(onApply).not.toHaveBeenCalled();
});

it.each([400, 401, 404, 429, 503])(
  'shows an error instead of a preview for HTTP %s',
  async (status) => {
    fetchMock.mockResolvedValue(json({}, status));

    render(
      <RewriteControls threadId="thread-1" draft="Привет!" disabled={false} onApply={vi.fn()} />,
    );

    enableRewrite();
    requestRewrite();

    expect(await screen.findByRole('alert')).toBeVisible();

    expect(screen.queryByRole('textbox', { name: /Предпросмотр/ })).not.toBeInTheDocument();
  },
);

it('rejects an invalid model response', async () => {
  fetchMock.mockResolvedValue(json({ text: '' }));

  render(
    <RewriteControls threadId="thread-1" draft="Привет!" disabled={false} onApply={vi.fn()} />,
  );

  enableRewrite();
  requestRewrite();

  expect(await screen.findByRole('alert')).toHaveTextContent('Модель вернула некорректный ответ');
});

it('requires a session before calling the model', async () => {
  vi.mocked(session.getToken).mockReturnValue(null);

  render(
    <RewriteControls threadId="thread-1" draft="Привет!" disabled={false} onApply={vi.fn()} />,
  );

  enableRewrite();
  requestRewrite();

  expect(await screen.findByRole('alert')).toHaveTextContent('Войдите в аккаунт');

  expect(fetchMock).not.toHaveBeenCalled();
});

it('discards a pending rewrite when the source draft changes', async () => {
  let complete!: (response: Response) => void;

  fetchMock.mockReturnValue(
    new Promise<Response>((resolve) => {
      complete = resolve;
    }),
  );

  const onApply = vi.fn();

  const { rerender } = render(
    <RewriteControls threadId="thread-1" draft="Первый текст" disabled={false} onApply={onApply} />,
  );

  enableRewrite();
  requestRewrite();

  const signal = fetchMock.mock.calls[0][1]?.signal;

  rerender(
    <RewriteControls threadId="thread-1" draft="Другой текст" disabled={false} onApply={onApply} />,
  );

  expect(signal?.aborted).toBe(true);

  complete(json({ text: 'Устаревший результат' }));

  await waitFor(() => {
    expect(
      screen.getByRole('button', {
        name: 'Перефразировать',
      }),
    ).toBeEnabled();
  });

  expect(onApply).not.toHaveBeenCalled();
  expect(screen.queryByRole('textbox', { name: /Предпросмотр/ })).not.toBeInTheDocument();
});
