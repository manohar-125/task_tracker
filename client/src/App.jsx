import { useCallback, useEffect, useState } from 'react';
import {
  clearStoredSession,
  getStoredSession,
  saveStoredSession,
  wakeUpServer,
} from './api.js';
import Login from './components/Login.jsx';
import Dashboard from './components/Dashboard.jsx';

const KEEP_ALIVE_INTERVAL_MS = 10 * 60 * 1000;

export default function App() {
  const [session, setSession] = useState(() => getStoredSession());

  useEffect(() => {
    if (!session) {
      wakeUpServer();
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        wakeUpServer();
      }
    }

    const keepAliveTimer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        wakeUpServer({ force: true });
      }
    }, KEEP_ALIVE_INTERVAL_MS);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      clearInterval(keepAliveTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [session]);

  function handleLoginSuccess(nextSession) {
    saveStoredSession(nextSession.token, nextSession.user);
    setSession(nextSession);
  }

  const handleLogout = useCallback(() => {
    clearStoredSession();
    setSession(null);
  }, []);

  if (!session) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  return <Dashboard session={session} onLogout={handleLogout} />;
}
