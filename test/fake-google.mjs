// In-memory stand-ins for the Google services, so apps-script/Code.gs can run under Node.
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';

export function loadBridge() {
  const nodes = new Map();
  const iter = (a) => { let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; };
  function node(id, name, parent, bytes) {
    const n = {
      id, name, parent, bytes,
      setName: (x) => { n.name = x; return n; },
      getId: () => id, getName: () => n.name, getUrl: () => `https://drive.example/${id}`,
      getFolders: () => iter([...nodes.values()].filter((c) => c.parent === n && !c.bytes)),
      getFilesByName: (x) => iter([...nodes.values()].filter((c) => c.parent === n && c.bytes && c.name === x)),
      getParents: () => iter(n.parent ? [n.parent] : []),
      createFolder: (x) => node(randomUUID(), x, n),
      createFile: (blob) => node(randomUUID(), blob.name, n, blob.bytes),
      getBlob: () => ({ getBytes: () => n.bytes }),
    };
    nodes.set(id, n);
    return n;
  }
  node('PASTE_DATA_FOLDER_ID', 'Data', null);
  node('elsewhere-file', 'private.pdf', node('elsewhere', 'Other', null), Buffer.from('secret'));

  const sheets = new Map();
  function sheet(name) {
    const s = {
      name, values: [],
      setName(x) { sheets.delete(s.name); s.name = x; sheets.set(x, s); return s; },
      getLastRow: () => s.values.length, setFrozenRows() {}, clearContents() { s.values = []; },
      getMaxColumns: () => 26, insertColumnsAfter() {}, getMaxRows: () => 1000, insertRowsAfter() {},
      getRange: () => ({
        setValues(v) { s.values = v; return this; }, setFontWeight() { return this; }, setBackground() { return this; },
      }),
    };
    sheets.set(name, s);
    return s;
  }
  sheet('Sheet1');
  const props = new Map();
  const logs = [];
  const ctx = vm.createContext({
    console: { log: (x) => logs.push(x) },
    DriveApp: {
      getFolderById: (id) => nodes.get(id),
      getFileById: (id) => { if (!nodes.has(id)) throw new Error('no such file'); return nodes.get(id); },
    },
    SpreadsheetApp: { openById: () => ({ getSheetByName: (n) => sheets.get(n) ?? null, getSheets: () => [...sheets.values()], insertSheet: sheet }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
    Utilities: {
      getUuid: randomUUID,
      base64Decode: (s) => Buffer.from(s, 'base64'),
      base64Encode: (b) => Buffer.from(b).toString('base64'),
      newBlob: (bytes, type, name) => ({ bytes, type, name }),
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ setMimeType: () => t }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  });
  vm.runInContext(readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'), ctx);
  ctx.setup();
  return {
    secret: props.get('BRIDGE_SECRET'),
    post: (body) => ctx.doPost({ postData: { contents: body } }),
    nodes, sheets,
  };
}
