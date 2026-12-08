import { useState } from 'react';
import { login, register } from '../api.js';
import ServerWakeBanner from './ServerWakeBanner.jsx';

export default function Login({ onLoginSuccess }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isRegister = mode === 'register';

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
    setSuccessMessage('');
    setPassword('');
    setConfirmPassword('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSuccessMessage('');

    const trimmedEmail = email.trim();

    if (isRegister) {
      const trimmedName = name.trim();
      if (!trimmedName || !trimmedEmail || !password || !confirmPassword) {
        setError('Please fill in name, email, and both password fields.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }

      setIsSubmitting(true);
      try {
        await register(trimmedName, trimmedEmail, password, confirmPassword);
        setName('');
        setEmail(trimmedEmail);
        setPassword('');
        setConfirmPassword('');
        setMode('login');
        setSuccessMessage('Account created. You can now sign in.');
      } catch (err) {
        setError(err.message || 'Could not create account.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!trimmedEmail || !password) {
      setError('Please enter both email and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const data = await login(trimmedEmail, password);
      onLoginSuccess({ token: data.token, user: data.user });
    } catch (err) {
      setError(err.message || 'Login failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-box" aria-labelledby="login-heading">
        <h1 id="login-heading" className="login-title">
          Site Pending Works
        </h1>
        <p className="login-subtitle">
          {isRegister ? 'Create a new team account' : 'Sign in with your team account'}
        </p>

        <ServerWakeBanner />

        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}

        {successMessage && (
          <div className="success-banner" role="status">
            {successMessage}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {isRegister && (
            <div className="form-field">
              <label className="form-label" htmlFor="register-name">
                Name
              </label>
              <input
                id="register-name"
                type="text"
                className="text-input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                required
              />
            </div>
          )}

          <div className="form-field">
            <label className="form-label" htmlFor="login-email">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              className="text-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>

          <div className="form-field">
            <label className="form-label" htmlFor="login-password">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              className="text-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              required
            />
          </div>

          {isRegister && (
            <div className="form-field">
              <label className="form-label" htmlFor="register-confirm-password">
                Confirm Password
              </label>
              <input
                id="register-confirm-password"
                type="password"
                className="text-input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-full"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? isRegister
                ? 'Creating Account...'
                : 'Signing In...'
              : isRegister
                ? 'Create Account'
                : 'Sign In'}
          </button>
        </form>

        <div className="login-switch">
          {isRegister ? (
            <button
              type="button"
              className="btn btn-full"
              onClick={() => switchMode('login')}
            >
              Back to Sign In
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-full"
              onClick={() => switchMode('register')}
            >
              Add New User
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
