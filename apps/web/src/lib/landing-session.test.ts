import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';
const html = readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
const between = (from: string, to: string): string => {
  const start = html.indexOf(from);
  const end = html.indexOf(to, start + from.length);
  if (start < 0 || end < 0) throw new Error(`Missing ${from} -> ${to}`);
  return html.slice(start, end);
};
it('coalesces simultaneous hard refreshes and ignores stale verification', async () => {
  const stale = { user: { name: 'Old', email: 'old@example.com' } };
  const fresh = { user: { name: 'Current', email: 'current@example.com' } };
  const json = (body: unknown): Response =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  let resolveFirst!: (response: Response) => void;
  const first = new Promise<Response>((resolve) => { resolveFirst = resolve; });
  let calls = 0;
  const fetchMock = vi.fn<typeof fetch>(() => ++calls === 1 ? first : Promise.resolve(json(fresh)));
  const applyMember = vi.fn(), applyGuest = vi.fn();
  const abort = vi.spyOn(AbortController.prototype, 'abort');
  const sandbox = {
    current: null as { name: string; email: string } | null,
    authGen: 0, verifySeq: 0, signingOut: false, TIMEOUT: 8000,
    setTimeout, clearTimeout, AbortController, fetch: fetchMock,
    hasAuthCookie: () => true, ensureChannels: vi.fn(), cancelSignout: vi.fn(),
    setPending: vi.fn(), applyMember, applyError: vi.fn(), applyGuest,
  };
  const code = `${between('  function cancelVerify()', '  function cancelSignout()')}\n${between('  function refresh(options)', '  function scheduleRefresh(hard)')}\nrefresh`;
  const refresh = runInNewContext(code, sandbox) as (options: { hard?: boolean }) => Promise<unknown>;
  const pending = [refresh({ hard: true }), refresh({ hard: true }), refresh({ hard: true }), refresh({ hard: true })];
  await Promise.resolve();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0]?.[1]?.method ?? 'GET').toBe('GET');
  resolveFirst(json(stale));
  await Promise.all(pending);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(applyMember).toHaveBeenCalledTimes(1);
  const applied = JSON.stringify(applyMember.mock.calls);
  expect(applied).toContain('Current');
  expect(applied).not.toContain('Old');
  expect(applyGuest).not.toHaveBeenCalled();
  expect(abort).not.toHaveBeenCalled();
  abort.mockRestore();
});
