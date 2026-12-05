import { useEffect, useState } from 'react';
import { subscribeServerStatus, wakeUpServer } from '../api.js';

function getWakingHint(elapsedSeconds) {
  if (elapsedSeconds >= 40) {
    return 'Almost there — finishing server startup and database connection.';
  }
  return 'Free-tier servers sleep when idle and usually wake up within 30–60s.';
}

export default function ServerWakeBanner({ onRecovered }) {
  const [serverState, setServerState] = useState({ status: 'idle', elapsedSeconds: 0 });
  const [isRetrying, setIsRetrying] = useState(false);

  useEffect(() => {
    return subscribeServerStatus(setServerState);
  }, []);

  if (serverState.status === 'idle') {
    return null;
  }

  async function handleRetry() {
    setIsRetrying(true);
    try {
      const ok = await wakeUpServer({ force: true });
      if (ok && onRecovered) {
        onRecovered();
      }
    } finally {
      setIsRetrying(false);
    }
  }

  if (serverState.status === 'ready') {
    return (
      <div className="success-banner server-banner" role="status" aria-live="polite">
        Backend server is ready.
      </div>
    );
  }

  if (serverState.status === 'unreachable') {
    return (
      <div className="error-banner server-banner server-banner-row" role="alert">
        <span>Backend server is not responding yet.</span>
        <button
          type="button"
          className="btn btn-compact"
          disabled={isRetrying}
          onClick={handleRetry}
        >
          {isRetrying ? 'Retrying...' : 'Retry Connection'}
        </button>
      </div>
    );
  }

  return (
    <div className="info-banner server-banner" role="status" aria-live="polite">
      <div className="server-banner-header">
        <span className="server-pulse" aria-hidden="true" />
        <strong>
          Starting backend server…{' '}
          <span className="tabular-nums">({serverState.elapsedSeconds}s)</span>
        </strong>
      </div>
      <div className="server-banner-subtext">{getWakingHint(serverState.elapsedSeconds)}</div>
    </div>
  );
}
