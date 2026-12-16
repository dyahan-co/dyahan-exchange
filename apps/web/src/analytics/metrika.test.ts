import { beforeEach, describe, expect, it, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  delete window.ym;
  sessionStorage.clear();
  document.getElementById('yandex-metrika')?.remove();
});

describe('Metrika delivery', () => {
  it('does not load the counter during ordinary local development', async () => {
    const { initAnalytics } = await import('./metrika');
    initAnalytics();
    expect(window.ym).toBeUndefined();
    expect(document.getElementById('yandex-metrika')).toBeNull();
  });

  it('queues events before the script loads and initializes only once', async () => {
    vi.stubEnv('VITE_METRIKA_ENABLED', 'true');
    const { initAnalytics, trackPageView, trackGoal } = await import('./metrika');
    initAnalytics();
    initAnalytics();
    trackPageView('/register');
    trackGoal('registration_completed');
    expect(document.querySelectorAll('#yandex-metrika')).toHaveLength(1);
    expect(window.ym?.a?.map((call) => call[1])).toEqual(['init', 'hit', 'reachGoal']);
    expect(window.ym?.a?.[0][2]).toMatchObject({ defer: true, webvisor: false });
  });

  it('counts SPA navigation once, allows returning, and excludes unknown URLs', async () => {
    window.ym = vi.fn();
    const { trackPageView } = await import('./metrika');
    trackPageView('/');
    trackPageView('/'); // StrictMode effect replay
    trackPageView('/register');
    trackPageView('/'); // real return visit
    trackPageView('/private/nickname');
    expect(window.ym).toHaveBeenCalledTimes(3);
    expect(window.ym).toHaveBeenLastCalledWith(115148202, 'hit', `${location.origin}/`, {
      referer: `${location.origin}/register`,
    });
  });

  it('deduplicates restored rounds across reloads without sending round IDs', async () => {
    window.ym = vi.fn();
    const first = await import('./metrika');
    first.trackRound('guess_round_started', 'private-round-id');
    first.trackRound('guess_round_started', 'private-round-id');
    vi.resetModules();
    const reloaded = await import('./metrika');
    reloaded.trackRound('guess_round_started', 'private-round-id');
    reloaded.trackRound('guess_completed', 'private-round-id', {
      outcome: 'won',
      source: 'server',
    });
    expect(window.ym).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(vi.mocked(window.ym).mock.calls)).not.toContain('private-round-id');
    expect(window.ym).toHaveBeenLastCalledWith(115148202, 'reachGoal', 'guess_completed', {
      outcome: 'won',
      source: 'server',
    });
  });

  it('does not break actions when the counter or storage fails, and permits retry', async () => {
    window.ym = vi.fn(() => {
      throw new Error('blocked');
    });
    const { trackGoal, trackRound, trackPageView } = await import('./metrika');
    expect(() => {
      trackPageView('/guess');
      trackGoal('login_completed');
      trackRound('guess_completed', 'r1', { outcome: 'lost' });
    }).not.toThrow();
    window.ym = vi.fn();
    sessionStorage.setItem('dyahan.analytics.rounds.v1', '{broken');
    trackRound('guess_completed', 'r1', { outcome: 'lost' });
    expect(window.ym).toHaveBeenCalledTimes(1);
  });
});
