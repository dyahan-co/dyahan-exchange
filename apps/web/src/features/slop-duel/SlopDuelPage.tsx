import { Alert, LinearProgress, TextField } from '@mui/material';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import duelLossImage from '../../assets/slop_duel/duel_loss.png';
import duelTitlecardImage from '../../assets/slop_duel/duel_titlecard.png';
import duelWinImage from '../../assets/slop_duel/duel_win.png';
import { dyahanApi, type SlopDuel, type SlopDuelSummary } from '../../api/dyahanApi';
import { session } from '../../auth/session';
import './slop-duel.css';

const PLAYER_STAKE = 5;
const VOTE_STAKE = 1;
const WATCH_KEY = 'dyahan.slopDuel.watchId';

function messageOf(error: unknown): string {
  return error instanceof Error
    ? error.message
    : 'Не удалось выполнить действие. Попробуйте ещё раз.';
}

function remaining(deadline: string | null, now: number): string {
  if (!deadline) return '—';
  return Math.max(0, Math.ceil((new Date(deadline).getTime() - now) / 1000)).toString();
}

export function SlopDuelPage() {
  const token = session.getToken();
  const [duel, setDuel] = useState<SlopDuel | null>(null);
  const [watchId, setWatchId] = useState<string | null>(() =>
    window.localStorage.getItem(WATCH_KEY),
  );
  const [openDuels, setOpenDuels] = useState<SlopDuelSummary[]>([]);
  const [available, setAvailable] = useState<number | null>(null);
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(Boolean(token));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = async () => {
      try {
        const [active, matches, wallet] = await Promise.all([
          dyahanApi.activeSlopDuel(token),
          dyahanApi.openSlopDuels(token),
          dyahanApi.wallet(token),
        ]);
        if (cancelled) return;

        setError(null);
        setOpenDuels(matches);
        const balance = Number(wallet.availableMinor);
        if (Number.isSafeInteger(balance)) setAvailable(balance);

        if (active) {
          setDuel(active);
          setWatchId(active.duelId);
        } else if (watchId) {
          const watched = await dyahanApi.slopDuel(token, watchId);
          if (!cancelled) setDuel(watched);
        } else {
          setDuel((current) =>
            current && ['SETTLED', 'CANCELLED'].includes(current.status) ? current : null,
          );
        }
      } catch (pollError) {
        if (!cancelled) setError(messageOf(pollError));
      } finally {
        if (!cancelled) {
          setLoading(false);
          timer = setTimeout(() => void poll(), 1500);
        }
      }
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [token, watchId]);

  useEffect(() => {
    if (watchId) window.localStorage.setItem(WATCH_KEY, watchId);
    else window.localStorage.removeItem(WATCH_KEY);
  }, [watchId]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const countdown = useMemo(() => remaining(duel?.deadline ?? null, now), [duel?.deadline, now]);
  const myAnswer =
    duel?.yourSide === 'A' ? duel.answerA : duel?.yourSide === 'B' ? duel.answerB : null;
  const playerCanAnswer =
    duel?.status === 'ANSWERING' && duel.yourSide !== null && myAnswer === null;
  const playerWaiting = duel?.status === 'ANSWERING' && duel.yourSide !== null && myAnswer !== null;
  const canVote = duel?.status === 'VOTING' && duel.yourSide === null && duel.yourVote === null;
  const winnerName =
    duel?.winnerSide === 'A'
      ? duel.playerANickname
      : duel?.winnerSide === 'B'
        ? duel.playerBNickname
        : null;
  const playerWon = duel?.yourSide !== null && duel?.winnerSide === duel?.yourSide;
  const viewerVoteWon =
    duel?.yourSide === null &&
    duel?.yourVote !== null &&
    duel?.winnerSide !== 'DRAW' &&
    duel?.yourVote === duel?.winnerSide;
  const resultIsWin =
    !duel || duel.winnerSide === 'DRAW'
      ? null
      : duel.yourSide
        ? playerWon
        : duel.yourVote
          ? viewerVoteWon
          : null;
  const resultImage =
    duel?.winnerSide === 'DRAW' || resultIsWin === null
      ? duelTitlecardImage
      : resultIsWin
        ? duelWinImage
        : duelLossImage;
  const resultImageAlt =
    duel?.winnerSide === 'DRAW' || resultIsWin === null
      ? 'Иллюстрация арены слоп-дуэлей'
      : resultIsWin
        ? 'Иллюстрация победы в дуэли'
        : 'Иллюстрация поражения в дуэли';
  const resultTone =
    duel?.winnerSide === 'DRAW' ? 'draw' : playerWon || viewerVoteWon ? 'won' : 'lost';
  const resultHeading =
    duel?.winnerSide === 'DRAW'
      ? 'Ничья в дуэли'
      : duel?.yourSide
        ? playerWon
          ? 'Победа в дуэли'
          : 'Поражение в дуэли'
        : duel?.yourVote
          ? viewerVoteWon
            ? 'Ваш голос за победителя'
            : 'Ваш голос не совпал'
          : 'Дуэль завершена';
  const resultKicker =
    duel?.winnerSide === 'DRAW'
      ? 'СТАВКИ ВОЗВРАЩЕНЫ'
      : duel?.yourSide
        ? playerWon
          ? 'ВЫ ПОБЕДИЛИ'
          : 'ПОБЕДИЛ СОПЕРНИК'
        : duel?.yourVote
          ? viewerVoteWon
            ? 'ВАШ ГОЛОС ПОБЕДИЛ'
            : 'ВАШ ГОЛОС НЕ УГАДАЛ'
          : 'РЕЗУЛЬТАТ ДУЭЛИ';

  async function perform(action: () => Promise<SlopDuel>) {
    setBusy(true);
    setError(null);
    try {
      const next = await action();
      setDuel(next);
      setWatchId(next.duelId);
    } catch (actionError) {
      setError(messageOf(actionError));
    } finally {
      setBusy(false);
    }
  }

  function joinQueue() {
    if (!token) return;
    void perform(() => dyahanApi.joinSlopDuelQueue(token));
  }

  function cancelQueue() {
    if (!token) return;
    void perform(() => dyahanApi.cancelSlopDuelQueue(token));
  }

  function submitAnswer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !duel) return;
    void perform(() => dyahanApi.submitSlopDuelAnswer(token, duel.duelId, answer));
  }

  function vote(side: 'A' | 'B') {
    if (!token || !duel) return;
    void perform(() => dyahanApi.voteSlopDuel(token, duel.duelId, side));
  }

  async function watch(duelId: string) {
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const next = await dyahanApi.slopDuel(token, duelId);
      setDuel(next);
      setWatchId(duelId);
    } catch (watchError) {
      setError(messageOf(watchError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="slop-duel-page">
      <div className="slop-duel-meta">
        <p>
          <Link to="/games">Игры</Link> / Слоп-дуэль
        </p>
        <p>Доступно: {available === null ? '—' : `${available} КУМ`}</p>
      </div>

      <h1>Слоп-дуэли</h1>

      {!token ? (
        <section className="duel-panel duel-login">
          <h2>Войдите, чтобы играть</h2>
          <p>Для участия в дуэли нужен аккаунт и игровой баланс.</p>
          <Link className="duel-button primary" to="/login">
            Войти
          </Link>
        </section>
      ) : (
        <>
          {error && (
            <Alert severity="error" className="duel-alert" onClose={() => setError(null)}>
              {error}
            </Alert>
          )}

          {loading && !duel && (
            <section className="duel-panel duel-loading" aria-label="Загрузка дуэлей">
              <LinearProgress />
              <p>Подключаемся к арене…</p>
            </section>
          )}

          {!duel && !loading && (
            <section className="duel-panel duel-hero">
              <div className="duel-hero-copy">
                <h2>Сыграть один на один</h2>
                <p>
                  Одна картинка. Два промпта.
                  <br />
                  Победителя выбирают зрители.
                </p>

                <div className="duel-stats">
                  <div>
                    <small>ВЗНОС</small>
                    <strong>5 КУМ</strong>
                  </div>
                  <div>
                    <small>БАНК</small>
                    <strong>10 КУМ</strong>
                  </div>
                  <div>
                    <small>ПОИСК</small>
                    <strong>ДО 60 СЕК.</strong>
                  </div>
                </div>

                <div className="duel-hero-actions">
                  <button
                    className="duel-button primary"
                    disabled={busy || (available ?? 0) < PLAYER_STAKE}
                    onClick={joinQueue}
                  >
                    {busy ? 'Подключаем…' : 'Найти соперника'}
                  </button>
                  <span>или смотрите дуэли ниже</span>
                </div>
                {available !== null && available < PLAYER_STAKE && (
                  <small className="duel-hint">Для участия нужно минимум 5 КУМ.</small>
                )}
              </div>
              <img src={duelTitlecardImage} alt="Иллюстрация арены слоп-дуэлей" />
            </section>
          )}

          {duel?.status === 'WAITING' && (
            <section className="duel-panel duel-waiting">
              <span className="duel-eyebrow">ПОИСК СОПЕРНИКА</span>
              <h2>Взнос 5 КУМ зарезервирован</h2>
              <p>Как только соперник найдётся, у вас будет 60 секунд, чтобы придумать промпт.</p>
              <div className="duel-progress">
                <span
                  style={{ width: `${Math.min(100, ((60 - Number(countdown)) / 60) * 100)}%` }}
                />
              </div>
              <strong>Осталось {countdown} сек.</strong>
              <button className="duel-button secondary" disabled={busy} onClick={cancelQueue}>
                Отменить поиск
              </button>
            </section>
          )}

          {duel && ['ANSWERING', 'VOTING'].includes(duel.status) && (
            <section className="duel-stage">
              <div className="duel-stage-heading">
                <div>
                  <p className="duel-breadcrumb">Слоп-дуэль / #{duel.duelId.slice(0, 8)}</p>
                  <h2>{duel.status === 'ANSWERING' ? 'Ваш промпт' : 'Выберите лучший промпт'}</h2>
                  <p>Общая картинка для двух игроков</p>
                </div>
                <div className="duel-timer">
                  <small>{duel.status === 'ANSWERING' ? 'ОСТАЛОСЬ НА ОТВЕТ' : 'ГОЛОСОВАНИЕ'}</small>
                  <strong>00:{countdown.padStart(2, '0')}</strong>
                </div>
              </div>

              {duel.status === 'ANSWERING' ? (
                <div className="duel-answer-layout">
                  <img
                    className="duel-prompt-image"
                    src={duel.imageUrl}
                    alt="Общая картинка для двух игроков"
                  />
                  <div className="duel-answer-form">
                    <p className="duel-eyebrow">
                      {duel.yourSide
                        ? `СОПЕРНИК: ${duel.yourSide === 'A' ? duel.playerBNickname : duel.playerANickname}`
                        : 'РАУНД ИДЁТ'}
                    </p>
                    {playerCanAnswer ? (
                      <form onSubmit={submitAnswer}>
                        <TextField
                          fullWidth
                          multiline
                          minRows={3}
                          maxRows={5}
                          label="Придумайте промпт"
                          placeholder="Опишите, что происходит на картинке…"
                          value={answer}
                          onChange={(event) => setAnswer(event.target.value.slice(0, 280))}
                          inputProps={{ maxLength: 280 }}
                          helperText={`${answer.length}/280`}
                          disabled={busy}
                        />
                        <button className="duel-button primary" disabled={busy || !answer.trim()}>
                          {busy ? 'Отправляем…' : 'Зафиксировать промпт'}
                        </button>
                      </form>
                    ) : (
                      <div className="duel-wait-message" role="status">
                        {playerWaiting
                          ? `Ваш промпт «${myAnswer}» зафиксирован. Ждём второго игрока…`
                          : 'Игроки придумывают промпты. Голосование начнётся после двух ответов.'}
                      </div>
                    )}
                    <p className="duel-small-note">
                      {duel.yourSide
                        ? 'После отправки изменить ответ нельзя.'
                        : 'Ставки и голосование откроются после ответов игроков.'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="duel-voting-layout">
                  <img
                    className="duel-vote-image"
                    src={duel.imageUrl}
                    alt="Общая картинка для голосования"
                  />
                  <div className="duel-entries">
                    <article>
                      <small>ИГРОК A · {duel.playerANickname}</small>
                      <p>{duel.answerA}</p>
                      <strong>{duel.votesA} голосов</strong>
                      <button
                        className="duel-button secondary"
                        disabled={!canVote || busy}
                        onClick={() => vote('A')}
                      >
                        {duel.yourVote === 'A'
                          ? 'Ваш голос'
                          : `Голос за A · ставка ${VOTE_STAKE} КУМ`}
                      </button>
                    </article>
                    <article>
                      <small>ИГРОК B · {duel.playerBNickname}</small>
                      <p>{duel.answerB}</p>
                      <strong>{duel.votesB} голосов</strong>
                      <button
                        className="duel-button secondary"
                        disabled={!canVote || busy}
                        onClick={() => vote('B')}
                      >
                        {duel.yourVote === 'B'
                          ? 'Ваш голос'
                          : `Голос за B · ставка ${VOTE_STAKE} КУМ`}
                      </button>
                    </article>
                    {duel.yourSide && (
                      <p className="duel-small-note">
                        Участники дуэли не голосуют. Зрительские ставки резервируются до результата.
                      </p>
                    )}
                    {duel.yourVote && (
                      <p className="duel-small-note" role="status">
                        Голос принят. Ставка 1 КУМ зарезервирована до результата.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {duel?.status === 'SETTLED' && (
            <section className={`duel-result ${resultTone}`}>
              <p className="duel-breadcrumb">Слоп-дуэль / Результат</p>
              <h2>{resultHeading}</h2>
              <div className="duel-result-grid">
                <div>
                  <span className="duel-eyebrow">{resultKicker}</span>
                  <h3>{winnerName ?? 'Голоса разделились поровну'}</h3>
                  <p>
                    «
                    {duel.winnerSide === 'A'
                      ? duel.answerA
                      : duel.winnerSide === 'B'
                        ? duel.answerB
                        : 'Голоса разделились поровну'}
                    »
                  </p>
                  <div className="duel-result-stats">
                    <div>
                      <small>ГОЛОСА A / B</small>
                      <strong>
                        {duel.votesA} : {duel.votesB}
                      </strong>
                    </div>
                    <div>
                      <small>БАНК ДУЭЛИ</small>
                      <strong>{duel.winnerSide === 'DRAW' ? '10 КУМ' : '10 КУМ'}</strong>
                    </div>
                    <div>
                      <small>{duel.yourSide ? 'ВАШ РЕЗУЛЬТАТ' : 'ВАШ ГОЛОС'}</small>
                      <strong>
                        {duel.yourSide
                          ? duel.winnerSide === 'DRAW'
                            ? 'ВОЗВРАТ'
                            : duel.winnerSide === duel.yourSide
                              ? '+5 КУМ'
                              : '−5 КУМ'
                          : duel.yourVote
                            ? viewerVoteWon
                              ? 'ВЫИГРЫШ'
                              : 'СТАВКА'
                            : 'ЗРИТЕЛЬ'}
                      </strong>
                    </div>
                  </div>
                  <p className="duel-small-note">
                    {duel.winnerSide === 'DRAW'
                      ? 'При ничьей или отсутствии зрительских голосов взносы возвращаются.'
                      : 'Итоговый баланс можно проверить в кошельке.'}
                  </p>
                  <div className="duel-result-actions">
                    <button className="duel-button primary" disabled={busy} onClick={joinQueue}>
                      Новая дуэль
                    </button>
                    <Link className="duel-button secondary" to="/market">
                      Рынок
                    </Link>
                  </div>
                </div>
                <img src={resultImage} alt={resultImageAlt} />
              </div>
            </section>
          )}

          {duel?.status === 'CANCELLED' && (
            <section className="duel-panel duel-cancelled">
              <h2>Соперник не найден</h2>
              <p>Поиск завершён, взнос возвращён.</p>
              <button className="duel-button primary" disabled={busy} onClick={joinQueue}>
                Попробовать ещё раз
              </button>
            </section>
          )}

          <section className="duel-open-section">
            <div className="duel-section-heading">
              <h2>Открытые дуэли</h2>
              <span>{openDuels.length} в эфире</span>
            </div>
            {openDuels.length === 0 ? (
              <p className="duel-empty">
                Сейчас нет открытых дуэлей. Найдите соперника и начните игру.
              </p>
            ) : (
              <div className="duel-open-list">
                <div className="duel-open-head">
                  <span>ИГРОКИ</span>
                  <span>ЭТАП</span>
                  <span>ЗРИТЕЛИ</span>
                  <span />
                </div>
                {openDuels.map((match) => (
                  <div className="duel-open-row" key={match.duelId}>
                    <strong>
                      {match.playerANickname} / {match.playerBNickname}
                    </strong>
                    <span>{match.status === 'VOTING' ? 'Голосование' : 'Пишут промпты'}</span>
                    <span>{match.spectatorCount}</span>
                    <button
                      className="duel-button secondary"
                      disabled={busy}
                      onClick={() => void watch(match.duelId)}
                    >
                      Смотреть
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <p className="duel-disclaimer">
        Учебный проект. КУМ и д₽ — игровые единицы. Реальных платежей нет.
      </p>
    </main>
  );
}
