import type { RouteObject } from 'react-router-dom';
import { GamesPage } from '../../pages/GamesPage';

export const routes: RouteObject[] = [{ path: '/games', element: <GamesPage /> }];
