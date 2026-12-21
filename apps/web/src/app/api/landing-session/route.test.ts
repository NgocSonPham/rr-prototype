import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { createServerClientMock } = vi.hoisted(() => ({
  createServerClientMock: vi.fn(),
}));

vi.mock('@supabase/ssr', () => ({
  createServerClient: createServerClientMock,
}));

import { GET, POST } from './route';

const SESSION_URL = 'http://localhost:3000/api/landing-session';

type TestCookieOptions = {
  domain?: string;
  expires?: Date;
  httpOnly?: boolean;
  maxAge?: number;
  path?: string;
  sameSite?: 'lax' | 'strict' | 'none';
  secure?: boolean;
};

type TestCookie = {
  name: string;
  value: string;
  options?: TestCookieOptions;
};

type SupabaseOptions = {
  cookies: {
    getAll: () => Array<{ name: string; value: string }>;
    setAll: (cookies: TestCookie[]) => void;
  };
  global?: {
    fetch?: typeof fetch;
  };
};

type GetUserResult = {
  data: { user: unknown };
  error: unknown;
};

type SignOutResult = {
  error: unknown;
};

type SignOutRequestOptions = {
  url?: string;
  host?: string | null;
  origin?: string | null;
  action?: string | null;
  fetchSite?: string | null;
  cookie?: string;
};

const defaultGetUser = async (): Promise<GetUserResult> => ({
  data: { user: null },
  error: null,
});

const defaultSignOut = async (): Promise<SignOutResult> => ({ error: null });

function setupClient({
  getUser = defaultGetUser,
  signOut = defaultSignOut,
  onInit,
}: {
  getUser?: () => Promise<GetUserResult>;
  signOut?: (options?: unknown) => Promise<SignOutResult>;
  onInit?: (options: SupabaseOptions) => void;
} = {}) {
  const client = {
    auth: {
      getUser: vi.fn(getUser),
      signOut: vi.fn(signOut),
    },
  };

  createServerClientMock.mockImplementation((...args: unknown[]) => {
    onInit?.(args[2] as SupabaseOptions);
    return client;
  });

  return client;
}

function makeGetRequest(url = SESSION_URL, cookie?: string) {
  const headers = new Headers();
  if (cookie) {
    headers.set('cookie', cookie);
  }
  return new NextRequest(url, { headers });
}

function makeSignOutRequest(options: SignOutRequestOptions = {}) {
  const headers = new Headers();
  const host = options.host === undefined ? 'localhost:3000' : options.host;
  const origin = options.origin === undefined ? 'http://localhost:3000' : options.origin;
  const action = options.action === undefined ? 'sign-out' : options.action;

  if (host) {
    headers.set('host', host);
  }
  if (origin) {
    headers.set('origin', origin);
  }
  if (action) {
    headers.set('x-rr-action', action);
  }
  if (options.fetchSite) {
    headers.set('sec-fetch-site', options.fetchSite);
  }
  if (options.cookie) {
    headers.set('cookie', options.cookie);
  }

  return new NextRequest(options.url ?? SESSION_URL, {
    method: 'POST',
    headers,
  });
}

function expectPrivateNoStore(response: Response) {
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get('vary')).toBe('Cookie');
}

function getSetCookieHeader(response: Response): string {
  const headers = response.headers as Headers & {
    getSetCookie?: () => string[];
  };
  return headers.getSetCookie
    ? headers.getSetCookie().join('; ')
    : (response.headers.get('set-cookie') ?? '');
}

