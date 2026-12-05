const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

const TOKEN_STORAGE_KEY = 'site_tracker_token';
const USER_STORAGE_KEY = 'site_tracker_user';

const SLOW_REQUEST_THRESHOLD_MS = 2500;
const READY_BANNER_DURATION_MS = 2500;
const COLD_START_RETRY_WINDOW_MS = 75000;
const RETRY_DELAY_MS = 3000;
const PER_ATTEMPT_TIMEOUT_MS = 45000;
const HEALTH_FRESH_WINDOW_MS = 5 * 60 * 1000;
const RETRYABLE_GATEWAY_STATUSES = new Set([502, 503, 504]);

const listeners = new Set();
let serverState = { status: 'idle', elapsedSeconds: 0 };
let activeRequests = 0;
let firstRequestStartedAt = null;
let slowRequestTimer = null;
let tickTimer = null;
let readyResetTimer = null;
let lastReadyAt = 0;
let activeWakePromise = null;

function setServerState(nextState) {
  if (
    serverState.status === nextState.status &&
    serverState.elapsedSeconds === nextState.elapsedSeconds
  ) {
    return;
  }
  serverState = nextState;
  for (const listener of listeners) {
    listener(serverState);
  }
}

function clearRequestTimers() {
  if (slowRequestTimer) {
    clearTimeout(slowRequestTimer);
    slowRequestTimer = null;
  }
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
}

function beginTrackedRequest() {
  if (readyResetTimer) {
    clearTimeout(readyResetTimer);
    readyResetTimer = null;
  }

  activeRequests += 1;
  if (activeRequests === 1) {
    firstRequestStartedAt = Date.now();
    if (serverState.status !== 'idle') {
      setServerState({ status: 'idle', elapsedSeconds: 0 });
    }

    slowRequestTimer = setTimeout(() => {
      if (activeRequests <= 0 || !firstRequestStartedAt) {
        return;
      }
      const updateElapsed = () => {
        if (activeRequests <= 0 || !firstRequestStartedAt) {
          return;
        }
        const elapsedSeconds = Math.max(
          1,
          Math.floor((Date.now() - firstRequestStartedAt) / 1000)
        );
        setServerState({ status: 'waking', elapsedSeconds });
      };
      updateElapsed();
      tickTimer = setInterval(updateElapsed, 1000);
    }, SLOW_REQUEST_THRESHOLD_MS);
  }
}

function endTrackedRequest({ succeeded = false, unreachable = false } = {}) {
  activeRequests = Math.max(0, activeRequests - 1);
  if (succeeded) {
    lastReadyAt = Date.now();
  }

  if (activeRequests > 0) {
    return;
  }

  clearRequestTimers();
  firstRequestStartedAt = null;

  if (unreachable) {
    setServerState({ status: 'unreachable', elapsedSeconds: 0 });
    return;
  }

  if (succeeded && serverState.status === 'waking') {
    setServerState({ status: 'ready', elapsedSeconds: 0 });
    readyResetTimer = setTimeout(() => {
      setServerState({ status: 'idle', elapsedSeconds: 0 });
    }, READY_BANNER_DURATION_MS);
    return;
  }

  setServerState({ status: 'idle', elapsedSeconds: 0 });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

async function fetchWithAttemptTimeout(url, options) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), PER_ATTEMPT_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchWithColdStartRetry(url, options) {
  if (isOffline()) {
    const offlineError = new Error('You appear to be offline. Check your internet connection.');
    offlineError.isNetworkError = true;
    throw offlineError;
  }

  const deadline = Date.now() + COLD_START_RETRY_WINDOW_MS;
  let lastError = null;

  while (true) {
    try {
      const response = await fetchWithAttemptTimeout(url, options);
      if (!RETRYABLE_GATEWAY_STATUSES.has(response.status)) {
        return response;
      }
      lastError = new Error(`Backend is still starting (${response.status}).`);
      lastError.status = response.status;
    } catch (err) {
      if (isOffline()) {
        const offlineError = new Error('You appear to be offline. Check your internet connection.');
        offlineError.isNetworkError = true;
        throw offlineError;
      }
      lastError = err;
    }

    if (Date.now() + RETRY_DELAY_MS >= deadline) {
      const timeoutError = new Error(
        'Backend server took too long to respond. Please try again in a few seconds.'
      );
      timeoutError.isUnreachable = true;
      timeoutError.cause = lastError;
      throw timeoutError;
    }

    await sleep(RETRY_DELAY_MS);
  }
}

