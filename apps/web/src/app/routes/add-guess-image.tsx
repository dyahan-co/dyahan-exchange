import type { RouteObject } from 'react-router-dom';
import { Shell } from '../Shell';
import { AddGuessImagePage } from '../../features/slop-duel/AddGuessImagePage';

export const routes: RouteObject[] = [
  {
    path: '/add-image',
    element: (
      <Shell>
        <AddGuessImagePage />
      </Shell>
    ),
  },
];
