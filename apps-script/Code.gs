/**
 * 가족 체크 공유. setup()을 실행한 스프레드시트 하나만 읽고 쓴다.
 * 웹 앱으로 실행될 때는 "현재 시트"를 쓸 수 없어서 setup()이 시트 ID를 저장해 둔다.
 * 시트에는 항목 id, 완료 여부, 바뀐 시각만 저장한다. 암호는 스크립트 속성에만 둔다.
 */
const SHEET_NAME = 'checks';
const MAX_ROWS = 200;
const ID_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;

// 처음 한 번 실행한다. 다시 실행하면 새 암호로 바뀌고 예전 가족용 링크는 쓸 수 없게 된다.
function setup() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', book.getId());
  sheet_();
  const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('FAMILY_KEY', key);
  console.log('암호: ' + key);
}

// 요청: { key, changes: [{ id, done, at }] }   응답: { ok, items: { id: [done, at] } }
function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (error) {
    return reply_({ ok: false, error: 'bad-request' });
  }
  const key = PropertiesService.getScriptProperties().getProperty('FAMILY_KEY');
  if (!key || !body || body.key !== key) return reply_({ ok: false, error: 'bad-key' });

  const changes = body.changes === undefined ? [] : body.changes;
  if (!Array.isArray(changes) || changes.length > MAX_ROWS || !changes.every(valid_)) {
    return reply_({ ok: false, error: 'bad-request' });
  }
  if (!changes.length) return reply_({ ok: true, items: read_(sheet_()) });

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return reply_({ ok: false, error: 'busy' });
  try {
    const sheet = sheet_();
    const items = read_(sheet);
    const now = Date.now();
    changes.forEach((change) => {
      const at = Math.min(change.at, now); // 시계가 빠른 휴대폰이 계속 이기지 않게 한다.
      const saved = items[change.id];
      if (!saved || at > saved[1]) items[change.id] = [change.done, at];
    });
    const rows = Object.keys(items).map((id) => [id, items[id][0], items[id][1]]);
    if (rows.length > MAX_ROWS) return reply_({ ok: false, error: 'too-many' });
    sheet.getRange(2, 1, rows.length, 3).setValues(rows);
    SpreadsheetApp.flush();
    return reply_({ ok: true, items: items });
  } finally {
    lock.releaseLock();
  }
}

function valid_(change) {
  return Boolean(change) && typeof change.id === 'string' && ID_PATTERN.test(change.id)
    && typeof change.done === 'boolean' && Number.isSafeInteger(change.at) && change.at >= 0;
}

function sheet_() {
  const book = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID'));
  let sheet = book.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = book.insertSheet(SHEET_NAME);
    sheet.getRange(1, 1, 1, 3).setValues([['id', 'done', 'changedAt']]);
  }
  return sheet;
}

function read_(sheet) {
  const items = {};
  const count = sheet.getLastRow() - 1;
  if (count < 1) return items;
  sheet.getRange(2, 1, count, 3).getValues().forEach((row) => {
    if (ID_PATTERN.test(String(row[0]))) items[row[0]] = [row[1] === true, Number(row[2]) || 0];
  });
  return items;
}

function reply_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
