import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { P2pBook, P2pCreate, P2pTrade, P2pTrades } from './Pages';
import { p2pApi, type Offer, type Trade } from './api';

vi.mock('./api', () => ({
  p2pApi: {
    offers: vi.fn(),
    create: vi.fn(),
    cancelOffer: vi.fn(),
    take: vi.fn(),
    trades: vi.fn(),
    trade: vi.fn(),
    confirm: vi.fn(),
    cancelTrade: vi.fn(),
  },
}));

vi.mock('../../auth/session', () => ({
  session: { getToken: () => 'token', getUser: () => ({ userId: 'me', nickname: 'Player' }) },
}));

const offer: Offer = {
  id: 'offer',
  ownerId: 'other',
  nickname: 'Other',
  side: 'SELL',
  quantity: 10,
  price: 42,
  terms: '',
  status: 'OPEN',
  expiresAt: '2030-01-01T00:00:00Z',
};
const trade: Trade = {
  id: 'trade',
  offer,
  takerId: 'me',
  status: 'ACTIVE',
  makerConfirmed: false,
  takerConfirmed: false,
  expiresAt: offer.expiresAt,
};

function show(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/p2p" element={<P2pBook />} />
        <Route path="/p2p/create" element={<P2pCreate />} />
        <Route path="/p2p/trades" element={<P2pTrades />} />
        <Route path="/p2p/trades/:id" element={<P2pTrade />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(p2pApi.offers).mockResolvedValue([offer]);
  vi.mocked(p2pApi.create).mockResolvedValue(offer);
  vi.mocked(p2pApi.take).mockResolvedValue(trade);
  vi.mocked(p2pApi.trade).mockResolvedValue(trade);
  vi.mocked(p2pApi.trades).mockResolvedValue([trade]);
  vi.mocked(p2pApi.confirm).mockResolvedValue({ ...trade, status: 'COMPLETED' });
});

describe('P2P screens', () => {
  it('takes an offer and confirms a trade', async () => {
    show('/p2p');
    fireEvent.click(await screen.findByRole('button', { name: 'Купить' }));
    await screen.findByRole('heading', { name: 'Сделка' });
    fireEvent.click(await screen.findByRole('button', { name: 'Подтвердить обмен' }));
    await screen.findByText('Завершена');
    expect(p2pApi.take).toHaveBeenCalledWith('token', 'offer');
    expect(p2pApi.confirm).toHaveBeenCalledWith('token', 'trade');
  });

  it('filters and cancels an owned offer', async () => {
    vi.mocked(p2pApi.offers).mockResolvedValue([{ ...offer, ownerId: 'me' }]);
    vi.mocked(p2pApi.cancelOffer).mockResolvedValue(offer);
    show('/p2p');
    await screen.findByText('Other');
    fireEvent.change(screen.getByLabelText('Количество от'), { target: { value: '20' } });
    fireEvent.click(screen.getByText('Применить'));
    await screen.findByText('Нет подходящих заявок');
    fireEvent.click(screen.getByText('Сбросить фильтры'));
    fireEvent.click(await screen.findByRole('button', { name: 'Отменить' }));
    await waitFor(() => expect(p2pApi.cancelOffer).toHaveBeenCalled());
  });

  it('creates an offer and displays failures', async () => {
    vi.mocked(p2pApi.create).mockRejectedValueOnce(new Error('Недостаточно средств'));
    show('/p2p/create');
    fireEvent.click(screen.getByText('Опубликовать заявку'));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByText('Купить КУМ'));
    fireEvent.click(screen.getByText('Опубликовать заявку'));
    await screen.findByText('Other');
    expect(p2pApi.create).toHaveBeenLastCalledWith(
      'token',
      expect.any(String),
      expect.objectContaining({ side: 'BUY', quantity: 10, price: 42 }),
    );
  });

  it('opens a saved trade and cancels it', async () => {
    vi.mocked(p2pApi.cancelTrade).mockResolvedValue({ ...trade, status: 'CANCELLED' });
    show('/p2p/trades');
    fireEvent.click(await screen.findByText('Открыть сделку'));
    fireEvent.click(await screen.findByText('Отменить сделку'));
    await screen.findByText('Отменена');
  });

  it('shows request errors and an empty book', async () => {
    vi.mocked(p2pApi.offers).mockRejectedValueOnce(new Error('Нет сети')).mockResolvedValueOnce([]);
    show('/p2p');
    await screen.findByRole('alert');
    fireEvent.click(screen.getByText('Обновить'));
    await screen.findByText('Нет подходящих заявок');
  });
});
