import { createServerClient } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const AUTH_TIMEOUT_MS = 5_000;

const NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store',
  Vary: 'Cookie',
} as const;

type PublicUser = {
  name: string;
  email: string;
};

type SupabaseConfig = {
  url: string;
  anonKey: string;
};

type CookieOptions = {
  domain?: string;
  expires?: Date;
  httpOnly?: boolean;
  maxAge?: number;
  path?: string;
  sameSite?: boolean | 'lax' | 'strict' | 'none';
  secure?: boolean;
};

type PendingCookie = {
  name: string;
  value: string;
  options?: CookieOptions;
};

type AuthErrorShape = {
  name?: unknown;
  message?: unknown;
  status?: unknown;
  code?: unknown;
};

const INVALID_SESSION_CODES = new Set([
  'bad_jwt',
  'invalid_credentials',
  'no_authorization',
  'refresh_token_already_used',
  'refresh_token_not_found',
  'session_missing',
  'session_not_found',
  'user_not_found',
]);

function getSupabaseConfig(): SupabaseConfig | null {
  if (process.env.NEXT_PUBLIC_MOCK === '1') {
    return null;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!url || !anonKey) {
    return null;
  }

  return { url, anonKey };
}

function jsonResponse(
  body: unknown,
  status = 200,
  pendingCookies: PendingCookie[] = [],
  clearCookieNames: string[] = [],
): NextResponse {
  const response = NextResponse.json(body, {
    status,
    headers: NO_STORE_HEADERS,
  });

  for (const { name, value, options } of pendingCookies) {
    response.cookies.set(name, value, options);
  }

  for (const name of clearCookieNames) {
    response.cookies.set(name, '', {
      path: '/',
      maxAge: 0,
      expires: new Date(0),
    });
  }

  return response;
}

type FetchInput = Parameters<typeof fetch>[0];
type FetchInit = Parameters<typeof fetch>[1];

async function fetchWithTimeout(input: FetchInput, init?: FetchInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  const callerSignal = init?.signal;
  const abortFromCaller = () => controller.abort();

  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort();
    } else {
      callerSignal.addEventListener('abort', abortFromCaller, { once: true });
    }
  }

  try {
    return await fetch(input, { ...(init ?? {}), signal: controller.signal });
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', abortFromCaller);
  }
}

async function withTimeout<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const error = new Error('Authentication request timed out');
          error.name = 'TimeoutError';
          reject(error);
        }, AUTH_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function createSupabaseClient(
  request: NextRequest,
  config: SupabaseConfig,
  pendingCookies: PendingCookie[],
) {
  return createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: PendingCookie[]) {
        for (const { name, value, options } of cookiesToSet) {
          request.cookies.set(name, value);
          pendingCookies.push({ name, value, options });
        }
      },
    },
    global: {
      fetch: fetchWithTimeout,
    },
  });
}

function getErrorShape(error: unknown): AuthErrorShape | null {
  return error !== null && typeof error === 'object' ? (error as AuthErrorShape) : null;
}

function isUnavailableAuthError(error: unknown): boolean {
  const shape = getErrorShape(error);
  if (!shape) {
    return false;
  }

  if (
    shape.name === 'AuthRetryableFetchError' ||
    shape.name === 'AbortError' ||
    shape.name === 'TimeoutError'
  ) {
    return true;
  }

  if (
    typeof shape.status === 'number' &&
    (shape.status === 0 || shape.status === 408 || shape.status === 429 || shape.status >= 500)
  ) {
    return true;
  }

  return (
    typeof shape.message === 'string' &&
    /fetch|network|timeout|timed out|abort|econn|socket|offline|unavailable/i.test(shape.message)
  );
}

function isInvalidSessionError(error: unknown): boolean {
  if (isUnavailableAuthError(error)) {
    return false;
  }

  const shape = getErrorShape(error);
  if (!shape) {
    return false;
  }

  if (typeof shape.status === 'number' && shape.status >= 400 && shape.status < 500) {
    return true;
  }

  if (shape.name === 'AuthSessionMissingError') {
    return true;
  }

  if (typeof shape.code === 'string' && INVALID_SESSION_CODES.has(shape.code)) {
    return true;
  }

  return (
    typeof shape.message === 'string' &&
    /invalid|expired|missing session|session missing|no session|not found|jwt|token/i.test(
      shape.message,
    )
  );
}

