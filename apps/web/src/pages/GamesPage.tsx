import { Link } from 'react-router-dom';
import { Shell } from '../app/Shell';
import { MiniBalance } from '../components/MiniBalance';
import backgammonArtwork from '../assets/games-backgammon-hero.png';
import './feature-pages.css';
import './games-hero.css';

const games = [
  {
    number: '01',
    tag: 'БЕЗ РИСКА',
    title: 'Слоп-угадайка',
    description:
      'Бесплатный раунд с картинкой и ограниченным временем. Верный ответ приносит 1 КУМ.',
    action: 'Играть в угадайку',
    to: '/guess',
  },
  {
    number: '02',
    tag: 'УДАЧА',
    title: 'Мем-рулетка',
    description: 'Красное, чёрное и одна зелёная семёрка. Ставка 2 КУМ и случайный исход.',
    action: 'Открыть рулетку',
    to: '/roulette',
  },
  {
    number: '03',
    tag: 'СОПЕРНИКИ',
    title: 'Слоп-дуэль',
    description:
      'Одна картинка и два промпта. Взнос 5 КУМ, банк 10 КУМ, победителя выбирают зрители.',
    action: 'Найти соперника',
    to: '/slop-duel',
  },
];

export function GamesPage() {
  return (
    <Shell>
      <main className="feature-page games-page">
        <div className="feature-kicker-row">
          <p className="feature-breadcrumb">
            ИГРЫ <span>/</span> АРЕНА
          </p>
          <MiniBalance />
        </div>
        <section className="games-hero">
          <div className="games-hero-copy">
            <p className="feature-eyebrow">АРЕНА ИГР</p>
            <h1>
              Выбери свой способ
              <br />
              заработать<span>.</span>
            </h1>
            <p className="feature-lead">
              Все игры Дяхан Exchange в одном месте. Играй на игровые КУМ, следи за балансом и
              возвращайся за новыми раундами.
            </p>
          </div>
          <div className="games-hero-artwork">
            <img
              src={backgammonArtwork}
              width={1672}
              height={941}
              alt="Дяхан и его соперник играют в нарды золотыми КУМкоинами"
              decoding="async"
            />
          </div>
        </section>
        <section className="games-section" aria-labelledby="games-list-title">
          <div className="feature-section-heading">
            <div>
              <p className="feature-eyebrow">РЕЖИМЫ</p>
              <h2 id="games-list-title">Доступные игры</h2>
            </div>
            <span>3 РЕЖИМА</span>
          </div>
          <div className="games-grid">
            {games.map((game) => (
              <article className="games-card" key={game.number}>
                <span className="game-index">
                  {game.number} / {game.tag}
                </span>
                <h3>{game.title}</h3>
                <p>{game.description}</p>
                <Link className="feature-button primary games-card-action" to={game.to}>
                  {game.action} <span aria-hidden="true">↗</span>
                </Link>
              </article>
            ))}
          </div>
        </section>
        <div className="games-bottom">
          <Link to="/market">← Вернуться на рынок</Link>
        </div>
      </main>
    </Shell>
  );
}

export default GamesPage;
