import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AddGuessImagePage } from './AddGuessImagePage';

const { api } = vi.hoisted(() => ({
  api: {
    uploadGuessQuestion: vi.fn(),
  },
}));

vi.mock('../../api/dyahanApi', async () => {
  const actual = await vi.importActual<typeof import('../../api/dyahanApi')>('../../api/dyahanApi');
  return { ...actual, dyahanApi: { ...actual.dyahanApi, ...api } };
});

function renderPage() {
  return render(
    <MemoryRouter>
      <AddGuessImagePage />
    </MemoryRouter>,
  );
}

describe('AddGuessImagePage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  it('asks to log in when there is no session', () => {
    renderPage();

    expect(
      screen.getByRole('heading', { name: 'Добавить изображение в базу' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Нужна авторизация/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Войти' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('button', { name: 'Загрузить' })).toBeDisabled();
  });

  it('uploads an image and shows the saved result', async () => {
    window.localStorage.setItem('dyahan.sessionToken', 'session-token');
    api.uploadGuessQuestion.mockResolvedValue({
      id: 'q-1',
      imageObjectKey: 'q-1.png',
      imageUrl: 'http://localhost:9000/guess-images/q-1.png',
      answerNormalized: 'кот',
      hint: 'домашнее животное',
    });

    const { container } = renderPage();

    const file = new File(['pixels'], 'cat.png', { type: 'image/png' });
    const fileInput = container.querySelector('input[name="image"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.change(screen.getByPlaceholderText('Например: кот'), { target: { value: ' кот ' } });
    fireEvent.change(screen.getByPlaceholderText('Например: домашнее животное'), {
      target: { value: 'домашнее животное' },
    });

    fireEvent.submit(container.querySelector('form') as HTMLFormElement);

    await waitFor(() => {
      expect(api.uploadGuessQuestion).toHaveBeenCalledWith('session-token', {
        image: file,
        answer: ' кот ',
        hint: 'домашнее животное',
      });
    });

    expect(await screen.findByText('ЗАГРУЖЕНО')).toBeInTheDocument();
    expect(screen.getByText('q-1')).toBeInTheDocument();
    expect(screen.getByText('кот')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Загруженное изображение' })).toHaveAttribute(
      'src',
      'http://localhost:9000/guess-images/q-1.png',
    );
    expect(screen.getByPlaceholderText('Например: кот')).toHaveValue('');
  });

  it('shows an API error message when upload fails', async () => {
    window.localStorage.setItem('dyahan.sessionToken', 'session-token');
    const { ApiError } = await import('../../api/dyahanApi');
    api.uploadGuessQuestion.mockRejectedValue(new ApiError('Слишком большой файл', 400, 'BAD'));

    const { container } = renderPage();

    const file = new File(['pixels'], 'cat.png', { type: 'image/png' });
    const fileInput = container.querySelector('input[name="image"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.change(screen.getByPlaceholderText('Например: кот'), { target: { value: 'кот' } });
    fireEvent.change(screen.getByPlaceholderText('Например: домашнее животное'), {
      target: { value: 'подсказка' },
    });
    fireEvent.submit(container.querySelector('form') as HTMLFormElement);

    expect(await screen.findByRole('alert')).toHaveTextContent('Слишком большой файл');
  });

  it('shows a generic error for unknown failures', async () => {
    window.localStorage.setItem('dyahan.sessionToken', 'session-token');
    api.uploadGuessQuestion.mockRejectedValue(new Error('boom'));

    const { container } = renderPage();

    const file = new File(['pixels'], 'cat.png', { type: 'image/png' });
    const fileInput = container.querySelector('input[name="image"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });
    fireEvent.change(screen.getByPlaceholderText('Например: кот'), { target: { value: 'кот' } });
    fireEvent.change(screen.getByPlaceholderText('Например: домашнее животное'), {
      target: { value: 'подсказка' },
    });
    fireEvent.submit(container.querySelector('form') as HTMLFormElement);

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось загрузить изображение.');
  });

  it('shows an error when no image is selected', async () => {
    window.localStorage.setItem('dyahan.sessionToken', 'session-token');

    const { container } = renderPage();
    const fileInput = container.querySelector('input[name="image"]') as HTMLInputElement;
    fileInput.required = false;
    fireEvent.change(screen.getByPlaceholderText('Например: кот'), { target: { value: 'кот' } });
    fireEvent.change(screen.getByPlaceholderText('Например: домашнее животное'), {
      target: { value: 'подсказка' },
    });
    fireEvent.submit(container.querySelector('form') as HTMLFormElement);

    expect(await screen.findByRole('alert')).toHaveTextContent('Выберите изображение.');
    expect(api.uploadGuessQuestion).not.toHaveBeenCalled();
  });
});
