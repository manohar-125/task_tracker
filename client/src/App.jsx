import { useCallback, useState } from 'react';
import {
  clearStoredSession,
  getStoredSession,
  saveStoredSession,
} from './api.js';
import Login from './components/Login.jsx';
import Dashboard from './components/Dashboard.jsx';

export default function App() {
  const [session, setSession] = useState(() => getStoredSession());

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
