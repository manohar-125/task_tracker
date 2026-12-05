const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

const TOKEN_STORAGE_KEY = 'site_tracker_token';
const USER_STORAGE_KEY = 'site_tracker_user';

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
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (!isFormData && body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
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

  return data;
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

export function updateTaskStatus(token, taskId, status) {
  return apiRequest(`/api/tasks/${taskId}/status`, {
    method: 'PATCH',
    token,
    body: { status },
  });
}

export function uploadTaskPhoto(token, taskId, file) {
  const formData = new FormData();
  formData.append('photo', file);
  return apiRequest(`/api/tasks/${taskId}/photos`, {
    method: 'POST',
    token,
    body: formData,
    isFormData: true,
  });
}
