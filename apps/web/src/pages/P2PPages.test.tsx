import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeStore } from '../store';
import { p2pApi, type P2POrder } from '../features/p2p/api';
import P2PCreateOrderPage from './P2PCreateOrderPage';
import P2POrderBookPage from './P2POrderBookPage';

vi.mock('../features/p2p/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('../features/p2p/api')>();
  return {
    ...original,
    p2pApi: {
      listOrders: vi.fn(),
      createOrder: vi.fn(),
      takeOrder: vi.fn(),
      cancelOrder: vi.fn(),
    },
  };
});

vi.mock('../features/p2p/balance', () => ({
  refreshP2PBalance: vi.fn().mockResolvedValue(undefined),
}));

const sellOrder: P2POrder = {
  orderId: 'order-1',
  ownerId: 'seller-1',
  ownerNickname: 'Игрок',
  comment: null,
  side: 'SELL_KUM',
  quantityKum: 5,
  priceDrub: 41,
  totalDrub: 205,
  status: 'OPEN',
  createdAt: '2026-12-22T00:00:00Z',
  expiresAt: '2026-12-23T00:00:00Z',
  closedAt: null,
};

function renderAt(element: React.ReactNode, path = '/') {
  return render(
    <Provider store={makeStore()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={element} />
          <Route path="/p2p" element={<P2POrderBookPage />} />
          <Route path="/p2p/create" element={<P2PCreateOrderPage />} />
          <Route path="/login" element={<p>Вход в аккаунт</p>} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

function signedIn(userId = 'buyer-1') {
  window.localStorage.setItem('dyahan.sessionToken', 'session-token');
  window.localStorage.setItem(
    'dyahan.sessionUser',
    JSON.stringify({ userId, nickname: 'Игрок', role: 'USER', status: 'ACTIVE' }),
  );
}

beforeEach(() => {
  window.localStorage.clear();
  vi.mocked(p2pApi.listOrders).mockReset().mockResolvedValue({
    items: [],
    page: 0,
    size: 20,
    totalElements: 0,
    totalPages: 0,
  });
  vi.mocked(p2pApi.createOrder).mockReset().mockResolvedValue(sellOrder);
  vi.mocked(p2pApi.takeOrder).mockReset().mockResolvedValue({
    tradeId: 'trade-1',
    orderId: 'order-1',
    sellerId: 'seller-1',
    buyerId: 'buyer-1',
    quantityKum: 5,
    priceDrub: 41,
    totalDrub: 205,
    settledAt: '2026-12-22T00:00:00Z',
  });
  vi.mocked(p2pApi.cancelOrder)
    .mockReset()
    .mockResolvedValue({
      ...sellOrder,
      status: 'CANCELLED',
    });
  vi.stubGlobal('crypto', { randomUUID: () => 'request-key' });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('P2P order book', () => {
  it('loads real order data and keeps browsing available to guests', async () => {
    vi.mocked(p2pApi.listOrders).mockResolvedValueOnce({
      items: [{ ...sellOrder, comment: 'Только обмен в игре' }],
      page: 0,
      size: 20,
      totalElements: 1,
      totalPages: 1,
    });

    renderAt(<P2POrderBookPage />);

    expect(await screen.findByText('Игрок')).toBeInTheDocument();
    expect(screen.getByText('41,00 дР')).toBeInTheDocument();
    expect(screen.getByText('205,00 дР')).toBeInTheDocument();
    expect(screen.getByText('Только обмен в игре')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Войти и торговать' })).toBeInTheDocument();
    expect(p2pApi.listOrders).toHaveBeenCalledWith({
      side: 'SELL_KUM',
      minQuantityKum: 1,
      maxPriceDrub: undefined,
      page: 0,
    });
  });

  it('sends filters and the inverse order side for selling KUM', async () => {
    renderAt(<P2POrderBookPage />);
    await screen.findByText('Подходящих заявок пока нет.');

    fireEvent.change(screen.getByLabelText('Количество'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Макс. цена за КУМ'), {
      target: { value: '50,25' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Применить фильтры' }));
    fireEvent.click(screen.getByRole('button', { name: 'Продать КУМ' }));

    await waitFor(() => {
      expect(p2pApi.listOrders).toHaveBeenLastCalledWith({
        side: 'BUY_KUM',
        minQuantityKum: 5,
        maxPriceDrub: 50.25,
        page: 0,
      });
    });
  });

  it('takes another user’s order and reports completion', async () => {
    signedIn();
    vi.mocked(p2pApi.listOrders).mockResolvedValue({
      items: [sellOrder],
      page: 0,
      size: 20,
      totalElements: 1,
      totalPages: 1,
    });

    renderAt(<P2POrderBookPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Купить' }));

    await waitFor(() => {
      expect(p2pApi.takeOrder).toHaveBeenCalledWith('order-1', 'request-key');
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Сделка заключена.');
  });

  it('loads the next server page without dropping current orders', async () => {
    vi.mocked(p2pApi.listOrders)
      .mockResolvedValueOnce({
        items: [sellOrder],
        page: 0,
        size: 20,
        totalElements: 21,
        totalPages: 2,
      })
      .mockResolvedValueOnce({
        items: [{ ...sellOrder, orderId: 'order-2', ownerNickname: 'Другой игрок' }],
        page: 1,
        size: 20,
        totalElements: 21,
        totalPages: 2,
      });

    renderAt(<P2POrderBookPage />);
    expect(await screen.findByText('Игрок')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));

    expect(await screen.findByText('Другой игрок')).toBeInTheDocument();
    expect(screen.getByText('Игрок')).toBeInTheDocument();
    expect(p2pApi.listOrders).toHaveBeenLastCalledWith({
      side: 'SELL_KUM',
      minQuantityKum: 1,
      maxPriceDrub: undefined,
      page: 1,
    });
  });

  it('allows the owner to cancel their own order', async () => {
    signedIn('seller-1');
    vi.mocked(p2pApi.listOrders).mockResolvedValue({
      items: [sellOrder],
      page: 0,
      size: 20,
      totalElements: 1,
      totalPages: 1,
    });

    renderAt(<P2POrderBookPage />);
    const cancelButton = await screen.findByRole('button', { name: 'Отменить' });
    expect(cancelButton).toHaveClass('primary');
    fireEvent.click(cancelButton);

    await waitFor(() => expect(p2pApi.cancelOrder).toHaveBeenCalledWith('order-1'));
    expect(await screen.findByRole('status')).toHaveTextContent('Заявка отменена.');
  });

  it('shows order-loading errors instead of mock or empty data', async () => {
    vi.mocked(p2pApi.listOrders).mockRejectedValueOnce(new Error('Сервер недоступен'));

    renderAt(<P2POrderBookPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Сервер недоступен');
    expect(screen.queryByText('Подходящих заявок пока нет.')).not.toBeInTheDocument();
  });
});

describe('P2P order creation', () => {
  it('updates the total and publishes the selected order side', async () => {
    signedIn();
    renderAt(<P2PCreateOrderPage />);

    expect(screen.getByText('420,00')).toBeInTheDocument();
    expect(screen.getByText('10 КУМ')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Количество КУМ'), {
      target: { value: '3' },
    });
    fireEvent.change(screen.getByLabelText('Цена за 1 КУМ, дР'), {
      target: { value: '12,50' },
    });
    expect(screen.getByText('37,50')).toBeInTheDocument();

    const tabs = within(screen.getByRole('group', { name: 'Тип заявки' }));
    fireEvent.click(tabs.getByRole('button', { name: 'Купить КУМ' }));
    fireEvent.click(screen.getByRole('button', { name: /Опубликовать заявку/ }));

    await waitFor(() => {
      expect(p2pApi.createOrder).toHaveBeenCalledWith(
        {
          side: 'BUY_KUM',
          quantityKum: 3,
          priceDrub: 12.5,
          comment: null,
        },
        'request-key',
      );
    });
    expect(await screen.findByRole('heading', { name: 'Стакан P2P' })).toBeInTheDocument();
    expect(await screen.findByText('Заявка опубликована.')).toBeInTheDocument();
  });

  it('validates whole KUM quantities before sending a request', async () => {
    signedIn();
    renderAt(<P2PCreateOrderPage />);

    fireEvent.change(screen.getByLabelText('Количество КУМ'), {
      target: { value: '3.5' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Опубликовать заявку/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('целым числом');
    expect(p2pApi.createOrder).not.toHaveBeenCalled();
  });

  it('submits the trimmed comment with a newly created order', async () => {
    signedIn();
    renderAt(<P2PCreateOrderPage />);

    fireEvent.change(screen.getByLabelText('Комментарий к заявке (необязательно)'), {
      target: { value: '  Только обмен в игре  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Опубликовать заявку/ }));

    await waitFor(() => {
      expect(p2pApi.createOrder).toHaveBeenCalledWith(
        expect.objectContaining({ comment: 'Только обмен в игре' }),
        'request-key',
      );
    });
  });

  it('handles quantities beyond the safe integer range without breaking the summary', async () => {
    signedIn();
    renderAt(<P2PCreateOrderPage />);

    fireEvent.change(screen.getByLabelText('Количество КУМ'), {
      target: { value: '9'.repeat(400) },
    });

    expect(screen.getByText('0,00')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Опубликовать заявку/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('целым числом');
    expect(p2pApi.createOrder).not.toHaveBeenCalled();
  });

  it('redirects guests to sign in before order creation', async () => {
    renderAt(<P2PCreateOrderPage />);

    fireEvent.click(screen.getByRole('button', { name: /Опубликовать заявку/ }));

    expect(await screen.findByText('Вход в аккаунт')).toBeInTheDocument();
    expect(p2pApi.createOrder).not.toHaveBeenCalled();
  });
});