beforeEach(() => {
  createServerClientMock.mockReset();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://demo.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key');
  vi.stubEnv('NEXT_PUBLIC_MOCK', '');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('GET /api/landing-session', () => {
  it.each([
    ['mock mode', '1', 'https://demo.supabase.co', 'anon-key'],
    ['missing URL', '', '', 'anon-key'],
    ['missing anon key', '', 'https://demo.supabase.co', ''],
  ])('returns guest without Supabase when %s', async (_label, mock, url, key) => {
    vi.stubEnv('NEXT_PUBLIC_MOCK', mock);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', url);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', key);

    const response = await GET(makeGetRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ user: null });
    expect(createServerClientMock).not.toHaveBeenCalled();
    expectPrivateNoStore(response);
  });

  const invalidSessionCases: Array<[string, unknown]> = [
    [
      'missing session',
      { name: 'AuthSessionMissingError', status: 400, message: 'Auth session missing!' },
    ],
    [
      'invalid token',
      { name: 'AuthApiError', status: 403, message: 'invalid JWT: token is expired' },
    ],
  ];

  it.each(invalidSessionCases)('returns guest for an %s', async (_label, authError) => {
    setupClient({
      getUser: async () => ({ data: { user: null }, error: authError }),
    });

    const response = await GET(makeGetRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ user: null });
    expectPrivateNoStore(response);
  });

  it('does not trust unverified cookie metadata', async () => {
    const client = setupClient();
    const response = await GET(
      makeGetRequest(SESSION_URL, 'sb-demo-auth-token=forged-email%3Dadmin%40example.com'),
    );

    expect(await response.json()).toEqual({ user: null });
    expect(client.auth.getUser).toHaveBeenCalledTimes(1);
    expectPrivateNoStore(response);
  });

  it('returns only the verified name and email', async () => {
    setupClient({
      getUser: async () => ({
        data: {
          user: {
            id: 'user-1',
            email: 'ada@example.com',
            user_metadata: { full_name: ' Ada Lovelace ', name: 'Ignored', role: 'admin' },
            app_metadata: { provider: 'email' },
          },
        },
        error: null,
      }),
    });

    const response = await GET(makeGetRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      user: { name: 'Ada Lovelace', email: 'ada@example.com' },
    });
    expectPrivateNoStore(response);
  });

  const nameCases: Array<[Record<string, unknown>, string]> = [
    [{ name: 'Grace Hopper' }, 'Grace Hopper'],
    [{ full_name: '   ', name: ' Grace Hopper ' }, 'Grace Hopper'],
    [{ full_name: '', name: '   ' }, 'ada'],
    [{}, 'ada'],
  ];

  it.each(nameCases)(
    'resolves the display name from metadata %j',
    async (metadata, expectedName) => {
      setupClient({
        getUser: async () => ({
          data: {
            user: { email: 'ada@example.com', user_metadata: metadata },
          },
          error: null,
        }),
      });

      const response = await GET(makeGetRequest());

      expect(await response.json()).toEqual({
        user: { name: expectedName, email: 'ada@example.com' },
      });
    },
  );

  it('forwards refreshed and removed cookies from setAll to the response', async () => {
    let captured: SupabaseOptions | undefined;
    let initialCookies: Array<{ name: string; value: string }> = [];

    setupClient({
      onInit: (options) => {
        captured = options;
      },
      getUser: async () => {
        initialCookies = captured?.cookies.getAll() ?? [];
        captured?.cookies.setAll([
          {
            name: 'sb-demo-auth-token',
            value: 'refreshed',
            options: { path: '/', maxAge: 3600, httpOnly: true },
          },
          {
            name: 'sb-demo-auth-token.1',
            value: '',
            options: { path: '/', maxAge: 0, expires: new Date(0) },
          },
        ]);
        return {
          data: { user: { email: 'ada@example.com', user_metadata: { name: 'Ada' } } },
          error: null,
        };
      },
    });

    const response = await GET(makeGetRequest(SESSION_URL, 'sb-demo-auth-token=old; other=keep'));

    expect(initialCookies).toEqual(
      expect.arrayContaining([
        { name: 'sb-demo-auth-token', value: 'old' },
        { name: 'other', value: 'keep' },
      ]),
    );
    expectPrivateNoStore(response);

    const cookies = response.cookies.getAll();
    expect(cookies.find((cookie) => cookie.name === 'sb-demo-auth-token')?.value).toBe('refreshed');
    expect(cookies.find((cookie) => cookie.name === 'sb-demo-auth-token.1')?.value).toBe('');

    const setCookie = getSetCookieHeader(response);
    expect(setCookie).toContain('sb-demo-auth-token=refreshed');
    expect(setCookie).toContain('Max-Age=3600');
    expect(setCookie).toContain('Max-Age=0');
  });

  const verificationFailureCases: Array<[string, () => Promise<GetUserResult>]> = [
    [
      'network error returned',
      async () => ({
        data: { user: null },
        error: {
          name: 'AuthRetryableFetchError',
          status: 0,
          message: 'Failed to fetch secret-host',
        },
      }),
    ],
    [
      'network error thrown',
      async () => {
        throw new Error('fetch failed for secret-project');
      },
    ],
  ];

  it.each(verificationFailureCases)(
    'returns a safe 503 for %s',
    async (_label, getUser) => {
      setupClient({ getUser });

      const response = await GET(makeGetRequest());

      expect(response.status).toBe(503);
      const body = await response.json();
      expect(body).toEqual({ error: 'Service unavailable' });
      expect(JSON.stringify(body)).not.toContain('secret');
      expectPrivateNoStore(response);
    },
  );

  it('returns a safe 503 when verification times out', async () => {
    vi.useFakeTimers();
    setupClient({ getUser: () => new Promise<GetUserResult>(() => {}) });

    const responsePromise = GET(makeGetRequest());
    await vi.advanceTimersByTimeAsync(5000);
    const response = await responsePromise;

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'Service unavailable' });
    expectPrivateNoStore(response);
  });

  it('aborts Supabase fetches at the timeout', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_input: unknown, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
            });
          }),
      ),
    );

    let captured: SupabaseOptions | undefined;
    setupClient({
      onInit: (options) => {
        captured = options;
      },
    });
    await GET(makeGetRequest());

    const pending = captured?.global?.fetch?.('https://demo.supabase.co/auth/v1/user');
    expect(pending).toBeDefined();
    const assertion = expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(5000);
    await assertion;
  });
});

