import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, dyahanApi, type AddedGuessQuestion } from '../../api/dyahanApi';
import { session } from '../../auth/session';
import './slop-duel.css';

export function AddGuessImagePage() {
  const token = session.getToken();
  const [image, setImage] = useState<File | null>(null);
  const [answer, setAnswer] = useState('');
  const [hint, setHint] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AddedGuessQuestion | null>(null);

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    setImage(event.target.files?.[0] ?? null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) {
      setError('Сначала войдите в аккаунт.');
      return;
    }
    if (!image) {
      setError('Выберите изображение.');
      return;
    }

    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const added = await dyahanApi.uploadGuessQuestion(token, { image, answer, hint });
      setResult(added);
      setAnswer('');
      setHint('');
      setImage(null);
      event.currentTarget.reset();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Не удалось загрузить изображение.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="slop-duel-page">
      <section className="duel-panel duel-hero" style={{ maxWidth: 760, margin: '0 auto' }}>
        <div className="duel-hero-copy" style={{ width: '100%' }}>
          <p className="duel-eyebrow">БАЗА ИЗОБРАЖЕНИЙ</p>
          <h1>Добавить изображение в базу</h1>
          <p className="duel-hero-lead">
            Служебная страница для тестирования. Загружает изображение, ответ и подсказку в базу
            (guess_questions). Эти записи используются играми (например, «Угадай» и слоп-дуэль).
          </p>

          {!token && (
            <p className="duel-error" role="alert">
              Нужна авторизация. <Link to="/login">Войти</Link>
            </p>
          )}

          {error && (
            <p className="duel-error" role="alert">
              {error}
            </p>
          )}

          {result && (
            <div className="duel-vote-callout" role="status" style={{ marginBottom: 16 }}>
              <span className="duel-eyebrow">ЗАГРУЖЕНО</span>
              <p style={{ margin: '8px 0' }}>
                ID: <code>{result.id}</code>
              </p>
              <p style={{ margin: '8px 0' }}>
                Ответ (нормализованный): <strong>{result.answerNormalized}</strong>
              </p>
              <p style={{ margin: '8px 0' }}>Подсказка: {result.hint}</p>
              <img
                src={result.imageUrl}
                alt="Загруженное изображение"
                style={{ maxWidth: '100%', borderRadius: 8, marginTop: 8 }}
              />
            </div>
          )}

          <form onSubmit={submit} className="duel-answer-form">
            <label className="duel-answer-field">
              <span>Изображение (PNG/JPEG, до 5 МБ)</span>
              <input
                name="image"
                type="file"
                accept="image/png,image/jpeg"
                onChange={onFileChange}
                required
                disabled={busy || !token}
                style={{ padding: '10px 0' }}
              />
            </label>

            <label className="duel-answer-field">
              <span>Ответ</span>
              <input
                name="answer"
                type="text"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Например: кот"
                required
                maxLength={240}
                disabled={busy || !token}
              />
            </label>

            <label className="duel-answer-field">
              <span>Подсказка</span>
              <input
                name="hint"
                type="text"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                placeholder="Например: домашнее животное"
                required
                maxLength={240}
                disabled={busy || !token}
              />
            </label>

            <div className="duel-hero-actions">
              <button className="duel-button primary" type="submit" disabled={busy || !token}>
                {busy ? 'Загрузка...' : 'Загрузить'}
              </button>
              <Link className="duel-button secondary" to="/slop-duel">
                К дуэлям
              </Link>
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}
