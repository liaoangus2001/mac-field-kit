/**
 * Mac 教育外勤 — Google Sheets 多人同步後端（Google Apps Script）
 *
 * 使用方式：
 * 1. 打開你的 Google 試算表 → 上方選單「擴充功能」→「Apps Script」
 * 2. 全選貼上這整段程式碼，將下方 ADMIN_PASSCODE 改成你自己的管理者密鑰
 * 3. 點右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」
 *    - 執行身分：我
 *    - 誰可以存取：所有人
 * 4. 複製產生的網頁應用程式網址（https://script.google.com/macros/s/.../exec）
 *    貼到手機 App 右上角「⋯」→「團隊同步網址」即完成！
 */

// ★ 請改成你自己的管理者密鑰（只有知道此密鑰的人能刪除商機）
const ADMIN_PASSCODE = 'mac-admin-2026';

const SHEETS = {
  DEALS: {
    name: '商機CRM',
    headers: ['id', '學校科系', '階段', '台數', '預計採購', '下一步行動', '完成期限', '卡點', '負責業務', '建立時間', '最後更新'],
  },
  VISITS: {
    name: '拜訪紀錄',
    headers: ['id', '填表時間', '負責業務', '學校科系', '關鍵窗口', '教學軟體', '教室與台數', '預算與途徑', '預計時程', '顧慮沿用', '下一步與期限'],
  },
  BOMS: {
    name: '配置BOM',
    headers: ['id', '填表時間', '負責業務', '學校科系', '方案', '套數', '已勾選配套', '配套明細'],
  },
  POCS: {
    name: '借測POC',
    headers: ['id', '填表時間', '負責業務', '借測機型', '借測期間', '教師窗口', 'IT窗口', '驗收項目', '驗收備註', '成果簡報日', '預計請購日', '結案判定', '結案備註'],
  },
};

function getSheet_(spec) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(spec.name);
  if (!sh) {
    sh = ss.insertSheet(spec.name);
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(spec.headers);
  }
  return sh;
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function nowStr_() {
  return Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm:ss');
}

function isAdminValid_(key) {
  const expected = PropertiesService.getScriptProperties().getProperty('ADMIN_PASSCODE') || ADMIN_PASSCODE;
  return Boolean(key) && String(key).trim() === String(expected).trim();
}

function readDeals_() {
  const sh = getSheet_(SHEETS.DEALS);
  const lastRow = sh.getLastRow();
  if (lastRow <= 1) return [];
  const rows = sh.getRange(2, 1, lastRow - 1, SHEETS.DEALS.headers.length).getValues();
  return rows
    .filter((r) => String(r[0] || '').trim() !== '')
    .map((r) => ({
      id: String(r[0]),
      school: String(r[1] || ''),
      stage: String(r[2] || 'S2'),
      qty: Number(r[3]) || 0,
      targetDate: String(r[4] || ''),
      nextAction: String(r[5] || ''),
      dueDate: formatDateCell_(r[6]),
      blocker: String(r[7] || ''),
      owner: String(r[8] || ''),
      createdAt: String(r[9] || ''),
      updatedAt: String(r[10] || ''),
    }))
    .reverse();
}

function formatDateCell_(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, 'Asia/Taipei', 'yyyy-MM-dd');
  }
  return String(val);
}

