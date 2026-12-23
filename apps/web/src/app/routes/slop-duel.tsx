import type { RouteObject } from 'react-router-dom';
import { Shell } from '../Shell';
import { SlopDuelPage } from '../../features/slop-duel/SlopDuelPage';

export const routes: RouteObject[] = [
  {
    path: '/slop-duel',
    element: (
      <Shell>
        <SlopDuelPage />
      </Shell>
    ),
  },
];
