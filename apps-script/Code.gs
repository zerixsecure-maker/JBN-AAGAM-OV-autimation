/**
 * JBN AAGAM OV: Google Drive bridge.
 *
 * Runs inside your Google account and lets the web app do only these things:
 * create, rename and fill visitor folders under "Data" (it never deletes anything), read PDFs
 * from them, and rewrite the report tabs of the backup sheet. Setup steps are in README.md.
 */
const DATA_FOLDER_ID = 'PASTE_DATA_FOLDER_ID';
const SHEET_ID = 'PASTE_TRACKER_SHEET_ID';

const MANAGED_TABS = ['Tracker', 'Weekly', 'Log', 'Observations', 'Votes', 'Category clashes'];
const OFFLINE_TAB = 'Offline updates';
const OFFLINE_HEADERS = ['Date', 'Ticket', 'Visitor', 'What changed', 'Updated by', 'Entered back in app?'];

/** Run once from the editor: authorises the script, prepares the tabs and prints the secret. */
function setup() {
  DriveApp.getFolderById(DATA_FOLDER_ID).getName();
  const ss = SpreadsheetApp.openById(SHEET_ID);
  MANAGED_TABS.concat(OFFLINE_TAB).forEach(function (name, i) {
    let sheet = ss.getSheetByName(name);
    if (!sheet) {
      const first = ss.getSheets()[0];
      sheet = i === 0 && first.getLastRow() === 0 ? first.setName(name) : ss.insertSheet(name);
    }
    sheet.setFrozenRows(1);
  });
  const offline = ss.getSheetByName(OFFLINE_TAB);
  offline.getRange(1, 1, 1, OFFLINE_HEADERS.length).setValues([OFFLINE_HEADERS]).setFontWeight('bold');

  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty('BRIDGE_SECRET');
  if (!secret) {
    secret = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('BRIDGE_SECRET', secret);
  }
  console.log('DRIVE_BRIDGE_SECRET = ' + secret);
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const secret = PropertiesService.getScriptProperties().getProperty('BRIDGE_SECRET');
    if (!secret || req.secret !== secret) return reply({ ok: false, error: 'unauthorised' });

    const actions = { ping: ping, ensureFolder: ensureFolder, uploadFile: uploadFile, getFile: getFile, sync: sync };
    if (!Object.prototype.hasOwnProperty.call(actions, req.action)) return reply({ ok: false, error: 'unknown action' });

    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      return reply(Object.assign({ ok: true }, actions[req.action](req)));
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return reply({ ok: false, error: String(err && err.message || err) });
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function ping() {
  return { folder: DriveApp.getFolderById(DATA_FOLDER_ID).getName() };
}

/** Finds a visitor's folder by ticket code, even after it was renamed (for example "Not approved - AAG-004 ..."). */
function visitorFolder(code, title) {
  if (!/^AAG-\d{3,}$/.test(code)) throw new Error('bad ticket code');
  const data = DriveApp.getFolderById(DATA_FOLDER_ID);
  const folders = data.getFolders();
  while (folders.hasNext()) {
    const f = folders.next();
    const name = f.getName();
    if (name.indexOf(code + ' ') === 0 || name.indexOf(' ' + code + ' ') !== -1) {
      if (title && name !== String(title)) f.setName(String(title));
      return f;
    }
  }
  return data.createFolder(String(title));
}

function ensureFolder(req) {
  const f = visitorFolder(req.code, req.title);
  return { folderId: f.getId(), url: f.getUrl() };
}

function uploadFile(req) {
  const folder = visitorFolder(req.code, req.title);
  const existing = folder.getFilesByName(req.filename);
  const file = existing.hasNext()
    ? existing.next()
    : folder.createFile(Utilities.newBlob(Utilities.base64Decode(req.base64), 'application/pdf', req.filename));
  return { fileId: file.getId(), url: file.getUrl() };
}

/** Only files that sit in a visitor folder directly under "Data" can be read. */
function getFile(req) {
  const file = DriveApp.getFileById(req.fileId);
  const parents = file.getParents();
  while (parents.hasNext()) {
    const grand = parents.next().getParents();
    while (grand.hasNext()) {
      if (grand.next().getId() === DATA_FOLDER_ID) {
        return { base64: Utilities.base64Encode(file.getBlob().getBytes()) };
      }
    }
  }
  throw new Error('file is outside the Data folder');
}

/** Stops visitor text such as "=HYPERLINK(...)" or "+91..." being run as a formula. */
function cell(v) {
  if (typeof v !== 'string') return v;
  return /^[=+\-@\t\r']/.test(v) ? "'" + v : v;
}

function sync(req) {
  const props = PropertiesService.getScriptProperties();
  if (Number(req.generatedAt) < Number(props.getProperty('LAST_SYNC') || 0)) return { skipped: true };
  const ss = SpreadsheetApp.openById(SHEET_ID);
  req.tabs.forEach(function (tab) {
    if (MANAGED_TABS.indexOf(tab.name) === -1) throw new Error('tab not allowed');
    const sheet = ss.getSheetByName(tab.name) || ss.insertSheet(tab.name);
    const values = [tab.headers].concat(tab.rows).map(function (row) { return row.map(cell); });
    sheet.clearContents();
    if (sheet.getMaxColumns() < tab.headers.length) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), tab.headers.length - sheet.getMaxColumns());
    }
    if (sheet.getMaxRows() < values.length) sheet.insertRowsAfter(sheet.getMaxRows(), values.length - sheet.getMaxRows());
    sheet.getRange(1, 1, values.length, tab.headers.length).setValues(values);
    sheet.getRange(1, 1, 1, tab.headers.length).setFontWeight('bold').setBackground('#e3ebf5');
    sheet.setFrozenRows(1);
  });
  props.setProperty('LAST_SYNC', String(req.generatedAt));
  return {};
}