describe('POST /api/landing-session', () => {
  const actionCases: Array<[string, string | null]> = [
    ['missing action', null],
    ['wrong action', 'delete-account'],
  ];

  it.each(actionCases)('rejects POST with %s', async (_label, action) => {
    setupClient();

    const response = await POST(makeSignOutRequest({ action }));

    expect(response.status).toBe(400);
    expect(createServerClientMock).not.toHaveBeenCalled();
    expectPrivateNoStore(response);
  });

  const crossOriginCases: Array<[string, SignOutRequestOptions]> = [
    ['foreign origin', { origin: 'https://evil.example' }],
    ['missing origin', { origin: null }],
    ['cross-site fetch metadata', { fetchSite: 'cross-site' }],
    ['origin host suffix', { origin: 'http://localhost:3000.evil.example' }],
    ['malformed origin', { origin: 'not-a-url' }],
    [
      'protocol mismatch with host',
      {
        url: 'https://localhost:3000/api/landing-session',
        host: '127.0.0.1:3000',
        origin: 'http://127.0.0.1:3000',
      },
    ],
  ];

  it.each(crossOriginCases)(
    'rejects cross-origin POST (%s)',
    async (_label, options) => {
      setupClient();

      const response = await POST(makeSignOutRequest(options));

      expect(response.status).toBe(403);
      expect(createServerClientMock).not.toHaveBeenCalled();
      expectPrivateNoStore(response);
    },
  );

  it('still rejects cross-origin sign out in mock mode', async () => {
    vi.stubEnv('NEXT_PUBLIC_MOCK', '1');

    const response = await POST(makeSignOutRequest({ origin: 'https://evil.example' }));

    expect(response.status).toBe(403);
    expectPrivateNoStore(response);
  });

  it('allows sign out when Origin matches the exact Host with the same protocol', async () => {
    const client = setupClient();

    const response = await POST(
      makeSignOutRequest({
        url: 'http://localhost:3000/api/landing-session',
        host: '127.0.0.1:3000',
        origin: 'http://127.0.0.1:3000',
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ user: null });
    expect(client.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expectPrivateNoStore(response);
  });

  it('signs out locally, removes auth cookie chunks and returns guest', async () => {
    let captured: SupabaseOptions | undefined;
    const client = setupClient({
      onInit: (options) => {
        captured = options;
      },
      signOut: async () => {
        captured?.cookies.setAll([
          { name: 'sb-demo-auth-token.1', value: '', options: { path: '/', maxAge: 0 } },
        ]);
        return { error: null };
      },
    });

    const response = await POST(
      makeSignOutRequest({
        cookie:
          'sb-demo-auth-token=token; sb-demo-auth-token.0=chunk-0; sb-demo-auth-token.1=chunk-1; theme=dark',
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ user: null });
    expect(client.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });
    expectPrivateNoStore(response);

    const cookies = response.cookies.getAll();
    for (const name of ['sb-demo-auth-token', 'sb-demo-auth-token.0', 'sb-demo-auth-token.1']) {
      expect(cookies.find((cookie) => cookie.name === name)?.value).toBe('');
    }
    expect(cookies.some((cookie) => cookie.name === 'theme')).toBe(false);

    const setCookie = getSetCookieHeader(response);
    expect(setCookie).toContain('sb-demo-auth-token=');
    expect(setCookie).toContain('sb-demo-auth-token.0=');
    expect(setCookie).toContain('sb-demo-auth-token.1=');
    expect(setCookie).toContain('Max-Age=0');
  });

  const signOutErrorCases: Array<[string, (options?: unknown) => Promise<SignOutResult>]> = [
    [
      'returned error',
      async () => ({
        error: new Error('signout failed for secret-token'),
      }),
    ],
    [
      'thrown error',
      async () => {
        throw new Error('signout timed out for secret-token');
      },
    ],
  ];

  it.each(signOutErrorCases)(
    'returns a safe 503 for sign out %s',
    async (_label, signOut) => {
      setupClient({ signOut });

      const response = await POST(makeSignOutRequest());

      expect(response.status).toBe(503);
      const body = await response.json();
      expect(body).toEqual({ error: 'Service unavailable' });
      expect(JSON.stringify(body)).not.toContain('secret');
      expectPrivateNoStore(response);
    },
  );

  it('returns guest for sign out in mock mode without creating a client', async () => {
    vi.stubEnv('NEXT_PUBLIC_MOCK', '1');

    const response = await POST(
      makeSignOutRequest({ cookie: 'sb-demo-auth-token=token' }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ user: null });
    expect(createServerClientMock).not.toHaveBeenCalled();
    expectPrivateNoStore(response);
  });
});
