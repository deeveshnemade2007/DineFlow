const API_ORIGIN = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const API_BASE = `${API_ORIGIN}/api`;

export function getStoredAuthToken(): string | null {
  return localStorage.getItem('dineflow_token');
}

export function setStoredAuthToken(token: string | null) {
  if (token) localStorage.setItem('dineflow_token', token);
  else localStorage.removeItem('dineflow_token');
}

export function getTableSessionToken(qrToken?: string): string | null {
  if (qrToken) {
    return localStorage.getItem(`dineflow_table_session_${qrToken}`);
  }
  return localStorage.getItem('dineflow_table_session_active');
}

export function setTableSessionToken(token: string | null, qrToken?: string) {
  if (token) {
    localStorage.setItem('dineflow_table_session_active', token);
    if (qrToken) localStorage.setItem(`dineflow_table_session_${qrToken}`, token);
  } else {
    localStorage.removeItem('dineflow_table_session_active');
  }
}

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest<T = unknown>(
  path: string,
  options: RequestInit & { tableSessionToken?: string | null } = {}
): Promise<T> {
  const { tableSessionToken, headers: customHeaders, ...rest } = options;
  const authToken = getStoredAuthToken();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(customHeaders as Record<string, string>),
  };

  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  if (tableSessionToken) {
    headers['x-table-session'] = tableSessionToken;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: any = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      if (!res.ok) {
        throw new ApiError(`Server error (${res.status}): ${text.slice(0, 140)}`, res.status);
      }
      throw new ApiError('Unexpected non-JSON response from server', res.status);
    }
  }

  if (!res.ok) {
    let message = data.error || `Request failed (${res.status})`;
    const fieldErrors = data.details?.fieldErrors as Record<string, string[]> | undefined;
    if (fieldErrors) {
      const firstErr = Object.entries(fieldErrors)
        .filter(([, msgs]) => Array.isArray(msgs) && msgs.length > 0)
        .map(([field, msgs]) => `${field}: ${msgs[0]}`)
        .join('; ');
      if (firstErr) message = `${message} (${firstErr})`;
    }
    throw new ApiError(message, res.status, data.details);
  }

  return data as T;
}