// GET: 拉取全團隊統整商機與各表筆數
function doGet() {
  try {
    const deals = readDeals_();
    const visitCount = Math.max(0, getSheet_(SHEETS.VISITS).getLastRow() - 1);
    const bomCount = Math.max(0, getSheet_(SHEETS.BOMS).getLastRow() - 1);
    const pocCount = Math.max(0, getSheet_(SHEETS.POCS).getLastRow() - 1);
    return jsonOut_({
      ok: true,
      syncedAt: nowStr_(),
      deals: deals,
      counts: { visits: visitCount, boms: bomCount, pocs: pocCount },
    });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

// POST: 新增/更新商機、管理者刪除商機、寫入拜訪/配置/借測紀錄
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const action = body.action;

    if (action === 'verify_admin') {
      if (isAdminValid_(body.adminKey)) {
        return jsonOut_({ ok: true, isAdmin: true });
      }
      return jsonOut_({ ok: false, isAdmin: false, error: '管理者密鑰錯誤' });
    }

    if (action === 'upsert_deal') {
      const d = body.deal || {};
      const id = String(d.id || ('deal_' + Date.now()));
      const sh = getSheet_(SHEETS.DEALS);
      const lastRow = sh.getLastRow();
      const now = nowStr_();
      let existingRow = -1;
      let createdAt = d.createdAt || now;

      if (lastRow > 1) {
        const ids = sh.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0]) === id) {
            existingRow = i + 2;
            createdAt = String(sh.getRange(existingRow, 10).getValue() || now);
            break;
          }
        }
      }

      const rowData = [
        id,
        String(d.school || ''),
        String(d.stage || 'S2'),
        Number(d.qty) || 0,
        String(d.targetDate || ''),
        String(d.nextAction || ''),
        String(d.dueDate || ''),
        String(d.blocker || ''),
        String(d.owner || body.owner || ''),
        createdAt,
        now,
      ];

      if (existingRow > 0) {
        sh.getRange(existingRow, 1, 1, rowData.length).setValues([rowData]);
      } else {
        sh.appendRow(rowData);
      }
      return jsonOut_({ ok: true, deals: readDeals_(), syncedAt: now });
    }

    if (action === 'delete_deal') {
      // 後端強制驗證管理者密鑰，未授權一律拒絕
      if (!isAdminValid_(body.adminKey)) {
        return jsonOut_({ ok: false, error: '權限不足：僅管理者可刪除商機' });
      }
      const targetId = String(body.id || '');
      const sh = getSheet_(SHEETS.DEALS);
      const lastRow = sh.getLastRow();
      let deleted = false;
      if (lastRow > 1) {
        const ids = sh.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0]) === targetId) {
            sh.deleteRow(i + 2);
            deleted = true;
            break;
          }
        }
      }
      return jsonOut_({ ok: true, deleted: deleted, deals: readDeals_(), syncedAt: nowStr_() });
    }

    if (action === 'log_visit') {
      const v = body.visit || {};
      const sh = getSheet_(SHEETS.VISITS);
      sh.appendRow([
        'visit_' + Date.now(),
        nowStr_(),
        String(body.owner || ''),
        String(v.school || ''),
        String(v.contacts || ''),
        String(v.software || ''),
        String(v.quantity || ''),
        String(v.budget || ''),
        String(v.timeline || ''),
        String(v.concerns || ''),
        String(v.nextAction || ''),
      ]);
      return jsonOut_({ ok: true, syncedAt: nowStr_() });
    }

    if (action === 'log_bom') {
      const b = body.bom || {};
      const sh = getSheet_(SHEETS.BOMS);
      sh.appendRow([
        'bom_' + Date.now(),
        nowStr_(),
        String(body.owner || ''),
        String(b.school || ''),
        String(b.plan || ''),
        Number(b.qty) || 0,
        String(b.checkedSummary || ''),
        String(b.detail || ''),
      ]);
      return jsonOut_({ ok: true, syncedAt: nowStr_() });
    }

    if (action === 'log_poc') {
      const p = body.poc || {};
      const sh = getSheet_(SHEETS.POCS);
      sh.appendRow([
        'poc_' + Date.now(),
        nowStr_(),
        String(body.owner || ''),
        String(p.device || ''),
        String(p.period || ''),
        String(p.teacherContact || ''),
        String(p.itContact || ''),
        String(p.checkedSummary || ''),
        String(p.testNote || ''),
        String(p.briefingDate || ''),
        String(p.nextCommitDate || ''),
        String(p.verdictLabel || ''),
        String(p.verdictNote || ''),
      ]);
      return jsonOut_({ ok: true, syncedAt: nowStr_() });
    }

    return jsonOut_({ ok: false, error: '未知操作：' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
