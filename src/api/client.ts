import type { HealthStatus, User } from '../types/auth';

export class ApiRequestError extends Error {
  status: number;
  retryAfterSeconds?: number;

  constructor(message: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function requestJSON<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });

  const retryHeader = res.headers.get('Retry-After');
  const retryAfterSeconds = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;

  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const rawMsg =
      typeof payload === 'object' &&
      payload !== null &&
      'error' in payload &&
      typeof (payload as { error?: { message?: unknown } }).error?.message === 'string'
        ? (payload as { error: { message: string } }).error.message
        : `HTTP ${res.status}`;

    throw new ApiRequestError(translateApiError(rawMsg, res.status, retryAfterSeconds), res.status, retryAfterSeconds);
  }

  return payload as T;
}

function translateApiError(raw: string, status: number, retryAfter?: number): string {
  if (status === 429) {
    if (retryAfter && retryAfter > 0) {
      return `Çok fazla deneme yapıldı. Lütfen ${retryAfter} saniye bekleyip tekrar deneyin.`;
    }
    return 'Çok fazla istek gönderildi. Lütfen kısa bir süre bekleyin.';
  }
  if (status === 401) {
    return 'Kullanıcı adı veya parola hatalı.';
  }
  if (status === 409) {
    return 'Bu kullanıcı adı zaten kullanımda.';
  }
  if (raw.includes('account is disabled')) {
    return 'Bu kullanıcı hesabı yönetici tarafından pasife alınmış.';
  }
  if (raw.includes('self-registration is disabled')) {
    return 'Açık kayıt kapalıdır. Lütfen sistem yöneticinizden hesap talep edin.';
  }
  if (raw.includes('username must be 3..64')) {
    return 'Kullanıcı adı 3 ile 64 karakter arasında olmalıdır.';
  }
  if (raw.includes('username contains disallowed')) {
    return 'Kullanıcı adı yalnızca küçük harf, rakam ve . _ - @ karakterlerini içerebilir.';
  }
  if (raw.includes('password must be between 8 and 256')) {
    return 'Parola en az 8 karakter uzunluğunda olmalıdır.';
  }
  return raw;
}

export async function fetchHealth(): Promise<HealthStatus> {
  return requestJSON<HealthStatus>('/api/health');
}

export async function fetchCurrentUser(): Promise<User | null> {
  try {
    const data = await requestJSON<{ user: User }>('/api/auth/me');
    return data.user;
  } catch (err) {
    if (err instanceof ApiRequestError && err.status === 401) {
      return null;
    }
    throw err;
  }
}

export async function loginUser(username: string, password: string): Promise<User> {
  const data = await requestJSON<{ user: User }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  return data.user;
}

export async function registerUser(username: string, displayName: string, password: string): Promise<User> {
  const data = await requestJSON<{ user: User }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username,
      display_name: displayName,
      password,
    }),
  });
  return data.user;
}

export async function logoutUser(): Promise<void> {
  await requestJSON<{ status: string }>('/api/auth/logout', {
    method: 'POST',
  });
}
