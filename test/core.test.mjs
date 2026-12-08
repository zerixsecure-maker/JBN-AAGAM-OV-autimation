import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, nextMeeting, defaultOvDue, isDate, todayIST } from '../lib/dates.ts';
import { hashPassword, verifyPassword, signSession, readSession } from '../lib/password.ts';
import { loadBridge } from './fake-google.mjs';

test('meeting cycle and deadlines', () => {
  assert.equal(nextMeeting('2026-12-12', 14, '2026-12-08'), '2026-12-12');
  assert.equal(nextMeeting('2026-12-12', 14, '2026-12-12'), '2026-12-12');
  assert.equal(nextMeeting('2026-12-12', 14, '2026-12-13'), '2026-12-26');
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  // 12 Dec is too close, so the OV rolls to the 26 Dec meeting
  assert.equal(defaultOvDue('2026-12-08', '2026-12-12', 3, 14), '2026-12-22');
  assert.equal(defaultOvDue('2026-12-13', '2026-12-26', 3, 14), '2026-12-22');
  assert.equal(isDate('2026-02-30'), false);
  assert.equal(todayIST(new Date('2026-12-07T20:00:00Z')), '2026-12-08');
});

test('passwords and sessions', () => {
  const h = hashPassword('correct horse');
  assert.ok(verifyPassword('correct horse', h));
  assert.ok(!verifyPassword('wrong', h));
  const s = 'x'.repeat(40);
  const token = signSession(3, 1, Date.now() + 1000, s);
  assert.deepEqual(readSession(token, s), { id: 3, version: 1 });
  assert.equal(readSession(token.replace(/^3/, '4'), s), null);
  assert.equal(readSession(token, s, Date.now() + 5000), null);
});

test('Drive bridge: secret, folders, uploads, containment, formula escaping', () => {
  const g = loadBridge();
  const call = (action, extra = {}, secret = g.secret) => JSON.parse(g.post(JSON.stringify({ secret, action, ...extra })));
  assert.equal(call('ping', {}, 'nope').error, 'unauthorised');
  assert.equal(call('constructor').error, 'unknown action');
  const a = call('ensureFolder', { code: 'AAG-001', title: 'AAG-001 Test' });
  assert.equal(call('ensureFolder', { code: 'AAG-001', title: 'AAG-001 Renamed' }).folderId, a.folderId);
  const file = { code: 'AAG-001', title: 'AAG-001 Test', filename: 'f.pdf', base64: Buffer.from('%PDF-1').toString('base64') };
  const up = call('uploadFile', file);
  assert.equal(call('uploadFile', file).fileId, up.fileId);
  assert.equal(Buffer.from(call('getFile', { fileId: up.fileId }).base64, 'base64').toString(), '%PDF-1');
  assert.match(call('getFile', { fileId: 'elsewhere-file' }).error, /outside/);
  call('sync', { generatedAt: 100, tabs: [{ name: 'Tracker', headers: ['a', 'b'], rows: [['=HYPERLINK("x")', '+91 98']] }] });
  assert.deepEqual([...g.sheets.get('Tracker').values[1]], ['\'=HYPERLINK("x")', "'+91 98"]);
  assert.equal(call('sync', { generatedAt: 50, tabs: [] }).skipped, true);
  assert.match(call('sync', { generatedAt: 200, tabs: [{ name: 'Offline updates', headers: ['a'], rows: [] }] }).error, /not allowed/);
});
