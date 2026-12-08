import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, nextMeeting, defaultOvDue, isDate, todayIST } from '../lib/dates.ts';
import { accessToken, safeEqual } from '../lib/secrets.ts';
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

test('team link token', () => {
  assert.ok(safeEqual(accessToken('k'.repeat(24)), accessToken('k'.repeat(24))));
  assert.ok(!safeEqual(accessToken('k'.repeat(24)), accessToken('j'.repeat(24))));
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
