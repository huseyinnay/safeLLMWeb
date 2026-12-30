import type { HealthStatus, User } from '../types/auth';
import type {
  ChatMessage,
  ChatSession,
  MemoryItem,
  StreamChatOptions,
  StreamDonePayload,
  StreamMetaPayload,
} from '../types/chat';
import type { ModelCatalog } from '../types/models';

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
    const rawMsg = extractRawErrorMessage(payload, res.status);
    throw new ApiRequestError(translateApiError(rawMsg, res.status, retryAfterSeconds), res.status, retryAfterSeconds);
  }

  return payload as T;
}

function extractRawErrorMessage(payload: unknown, status: number): string {
  if (
    typeof payload === 'object' &&
    payload !== null &&
    'error' in payload &&
    typeof (payload as { error?: { message?: unknown } }).error?.message === 'string'
  ) {
    return (payload as { error: { message: string } }).error.message;
  }
  return `HTTP ${status}`;
}

function translateApiError(raw: string, status: number, retryAfter?: number): string {
  if (status === 429) {
    if (raw.includes('maximum 3 concurrent') || raw.includes('concurrent chat')) {
      return 'Aynı anda en fazla 3 aktif soru sorabilirsiniz. Lütfen devam eden yanıtların bitmesini bekleyin.';
    }
    if (retryAfter && retryAfter > 0) {
      return `Çok fazla deneme yapıldı. Lütfen ${retryAfter} saniye bekleyip tekrar deneyin.`;
    }
    return 'Çok fazla istek gönderildi. Lütfen kısa bir süre bekleyin.';
  }
  if (status === 401) {
    if (raw.includes('invalid or expired session') || raw.includes('authentication required')) {
      return 'Oturum süreniz doldu. Lütfen tekrar giriş yapın.';
    }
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

// --- Auth & Health Endpoints ---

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

// --- User-Scoped Chat Sessions & Messages ---

export async function fetchMySessions(limit = 50): Promise<ChatSession[]> {
  const data = await requestJSON<{ count: number; sessions: ChatSession[] }>(`/api/sessions?limit=${limit}`);
  return data.sessions ?? [];
}

export async function fetchSessionMessages(sessionId: string, limit = 200): Promise<ChatMessage[]> {
  const data = await requestJSON<{ count: number; messages: ChatMessage[] }>(
    `/api/sessions/${encodeURIComponent(sessionId)}/messages?limit=${limit}`,
  );
  return data.messages ?? [];
}

export async function deleteMySession(sessionId: string): Promise<void> {
  await requestJSON<{ deleted: number }>(`/api/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  });
}

export async function deleteAllMySessions(): Promise<void> {
  await requestJSON<{ deleted: number }>('/api/sessions', {
    method: 'DELETE',
  });
}

// --- User-Scoped Persistent Memories ---

export async function fetchMyMemories(limit = 100): Promise<MemoryItem[]> {
  const data = await requestJSON<{ count: number; memories: MemoryItem[] }>(`/api/memories?limit=${limit}`);
  return data.memories ?? [];
}

export async function deleteMyMemory(memoryId: number): Promise<void> {
  await requestJSON<{ deleted: number }>(`/api/memories/${memoryId}`, {
    method: 'DELETE',
  });
}

export async function deleteAllMyMemories(): Promise<void> {
  await requestJSON<{ deleted: number }>('/api/memories', {
    method: 'DELETE',
  });
}

// --- Model Catalog & Admin Hot Model Switching ---

export async function fetchModels(): Promise<ModelCatalog> {
  return requestJSON<ModelCatalog>('/api/models');
}

export async function adminSwitchModel(filename: string): Promise<ModelCatalog> {
  return requestJSON<ModelCatalog>('/api/admin/models/switch', {
    method: 'POST',
    body: JSON.stringify({ model: filename }),
  });
}

// --- End-to-End SSE Chat Streaming (POST /api/chat/stream) ---

export async function streamChatMessage(opts: StreamChatOptions): Promise<void> {
  const body: Record<string, unknown> = {
    message: opts.message,
  };
  if (opts.sessionId) {
    body.session_id = opts.sessionId;
  }
  if (typeof opts.temperature === 'number') {
    body.temperature = opts.temperature;
  }
  if (typeof opts.maxTokens === 'number') {
    body.max_tokens = opts.maxTokens;
  }

  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    credentials: 'include',
    body: JSON.stringify(body),
    signal: opts.signal,
  });

  if (!res.ok) {
    const retryHeader = res.headers.get('Retry-After');
    const retryAfterSeconds = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
    let payload: unknown = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
    const rawMsg = extractRawErrorMessage(payload, res.status);
    throw new ApiRequestError(translateApiError(rawMsg, res.status, retryAfterSeconds), res.status, retryAfterSeconds);
  }

  if (!res.body) {
    throw new Error('Tarayıcı canlı veri akışını (ReadableStream) desteklemiyor.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let currentEvent = '';

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (line === '') {
      currentEvent = '';
      return;
    }
    if (line.startsWith('event:')) {
      currentEvent = line.slice(6).trim();
      return;
    }
    if (!line.startsWith('data:')) {
      return;
    }

    const jsonStr = line.slice(5).trim();
    if (!jsonStr) return;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(jsonStr) as Record<string, unknown>;
    } catch {
      return;
    }

    const evType = typeof parsed.type === 'string' ? parsed.type : currentEvent;
    if (evType === 'meta') {
      opts.onMeta?.(parsed as unknown as StreamMetaPayload);
    } else if (evType === 'delta') {
      if (typeof parsed.delta === 'string' && parsed.delta.length > 0) {
        opts.onDelta?.(parsed.delta);
      }
    } else if (evType === 'done') {
      opts.onDone?.(parsed as unknown as StreamDonePayload);
    } else if (evType === 'error') {
      const errMsg = typeof parsed.error === 'string' ? parsed.error : 'Canlı yanıt akışı kesildi.';
      throw new Error(errMsg);
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).replace(/\r$/, '');
        buffer = buffer.slice(newlineIdx + 1);
        processLine(line);
        newlineIdx = buffer.indexOf('\n');
      }
    }

    const remaining = (buffer + decoder.decode()).trim();
    if (remaining) {
      for (const line of remaining.split(/\r?\n/)) {
        processLine(line);
      }
    }
  } finally {
    reader.releaseLock();
  }
}
