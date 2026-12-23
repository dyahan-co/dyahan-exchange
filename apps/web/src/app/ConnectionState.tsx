import { useEffect, useState } from 'react';
import { InterfaceStatePage } from '../pages/InterfaceStatePage';

export function ConnectionState() {
  const [lost, setLost] = useState(false);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    const onLost = () => setLost(true);
    window.addEventListener('offline', onLost);
    window.addEventListener('dyahan:connection-lost', onLost);
    if (!navigator.onLine) onLost();
    return () => {
      window.removeEventListener('offline', onLost);
      window.removeEventListener('dyahan:connection-lost', onLost);
    };
  }, []);

  async function retry() {
    if (retrying) return;
    setRetrying(true);
    try {
      const base = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');
      const response = await fetch(`${base}/api/health`, { cache: 'no-store' });
      if (response.ok && (await response.json()).status === 'ok') {
        setLost(false);
        window.location.reload();
      }
    } catch {
      // Keep the connection screen visible until the gateway responds.
    } finally {
      setRetrying(false);
    }
  }

  return lost ? (
    <div
      className="connection-state-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Соединение потеряно"
    >
      <InterfaceStatePage state="offline" onRetry={() => void retry()} retrying={retrying} />
    </div>
  ) : null;
}
