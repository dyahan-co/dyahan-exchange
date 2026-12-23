import type { RouteObject } from 'react-router-dom';
import { RequireAuth } from '../RequireAuth';
import { P2pBook, P2pCreate, P2pTrades, P2pTrade } from '../../features/p2p/Pages';

export const routes: RouteObject[] = [
  {
    path: '/p2p',
    element: (
      <RequireAuth>
        <P2pBook />
      </RequireAuth>
    ),
  },
  {
    path: '/p2p/create',
    element: (
      <RequireAuth>
        <P2pCreate />
      </RequireAuth>
    ),
  },
  {
    path: '/p2p/trades',
    element: (
      <RequireAuth>
        <P2pTrades />
      </RequireAuth>
    ),
  },
  {
    path: '/p2p/trades/:id',
    element: (
      <RequireAuth>
        <P2pTrade />
      </RequireAuth>
    ),
  },
];
