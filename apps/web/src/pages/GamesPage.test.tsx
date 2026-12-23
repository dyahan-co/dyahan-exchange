import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { makeStore } from '../store';
import { GamesPage } from './GamesPage';

describe('GamesPage', () => {
  it('lists every game and links to its route', () => {
    render(
      <Provider store={makeStore()}>
        <MemoryRouter initialEntries={['/games']}>
          <GamesPage />
        </MemoryRouter>
      </Provider>,
    );

    expect(screen.getByRole('heading', { name: /Выбери свой способ/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Играть в угадайку/ })).toHaveAttribute(
      'href',
      '/guess',
    );
    expect(screen.getByRole('link', { name: /Открыть рулетку/ })).toHaveAttribute(
      'href',
      '/roulette',
    );
    expect(screen.getByRole('link', { name: /Найти соперника/ })).toHaveAttribute(
      'href',
      '/slop-duel',
    );
  });
});
