export const METRIKA_COUNTER_ID = 115148202;
type RoundGoal =
  'guess_round_started' | 'guess_completed' | 'roulette_round_started' | 'roulette_completed';
type Goal = 'registration_completed' | 'login_completed' | RoundGoal;
type GoalParams = {
  outcome?: 'won' | 'lost' | 'expired' | 'win' | 'loss' | 'green';
  source?: 'server' | 'client_timer';
};
type Metrika = {
  (id: number, method: 'init', options: Record<string, unknown>): void;
  (id: number, method: 'hit', url: string, options: { referer: string }): void;
  (id: number, method: 'reachGoal', goal: Goal, params: GoalParams): void;
  a?: unknown[][];
  l?: number;
};
declare global {
  interface Window {
    ym?: Metrika;
  }
}
let initialized = false;
let lastPage: string | undefined;
const seenRounds = new Set<string>();
const STORAGE_KEY = 'dyahan.analytics.rounds.v1';
const pages = new Set([
  '/',
  '/market',
  '/login',
  '/register',
  '/intro',
  '/profile',
  '/guess',
  '/guess/result',
  '/roulette',
  '/bank',
  '/bank/active',
]);

function send(action: (ym: Metrika) => void): boolean {
  try {
    if (!window.ym) return false;
    action(window.ym);
    return true;
  } catch {
    return false;
  } // Analytics must not interrupt gameplay.
}

export function initAnalytics() {
  const enabled = import.meta.env.VITE_METRIKA_ENABLED;
  if (initialized || enabled === 'false' || (!import.meta.env.PROD && enabled !== 'true')) return;
  initialized = true;
  const queue = ((...args: unknown[]) => {
    queue.a!.push(args);
  }) as Metrika;
  queue.a = [];
  queue.l = Date.now();
  window.ym ??= queue;
  send((ym) =>
    ym(METRIKA_COUNTER_ID, 'init', {
      defer: true,
      webvisor: false,
      clickmap: false,
      trackLinks: false,
      accurateTrackBounce: true,
      url: `${window.location.origin}${pages.has(window.location.pathname) ? window.location.pathname : '/'}`,
      referrer: '',
    }),
  );
  if (!document.getElementById('yandex-metrika')) {
    const script = document.createElement('script');
    script.id = 'yandex-metrika';
    script.async = true;
    script.src = 'https://mc.yandex.ru/metrika/tag.js';
    document.head.appendChild(script);
  }
}

// Only known paths: no query strings, hashes, nicknames, answers or tokens.
export function trackPageView(pathname: string) {
  if (!pages.has(pathname) || lastPage === pathname) return;
  const previous = lastPage;
  if (
    send((ym) =>
      ym(METRIKA_COUNTER_ID, 'hit', `${window.location.origin}${pathname}`, {
        referer: previous ? `${window.location.origin}${previous}` : '',
      }),
    )
  )
    lastPage = pathname;
}
export function trackGoal(goal: Goal, params: GoalParams = {}) {
  send((ym) => ym(METRIKA_COUNTER_ID, 'reachGoal', goal, params));
}

// IDs stay in this tab for deduplication; they are never sent to Metrika.
export function trackRound(goal: RoundGoal, roundId: string, params: GoalParams = {}) {
  const key = `${goal}:${roundId}`;
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]');
    if (Array.isArray(stored))
      stored
        .filter((item): item is string => typeof item === 'string')
        .forEach((item) => seenRounds.add(item));
  } catch {
    /* Storage is optional. */
  }
  if (seenRounds.has(key)) return;
  if (!send((ym) => ym(METRIKA_COUNTER_ID, 'reachGoal', goal, params))) return;
  seenRounds.add(key);
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...seenRounds]));
  } catch {
    /* In-memory deduplication still works. */
  }
}
