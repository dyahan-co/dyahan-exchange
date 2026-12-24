import type { RouteObject } from 'react-router-dom';
import { ChatPage } from '../../features/chat/ChatPage';
import { RequireAuth } from '../RequireAuth';

export const routes: RouteObject[] = ['/chat', '/chat/:threadId', '/chat/trade/:tradeId'].map(
  (path) => ({
    path,
    element: (
      <RequireAuth>
        <ChatPage />
      </RequireAuth>
    ),
  }),
);
