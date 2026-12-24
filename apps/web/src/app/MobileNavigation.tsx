import { useLocation, useNavigate } from 'react-router-dom';
import './mobile-navigation.css';

export function MobileNavigation({ marketPath }: { marketPath: string }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  let selected = '';

  if (pathname === '/' || pathname.startsWith('/market')) {
    selected = marketPath;
  } else if (
    ['/games', '/guess', '/roulette', '/slop-duel'].some(
      (path) => pathname === path || pathname.startsWith(path + '/'),
    )
  ) {
    selected = '/games';
  } else if (pathname.startsWith('/p2p')) {
    selected = '/p2p';
  } else if (pathname.startsWith('/chat')) {
    selected = '/chat';
  } else if (pathname.startsWith('/bank')) {
    selected = '/bank';
  } else if (pathname.startsWith('/shameboard')) {
    selected = '/shameboard';
  } else if (pathname.startsWith('/profile')) {
    selected = '/profile';
  }

  return (
    <div className="mobile-navigation">
      <select
        aria-label="Выбрать раздел"
        value={selected}
        onChange={(event) => navigate(event.target.value)}
      >
        <option value="" disabled>
          Выбрать раздел
        </option>
        <option value={marketPath}>Рынок</option>
        <option value="/games">Игры</option>
        <option value="/p2p">P2P</option>
        <option value="/chat">Чат</option>
        <option value="/bank">Банк</option>
        <option value="/shameboard">Доска позора</option>
        <option value="/profile">Профиль</option>
      </select>
    </div>
  );
}