function toPublicUser(user: unknown): PublicUser | null {
  if (user === null || typeof user !== 'object') {
    return null;
  }

  const record = user as { email?: unknown; user_metadata?: unknown };
  const email = typeof record.email === 'string' ? record.email.trim() : '';
  const metadata =
    record.user_metadata !== null && typeof record.user_metadata === 'object'
      ? (record.user_metadata as Record<string, unknown>)
      : {};

  const fullName = typeof metadata.full_name === 'string' ? metadata.full_name.trim() : '';
  const metadataName = typeof metadata.name === 'string' ? metadata.name.trim() : '';
  const emailUsername = email.includes('@') ? email.slice(0, email.indexOf('@')) : email;
  const name = fullName || metadataName || emailUsername;

  return { name, email };
}

function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null;
    }
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

function isValidHostHeader(host: string): boolean {
  if (!host || host.length > 255 || /[\s/\\@?#]/.test(host)) {
    return false;
  }

  try {
    const url = new URL(`http://${host}`);
    return !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash;
  } catch {
    return false;
  }
}

function isTrustedPostOrigin(request: NextRequest): boolean {
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return false;
  }

  const rawOrigin = request.headers.get('origin');
  if (!rawOrigin) {
    return false;
  }

  const origin = normalizeOrigin(rawOrigin);
  if (!origin) {
    return false;
  }

  const requestOrigin = normalizeOrigin(request.nextUrl.origin);
  if (requestOrigin && origin === requestOrigin) {
    return true;
  }

  const protocol = request.nextUrl.protocol;
  if (protocol !== 'http:' && protocol !== 'https:') {
    return false;
  }

  const host = request.headers.get('host');
  if (!host || !isValidHostHeader(host)) {
    return false;
  }

  const hostOrigin = normalizeOrigin(`${protocol}//${host}`);
  return hostOrigin !== null && origin === hostOrigin;
}

function getAuthStorageKey(supabaseUrl: string): string | null {
  try {
    const projectRef = new URL(supabaseUrl).hostname.split('.')[0];
    return projectRef ? `sb-${projectRef}-auth-token` : null;
  } catch {
    return null;
  }
}

function isAuthCookieName(name: string, storageKey: string | null): boolean {
  return storageKey !== null && (name === storageKey || name.startsWith(`${storageKey}.`));
}

function getAuthCookieNames(request: NextRequest, storageKey: string | null): string[] {
  if (!storageKey) {
    return [];
  }

  return request.cookies
    .getAll()
    .map(({ name }) => name)
    .filter((name) => isAuthCookieName(name, storageKey));
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const config = getSupabaseConfig();
  if (!config) {
    return jsonResponse({ user: null });
  }

  const pendingCookies: PendingCookie[] = [];

  try {
    const supabase = createSupabaseClient(request, config, pendingCookies);
    const { data, error } = await withTimeout(supabase.auth.getUser());

    if (error) {
      if (isInvalidSessionError(error)) {
        return jsonResponse({ user: null }, 200, pendingCookies);
      }
      return jsonResponse({ error: 'Service unavailable' }, 503, pendingCookies);
    }

    return jsonResponse({ user: toPublicUser(data?.user) }, 200, pendingCookies);
  } catch (error) {
    if (isInvalidSessionError(error)) {
      return jsonResponse({ user: null }, 200, pendingCookies);
    }
    return jsonResponse({ error: 'Service unavailable' }, 503, pendingCookies);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (request.headers.get('x-rr-action') !== 'sign-out') {
    return jsonResponse({ error: 'Bad request' }, 400);
  }

  if (!isTrustedPostOrigin(request)) {
    return jsonResponse({ error: 'Forbidden' }, 403);
  }

  const config = getSupabaseConfig();
  if (!config) {
    return jsonResponse({ user: null });
  }

  const pendingCookies: PendingCookie[] = [];
  const storageKey = getAuthStorageKey(config.url);
  const authCookieNames = getAuthCookieNames(request, storageKey);

  try {
    const supabase = createSupabaseClient(request, config, pendingCookies);
    const { error } = await withTimeout(supabase.auth.signOut({ scope: 'local' }));

    if (error) {
      return jsonResponse({ error: 'Service unavailable' }, 503);
    }

    const clearCookieNames = new Set(authCookieNames);
    for (const { name } of pendingCookies) {
      if (isAuthCookieName(name, storageKey)) {
        clearCookieNames.add(name);
      }
    }

    return jsonResponse({ user: null }, 200, pendingCookies, [...clearCookieNames]);
  } catch {
    return jsonResponse({ error: 'Service unavailable' }, 503);
  }
}
