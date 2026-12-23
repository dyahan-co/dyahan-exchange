import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dyahanApi } from '../../api/dyahanApi';
import { session } from '../../auth/session';
import { makeStore } from '../../store';
import { BankConditionsPage } from '../../pages/BankConditionsPage';
import { BankActiveLoanPage } from '../../pages/BankActiveLoanPage';
import { ShameboardPage } from '../../pages/ShameboardPage';

vi.mock('../../api/dyahanApi', () => ({
  ApiError: class ApiError extends Error {},
  dyahanApi: {
    wallet: vi.fn(),
    activeLoan: vi.fn(),
    issueLoan: vi.fn(),
    repayLoan: vi.fn(),
    bankBoard: vi.fn(),
  },
}));
vi.mock('../../auth/session', () => ({
  session: { getToken: vi.fn(), getUser: vi.fn() },
}));

const loan = {
  id: 'loan-id',
  amount: 10,
  status: 'ACTIVE' as const,
  dueAt: new Date(Date.now() + 86400000).toISOString(),
};
function renderPage(page: React.ReactNode) {
  return render(
    <Provider store={makeStore()}>
      <MemoryRouter>{page}</MemoryRouter>
    </Provider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(session.getToken).mockReturnValue('token');
  vi.mocked(dyahanApi.wallet).mockResolvedValue({
    currency: 'KUM',
    balanceMinor: '0',
    availableMinor: '0',
    heldMinor: '0',
    p2pBlockedUntil: null,
  });
  vi.mocked(dyahanApi.activeLoan).mockResolvedValue(null);
});

describe('bank', () => {
  it('shows S05 when the loan is overdue', async () => {
    vi.mocked(dyahanApi.activeLoan).mockResolvedValue({
      ...loan,
      status: 'OVERDUE',
      dueAt: new Date(Date.now() - 60000).toISOString(),
    });
    renderPage(<BankActiveLoanPage />);
    expect(await screen.findByRole('heading', { name: 'Кредит просрочен' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Перейти к погашению' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Доска позора' })).toHaveAttribute(
      'href',
      '/shameboard',
    );
  });
  it('issues a loan after consent', async () => {
    vi.mocked(dyahanApi.issueLoan).mockResolvedValue(loan);
    renderPage(<BankConditionsPage />);
    expect(screen.getByRole('link', { name: 'доску позора' })).toHaveAttribute(
      'href',
      '/shameboard',
    );
    const button = screen.getByRole('button', { name: 'Взять 10 КУМ' });
    expect(button).toBeDisabled();
    await screen.findByText('Доступно 0 КУМ · для выдачи нужен ноль');
    fireEvent.click(screen.getByRole('checkbox'));
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() =>
      expect(dyahanApi.issueLoan).toHaveBeenCalledWith('token', expect.any(String)),
    );
  });

  it('shows repayment errors', async () => {
    vi.mocked(dyahanApi.activeLoan).mockResolvedValue(loan);
    vi.mocked(dyahanApi.repayLoan).mockRejectedValue(new Error('Недостаточно средств'));
    renderPage(<BankActiveLoanPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Погасить кредит' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Недостаточно средств');
  });

  it('links the active loan rules to the standalone shameboard', async () => {
    vi.mocked(dyahanApi.activeLoan).mockResolvedValue(loan);
    renderPage(<BankActiveLoanPage />);

    expect(await screen.findByRole('heading', { name: /10 КУМ/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'доску позора' })).toHaveAttribute(
      'href',
      '/shameboard',
    );
  });

  it('renders the public board', async () => {
    vi.mocked(dyahanApi.bankBoard).mockResolvedValue([{ nickname: 'player', dueAt: loan.dueAt }]);
    renderPage(<ShameboardPage />);
    expect(await screen.findByRole('heading', { name: 'player' })).toBeInTheDocument();
  });
  it('loads the next page of the public board', async () => {
    const first = Array.from({ length: 100 }, (_, i) => ({
      nickname: 'player' + i,
      dueAt: loan.dueAt,
    }));
    vi.mocked(dyahanApi.bankBoard)
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce([{ nickname: 'next', dueAt: loan.dueAt }]);
    renderPage(<ShameboardPage />);
    await screen.findByText('player0');
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить ещё' }));
    expect(
      await screen.findByRole('heading', { name: 'next' }, { timeout: 15000 }),
    ).toBeInTheDocument();
    expect(dyahanApi.bankBoard).toHaveBeenLastCalledWith(100);
  }, 30000);
});