/**
 * Subscribe to backend wake-up / cold-start status updates.
 * @param {(state: { status: 'idle' | 'waking' | 'ready' | 'unreachable', elapsedSeconds: number }) => void} listener
 */
export function subscribeServerStatus(listener) {
  listeners.add(listener);
  listener(serverState);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Ping /api/health to wake a sleeping backend (e.g. Render free tier).
 * Deduplicates concurrent calls and skips when recently confirmed ready.
 * @param {{ force?: boolean }} [options]
 * @returns {Promise<boolean>}
 */
export function wakeUpServer({ force = false } = {}) {
  if (!force && lastReadyAt && Date.now() - lastReadyAt < HEALTH_FRESH_WINDOW_MS) {
    return Promise.resolve(true);
  }

  if (activeWakePromise) {
    return activeWakePromise;
  }

  activeWakePromise = (async () => {
    beginTrackedRequest();
    try {
      const response = await fetchWithColdStartRetry(`${API_BASE_URL}/api/health`, {
        method: 'GET',
      });
      if (!response.ok) {
        throw new Error(`Health check failed (${response.status})`);
      }
      endTrackedRequest({ succeeded: true });
      return true;
    } catch (err) {
      endTrackedRequest({ unreachable: Boolean(err?.isUnreachable) });
      return false;
    } finally {
      activeWakePromise = null;
    }
  })();

  return activeWakePromise;
}

export function getStoredSession() {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  const rawUser = localStorage.getItem(USER_STORAGE_KEY);
  if (!token || !rawUser) {
    return null;
  }
  try {
    return { token, user: JSON.parse(rawUser) };
  } catch {
    return null;
  }
}

export function saveStoredSession(token, user) {
  localStorage.setItem(TOKEN_STORAGE_KEY, token);
  localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
}

export function clearStoredSession() {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
  localStorage.removeItem(USER_STORAGE_KEY);
}

async function apiRequest(path, { method = 'GET', body, token, isFormData = false } = {}) {
  if (activeWakePromise) {
    await activeWakePromise;
  }

  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  beginTrackedRequest();
  let succeeded = false;
  let unreachable = false;

  try {
    const response = await fetchWithColdStartRetry(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }

    succeeded = true;
    return data;
  } catch (err) {
    if (err?.isUnreachable) {
      unreachable = true;
    }
    throw err;
  } finally {
    endTrackedRequest({ succeeded, unreachable });
  }
}

export function login(email, password) {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
}

export function register(name, email, password, confirmPassword) {
  return apiRequest('/api/auth/register', {
    method: 'POST',
    body: { name, email, password, confirmPassword },
  });
}

export function fetchTasks(token) {
  return apiRequest('/api/tasks', { token });
}

export function updateTaskStatus(token, taskId, status, comment) {
  return apiRequest(`/api/tasks/${taskId}/status`, {
    method: 'PATCH',
    token,
    body: { status, comment },
  });
}

export function uploadTaskPhoto(token, taskId, file, comment) {
  const formData = new FormData();
  formData.append('photo', file);
  if (comment && comment.trim()) {
    formData.append('comment', comment.trim());
  }
  return apiRequest(`/api/tasks/${taskId}/photos`, {
    method: 'POST',
    token,
    body: formData,
    isFormData: true,
  });
}

export function deleteTaskPhoto(token, taskId, photoId) {
  return apiRequest(`/api/tasks/${taskId}/photos/${photoId}`, {
    method: 'DELETE',
    token,
  });
}
