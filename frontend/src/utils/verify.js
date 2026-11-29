import { compareResults } from './compareResults.js';

const TIMEOUT_MS = 4000;

export async function verifyWithMysql(local, signal, request = fetch) {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const response = await request('/api/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql: local.sql }),
      signal: AbortSignal.any([signal, timeout]),
    });
    const body = await response.json();
    if (response.status === 400 || response.status === 422)
      return { status: 'rejected', message: body.message };
    if (!response.ok) return { status: 'unavailable', message: body.message };
    return { status: compareResults(local, body) };
  } catch {
    return { status: 'unavailable' };
  }
}
