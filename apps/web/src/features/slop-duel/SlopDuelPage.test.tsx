import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SlopDuelPage } from './SlopDuelPage';

const { api } = vi.hoisted(() => ({
  api: {
    activeSlopDuel: vi.fn(),
    openSlopDuels: vi.fn(),
    wallet: vi.fn(),
    slopDuel: vi.fn(),
    joinSlopDuelQueue: vi.fn(),
    cancelSlopDuelQueue: vi.fn(),
    submitSlopDuelAnswer: vi.fn(),
    voteSlopDuel: vi.fn(),
  },
}));

vi.mock('../../api/dyahanApi', () => ({ dyahanApi: api }));

const spectatorDuel = {
  duelId: 'duel-123',
  status: 'VOTING' as const,
  yourSide: null,
  imageUrl: 'https://images.example.test/shared-image.png',
  playerANickname: 'Игрок_A',
  playerBNickname: 'Игрок_B',
  answerA: 'Кот запускает рынок на Луну',
  answerB: 'Ликвидность ушла за котом',
  votesA: 1,
  votesB: 0,
  yourVote: null,
  deadline: new Date(Date.now() + 20_000).toISOString(),
  winnerSide: null,
  createdAt: new Date().toISOString(),
  settledAt: null,
};

function renderPage() {
  return render(
    <MemoryRouter>
      <SlopDuelPage />
    </MemoryRouter>,
  );
}

describe('SlopDuelPage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
    api.activeSlopDuel.mockResolvedValue(null);
    api.openSlopDuels.mockResolvedValue([]);
    api.wallet.mockResolvedValue({ availableMinor: '28' });
  });

  it('asks guests to sign in before playing', () => {
    renderPage();

    expect(screen.getByRole('heading', { name: 'Войдите, чтобы играть' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Войти' })).toHaveAttribute('href', '/login');
  });

  it('shows the titlecard in the duel lobby', async () => {
    window.localStorage.setItem('dyahan.sessionToken', 'session-token');

    renderPage();

    expect(await screen.findByAltText('Иллюстрация арены слоп-дуэлей')).toHaveAttribute(
      'src',
      expect.stringContaining('duel_titlecard.png'),
    );
  });

  it('submits one spectator vote and shows the held stake confirmation', async () => {
    window.localStorage.setItem('dyahan.sessionToken', 'session-token');
    let currentDuel = { ...spectatorDuel, yourVote: null as 'A' | 'B' | null };
    api.activeSlopDuel.mockImplementation(() => Promise.resolve(currentDuel));
    api.voteSlopDuel.mockImplementation(() => {
      currentDuel = { ...spectatorDuel, yourVote: 'A' };
      return Promise.resolve(currentDuel);
    });

    renderPage();

    expect(await screen.findByAltText('Общая картинка для голосования')).toHaveAttribute(
      'src',
      spectatorDuel.imageUrl,
    );
    const voteButton = await screen.findByRole('button', {
      name: 'Голос за A · ставка 1 КУМ',
    });
    fireEvent.click(voteButton);

    await waitFor(() => {
      expect(api.voteSlopDuel).toHaveBeenCalledWith('session-token', 'duel-123', 'A');
    });
    expect(
      await screen.findByText(/Ставка 1 КУМ зарезервирована до результата/),
    ).toBeInTheDocument();
  });

  it('lets a matched player submit a single prompt', async () => {
    window.localStorage.setItem('dyahan.sessionToken', 'session-token');
    const answeringDuel = {
      ...spectatorDuel,
      status: 'ANSWERING' as const,
      yourSide: 'A' as const,
      answerA: null,
      answerB: null,
      yourVote: null,
    };
    api.activeSlopDuel.mockResolvedValue(answeringDuel);
    api.submitSlopDuelAnswer.mockResolvedValue({
      ...answeringDuel,
      answerA: 'Промпт игрока',
    });

    renderPage();

    expect(await screen.findByAltText('Общая картинка для двух игроков')).toHaveAttribute(
      'src',
      answeringDuel.imageUrl,
    );
    fireEvent.change(await screen.findByLabelText('Придумайте промпт'), {
      target: { value: 'Промпт игрока' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Зафиксировать промпт' }));

    await waitFor(() => {
      expect(api.submitSlopDuelAnswer).toHaveBeenCalledWith(
        'session-token',
        'duel-123',
        'Промпт игрока',
      );
    });
  });

  it('restores a watched duel after a page reload', async () => {
    window.localStorage.setItem('dyahan.sessionToken', 'session-token');
    window.localStorage.setItem('dyahan.slopDuel.watchId', 'duel-123');
    api.activeSlopDuel.mockResolvedValue(null);
    api.slopDuel.mockResolvedValue({
      ...spectatorDuel,
      status: 'SETTLED',
      yourVote: 'A',
      winnerSide: 'A',
      settledAt: new Date().toISOString(),
    });

    renderPage();

    expect(
      await screen.findByRole('heading', { name: 'Ваш голос за победителя' }),
    ).toBeInTheDocument();
    expect(await screen.findByAltText('Иллюстрация победы в дуэли')).toHaveAttribute(
      'src',
      expect.stringContaining('duel_win.png'),
    );
    expect(api.slopDuel).toHaveBeenCalledWith('session-token', 'duel-123');
  });

  it('shows loss artwork when the player loses', async () => {
    window.localStorage.setItem('dyahan.sessionToken', 'session-token');
    window.localStorage.setItem('dyahan.slopDuel.watchId', 'duel-123');
    api.activeSlopDuel.mockResolvedValue(null);
    api.slopDuel.mockResolvedValue({
      ...spectatorDuel,
      status: 'SETTLED',
      yourSide: 'A',
      winnerSide: 'B',
      settledAt: new Date().toISOString(),
    });

    renderPage();

    expect(await screen.findByAltText('Иллюстрация поражения в дуэли')).toHaveAttribute(
      'src',
      expect.stringContaining('duel_loss.png'),
    );
  });
});
