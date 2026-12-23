import { Link } from 'react-router-dom';
import { Shell } from '../../app/Shell';
import teamBanner from '../../assets/market-team-banner.png';
import { MiniBalance } from '../MiniBalance';
import { GameCards } from './GameCards';
import { MarketAside } from './MarketAside';
import { MarketChart } from './MarketChart';
import './market-team-banner.css';

export function MarketTerminal({ player = false }: { player?: boolean }) {
  return (
    <Shell>
      <main className="market-content">
        {player ? (
          <div className="market-team-hero">
            <img
              className="market-team-hero-image"
              src={teamBanner}
              width={2172}
              height={724}
              fetchPriority="high"
              alt="Команда Дяхан Exchange с плакатом «Добро пожаловать в Питупишкино»"
            />
            <div className="crumb-row market-team-hero-meta">
              <span>Обзор / Рынок</span>
              <MiniBalance sx={{ border: 0, background: 'none', p: 0 }} />
            </div>
          </div>
        ) : (
          <div className="crumb-row">
            <span>Обзор / Рынок</span>
            <span>Гостевой доступ</span>
          </div>
        )}

        <h1>Рынок КУМcoin</h1>

        <section className="market-grid">
          <MarketChart />
          <MarketAside player={player} />
        </section>

        <GameCards />

        {player && (
          <Link className="market-shortcut" to="/guess">
            Вернуться к угадайке →
          </Link>
        )}
      </main>
    </Shell>
  );
}
