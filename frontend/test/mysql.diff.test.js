/**
 * Compares the engine with a real MySQL through the running backend.
 * Skipped unless QUERYLENS_API is set, for example:
 *   QUERYLENS_API=http://localhost:8080 npm test
 */
import { describe, expect, it } from 'vitest';
import { run } from '../src/engine/index.js';
import { verifyWithMysql } from '../src/utils/verify.js';
import queries from './queries.json';

const api = process.env.QUERYLENS_API;

describe.skipIf(!api)('engine matches MySQL', () => {
  it.each(queries)('%s', async (sql) => {
    const { verifiable } = run(sql);
    const request = (path, options) => fetch(api + path, options);
    const check = await verifyWithMysql(verifiable, new AbortController().signal, request);
    expect(['match', 'order']).toContain(check.status);
  });
});
