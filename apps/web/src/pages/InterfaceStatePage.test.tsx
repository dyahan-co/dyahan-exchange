import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { InterfaceStatePage } from './InterfaceStatePage';
import { ConnectionState } from '../app/ConnectionState';

describe('interface states', () => {
  it('shows SCAM and links to the profile and repayment', () => {
    render(
      <MemoryRouter>
        <InterfaceStatePage state="overdue" />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Кредит просрочен' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Открыть профиль' })).toHaveAttribute(
      'href',
      '/profile',
    );
    expect(screen.getByRole('link', { name: 'Перейти к погашению' })).toHaveAttribute(
      'href',
      '/bank/active?details=1',
    );
  });

  it('offers a retry when connection is lost', () => {
    const retry = vi.fn();
    render(
      <MemoryRouter>
        <InterfaceStatePage state="offline" onRetry={retry} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('shows connection state after a network failure', () => {
    render(
      <MemoryRouter>
        <ConnectionState />
      </MemoryRouter>,
    );
    fireEvent(window, new Event('dyahan:connection-lost'));
    expect(screen.getByRole('dialog', { name: 'Соединение потеряно' })).toBeInTheDocument();
  });
});
