import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { ChatPage } from './ChatPage';
import { chatApi, type Thread } from './api';

vi.mock('./api', () => ({
  chatApi: { list: vi.fn(), open: vi.fn(), history: vi.fn(), send: vi.fn() },
}));

const thread: Thread = {
  id: 'alice-bob',
  peer: 'Bob',
  tradeId: null,
  lastMessage: null,
  lastAt: null,
};

function openPage(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/chat" element={<ChatPage />} />
        <Route path="/chat/:threadId" element={<ChatPage />} />
        <Route path="/chat/trade/:tradeId" element={<ChatPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(chatApi.list).mockResolvedValue([thread]);
  vi.mocked(chatApi.history).mockResolvedValue({ messages: [], hasMore: false });
});

it('keeps the draft after failed delivery and retries with the same message key', async () => {
  vi.mocked(chatApi.send).mockRejectedValueOnce(new Error('Связь потеряна')).mockResolvedValueOnce({
    id: '1',
    senderId: 'alice',
    body: 'Привет',
    createdAt: '2026-01-01T10:00:00Z',
  });

  openPage('/chat/alice-bob');
  const input = await screen.findByLabelText('Ваше сообщение');
  fireEvent.change(input, { target: { value: 'Привет' } });
  fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Связь потеряна');
  expect(input).toHaveValue('Привет');

  fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));
  await waitFor(() => expect(input).toHaveValue(''));
  expect(vi.mocked(chatApi.send).mock.calls[0]).toEqual(vi.mocked(chatApi.send).mock.calls[1]);
  expect(screen.getByRole('log')).toHaveTextContent('Привет');
});

it('opens a specific P2P conversation from a trade link', async () => {
  vi.mocked(chatApi.open).mockResolvedValue({ ...thread, id: 'trade-thread', tradeId: 'deal' });
  openPage('/chat/trade/deal');
  expect(await screen.findByRole('heading', { name: 'Bob' })).toBeVisible();
  expect(chatApi.open).toHaveBeenCalledWith({ tradeId: 'deal' }, expect.any(AbortSignal));
  expect(screen.getByRole('link', { name: /К сделке/ })).toHaveAttribute(
    'href',
    '/p2p/trades/deal',
  );
});

it('opens a personal conversation by nickname and loads its history', async () => {
  vi.mocked(chatApi.list).mockResolvedValue([]);
  vi.mocked(chatApi.open).mockResolvedValue(thread);
  openPage('/chat');
  fireEvent.change(screen.getByLabelText('Никнейм игрока'), { target: { value: ' Bob ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Начать диалог' }));
  expect(await screen.findByRole('heading', { name: 'Bob' })).toBeVisible();
  expect(chatApi.open).toHaveBeenCalledWith({ nickname: 'Bob' });
  expect(chatApi.history).toHaveBeenCalledWith('alice-bob', undefined, expect.any(AbortSignal));
});
