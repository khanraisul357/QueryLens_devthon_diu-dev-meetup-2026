import { describe, expect, it } from 'vitest';
import { compareResults } from '../src/utils/compareResults.js';
import { verifyWithMysql } from '../src/utils/verify.js';

const local = { sql: 'SELECT 1', ordered: true, columns: ['a'], rows: [[1], [2]] };
const reply = (status, body) => async () => ({ status, ok: status < 300, json: async () => body });
const signal = new AbortController().signal;

describe('compareResults', () => {
  it('accepts extra decimals and 0/1 booleans', () => {
    const mine = { ordered: true, columns: ['a', 'b'], rows: [[3.6333, true]] };
    expect(compareResults(mine, { columns: ['a', 'b'], rows: [[3.633333, 1]] })).toBe('match');
  });
  it('reports a different order only for ordered queries', () => {
    const swapped = { columns: ['a'], rows: [[2], [1]] };
    expect(compareResults(local, swapped)).toBe('order');
    expect(compareResults({ ...local, ordered: false }, swapped)).toBe('match');
  });
  it('detects different values and NULL', () => {
    expect(compareResults(local, { columns: ['a'], rows: [[1], [null]] })).toBe('differ');
  });
});

describe('verifyWithMysql', () => {
  it('maps server replies to a status', async () => {
    expect(await verifyWithMysql(local, signal, reply(200, { columns: ['a'], rows: [[1], [2]] }))).toEqual({ status: 'match' });
    expect((await verifyWithMysql(local, signal, reply(422, { message: 'bad' }))).status).toBe('rejected');
    expect((await verifyWithMysql(local, signal, reply(503, { message: 'down' }))).status).toBe('unavailable');
  });
  it('stays usable when there is no server', async () => {
    const offline = async () => { throw new TypeError('offline'); };
    expect(await verifyWithMysql(local, signal, offline)).toEqual({ status: 'unavailable' });
  });
});
