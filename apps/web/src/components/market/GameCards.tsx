import { Link } from 'react-router-dom';

const games = [
  {
    title: 'Слоп-угадайка',
    description: 'Бесплатно · награда +1 КУМ',
    action: 'Играть в угадайку',
    path: '/guess',
    icon: 'guess',
  },
  {
    title: 'Мем-рулетка',
    description: 'Ставка 2 КУМ · случайный исход',
    action: 'Открыть рулетку',
    path: '/roulette',
    icon: 'roulette',
  },
  {
    title: 'Слоп-дуэль',
    description: 'Взнос 5 КУМ · банк 10 КУМ',
    action: 'Найти соперника',
    path: '/slop-duel',
    icon: 'duel',
  },
];

function GameIcon({ icon }: { icon: string }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true">
      {icon === 'guess' && (
        <>
          <rect x="7" y="9" width="26" height="22" rx="3" />
          <circle cx="15" cy="16" r="2" />
          <path d="m9 27 8-8 5 5 4-4 5 6" />
        </>
      )}
      {icon === 'roulette' && (
        <>
          <circle cx="20" cy="20" r="13" />
          <circle cx="20" cy="20" r="4" />
          <path d="M20 7v9m0 8v9M7 20h9m8 0h9M11 11l6 6m6 6 6 6m0-18-6 6m-6 6-6 6" />
        </>
      )}
      {icon === 'duel' && (
        <>
          <circle cx="15" cy="20" r="9" />
          <circle cx="25" cy="20" r="9" />
          <path d="m18 13 4 14" />
        </>
      )}
    </svg>
  );
}

export function GameCards() {
  return (
    <section className="games" id="games">
      <div className="section-title">
        <div>
          <span className="eyebrow">АРЕНА ИГР</span>
          <h2>Выбери свой способ заработать</h2>
        </div>
        <Link className="section-caption section-more" to="/games">
          Все игры <b>↗</b>
        </Link>
      </div>
      <div className="game-list">
        {games.map((game) => (
          <article
            key={game.path}
            className={`game-tile game-tile-${game.icon}`}
            id={game.icon === 'roulette' ? 'p2p' : undefined}
          >
            <span className="game-tile-icon">
              <GameIcon icon={game.icon} />
            </span>
            <h3>{game.title}</h3>
            <p>{game.description}</p>
            <Link className="game-action" to={game.path}>
              {game.action} <b aria-hidden="true">↗</b>
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
