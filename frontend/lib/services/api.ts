// Backend API base URL - set via NEXT_PUBLIC_API_URL environment variable
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080';

// Frontend base URL (current app URL) - used for CORS, redirects, etc.
const FRONTEND_BASE_URL = process.env.NEXT_PUBLIC_FRONTEND_URL || typeof window !== 'undefined' && window.location.origin || 'http://localhost:3000';

// Storage URL (MinIO) - for direct file access/download
// When using MinIO with public bucket, files are served from this URL
const STORAGE_BASE_URL = process.env.NEXT_PUBLIC_STORAGE_URL || API_BASE_URL;

class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function getAuthHeaders(isMultipart: boolean): HeadersInit {
  const headers: Record<string, string> = {};
  if (!isMultipart) headers['Content-Type'] = 'application/json';

  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('accessToken');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  return headers;
}

async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let errorData: unknown;
    try {
      errorData = await response.json();
    } catch {
      errorData = await response.text();
    }
    throw new ApiError(
      errorData instanceof Object && 'message' in errorData
        ? (errorData as { message: string }).message
        : `HTTP ${response.status}: ${response.statusText}`,
      response.status,
      errorData,
    );
  }

  // Handle empty responses (like 204 No Content)
  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

// Auth endpoints that must never trigger an automatic token refresh:
// a 401 from these means bad credentials or a dead session, not an expired one.
const NO_REFRESH_ENDPOINTS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/reset-password',
];

function canAttemptRefresh(endpoint: string): boolean {
  return (
    NO_REFRESH_ENDPOINTS.every((e) => !endpoint.startsWith(e)) &&
    getRefreshToken() !== null
  );
}

async function fetchResponse(
  endpoint: string,
  options: RequestInit = {},
  retriedAfterRefresh = false,
): Promise<Response> {
  const url = `${API_BASE_URL}/api/v1${endpoint}`;

  const response = await fetch(url, {
    ...options,
    headers: {
      ...getAuthHeaders(options.body instanceof FormData),
      ...options.headers,
    },
  });

  if (response.status === 401 && !retriedAfterRefresh && canAttemptRefresh(endpoint)) {
    try {
      await refreshAccessToken();
    } catch {
      // Session is genuinely dead (tokens cleared) — surface the original 401.
      return response;
    }
    return fetchResponse(endpoint, options, true);
  }

  return response;
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  return handleResponse<T>(await fetchResponse(endpoint, options));
}

async function requestBlob(endpoint: string): Promise<Blob> {
  const response = await fetchResponse(endpoint);
  if (!response.ok) await handleResponse(response);
  return response.blob();
}

// Token management - using cookies for server-side middleware access
export function setTokens(accessToken: string, refreshToken: string): void {
  if (typeof window === 'undefined') return;
  // Store in both cookies (for middleware) and localStorage (for client-side fallback)
  document.cookie = `accessToken=${accessToken}; path=/; max-age=604800; SameSite=Lax; ${window.location.protocol === 'https:' ? 'Secure;' : ''}`;
  document.cookie = `refreshToken=${refreshToken}; path=/; max-age=604800; SameSite=Lax; ${window.location.protocol === 'https:' ? 'Secure;' : ''}`;
  localStorage.setItem('accessToken', accessToken);
  localStorage.setItem('refreshToken', refreshToken);
}

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  // Try cookies first, fallback to localStorage
  const cookieMatch = document.cookie.match(/accessToken=([^;]+)/);
  if (cookieMatch) return cookieMatch[1];
  return localStorage.getItem('accessToken');
}

export function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  // Try cookies first, fallback to localStorage
  const cookieMatch = document.cookie.match(/refreshToken=([^;]+)/);
  if (cookieMatch) return cookieMatch[1];
  return localStorage.getItem('refreshToken');
}

export function clearTokens(): void {
  if (typeof window === 'undefined') return;
  // Clear from both cookies and localStorage
  document.cookie = 'accessToken=; path=/; max-age=0; SameSite=Lax;';
  document.cookie = 'refreshToken=; path=/; max-age=0; SameSite=Lax;';
  localStorage.removeItem('accessToken');
  localStorage.removeItem('refreshToken');
}

export function isAuthenticated(): boolean {
  return getAccessToken() !== null;
}

// Refresh token helper.
// Single-flight: concurrent 401s (parallel requests, multiple tabs' in-flight
// calls) share one refresh. The backend rotates refresh tokens and treats a
// replayed (already-revoked) token as theft — it revokes EVERY session — so
// parallel refresh calls would log the user out.
let refreshInFlight: Promise<string> | null = null;

export async function refreshAccessToken(): Promise<string> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const refreshToken = getRefreshToken();
    if (!refreshToken) {
      throw new ApiError('No refresh token available', 401);
    }

    const response = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });

    if (!response.ok) {
      clearTokens();
      throw new ApiError('Session expired', 401);
    }

    const data = await response.json() as { accessToken: string; refreshToken: string };
    setTokens(data.accessToken, data.refreshToken);
    return data.accessToken;
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

export { ApiError, request, requestBlob, handleResponse };
export { API_BASE_URL, FRONTEND_BASE_URL, STORAGE_BASE_URL };
