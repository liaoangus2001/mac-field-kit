/* ==========================================================================
   Mac 教育外勤 — Minimalist Tap-First Field App + Google Sheets Team Sync
   Local-first offline PWA, multi-user cloud consolidation, admin-only delete
   ========================================================================== */

(function () {
  'use strict';

  // 若部署完 Apps Script 後想寫死預設團隊同步網址，可填於此處
  const DEFAULT_SYNC_URL = 'https://script.google.com/macros/s/AKfycbz49DOlIcBqYkdUd1EFQNF0w-pvCphld_33p4r51ZmKwn4LneDEZjmCl59JUuhJ6nss/exec';
  const LOCAL_FALLBACK_ADMIN_KEY = 'mac-admin-2026';

  function getTodayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function addDaysStr(baseDateStr, days) {
    const base = baseDateStr ? new Date(`${baseDateStr}T00:00:00`) : new Date();
    if (Number.isNaN(base.getTime())) return getTodayStr();
    base.setDate(base.getDate() + days);
    return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
  }

  const MONTH_MAP = {
    Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
    Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
  };

  function parseAnyDateParts(val) {
    const s = String(val ?? '').trim();
    if (!s) return null;
    // 1. YYYY-MM-DD or YYYY/MM/DD
    let m = s.match(/^(\d{4})[\-\/](\d{1,2})[\-\/](\d{1,2})/);
    if (m) return { y: m[1], m: m[2].padStart(2, '0'), d: m[3].padStart(2, '0') };
    // 2. JS Date.toString() e.g. "Thu Jan 07 2027 08:00:00 GMT+0800 (台北標準時間)"
    m = s.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})\s+(\d{4})\b/);
    if (m) return { y: m[3], m: MONTH_MAP[m[1]], d: m[2].padStart(2, '0') };
    // 3. Fallback Date() with parenthetical timezone stripped
    const cleaned = s.replace(/\s*\([^)]*\)\s*$/, '');
    const d = new Date(cleaned);
    if (!Number.isNaN(d.getTime())) {
      return {
        y: String(d.getFullYear()),
        m: String(d.getMonth() + 1).padStart(2, '0'),
        d: String(d.getDate()).padStart(2, '0'),
      };
    }
    return null;
  }

  function normalizeDateStr(val) {
    const s = String(val ?? '').trim();
    if (!s) return '';
    const p = parseAnyDateParts(s);
    return p ? `${p.y}-${p.m}-${p.d}` : s;
  }

  function normalizeTargetMonth(val) {
    const s = String(val ?? '').trim();
    if (!s) return '';
    const ym = s.match(/^(\d{4})[\/\-](\d{1,2})$/);
    if (ym) return `${ym[1]}/${ym[2].padStart(2, '0')}`;
    const p = parseAnyDateParts(s);
    if (p) return `${p.y}/${p.m}`;
    return s;
  }

  function normalizeDeal(d) {
    return {
      ...d,
      qty: Number(d.qty) || 0,
      targetDate: normalizeTargetMonth(d.targetDate),
      dueDate: normalizeDateStr(d.dueDate),
    };
  }

  function shortDate(iso) {
    const clean = normalizeDateStr(iso);
    if (!clean) return '未定';
    const parts = clean.split('-');
    return parts.length === 3 ? `${parts[1]}/${parts[2]}` : clean;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeDocHtml(str) {
    return escapeHtml(str).replace(/\n/g, '<br/>');
  }

  function parseQtyFromText(text) {
    const str = String(text || '');
    const pair = str.match(/師\D*(\d+)\D*生\D*(\d+)/) || str.match(/教師機\D*(\d+)\D*學生機\D*(\d+)/);
    if (pair) return String(Number(pair[1]) + Number(pair[2]));
    const nums = (str.match(/\d+/g) || []).map(Number).filter((n) => n > 0 && n <= 2000);
    return nums.length ? String(Math.max(...nums)) : '';
  }

  const ICONS = {
    visit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6"/><path d="M9 16h4"/></svg>',
    bom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/></svg>',
    poc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><path d="m9 15 2 2 4-4"/></svg>',
    crm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" x2="12" y1="2" y2="15"/></svg>',
    cloudUp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2"/><path d="M12 12v9"/><path d="m16 16-4-4-4 4"/></svg>',
    reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" x2="8" y1="13" y2="13"/><line x1="16" x2="8" y1="17" y2="17"/></svg>',
    csv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><path d="M8 13h2"/><path d="M8 17h2"/><path d="M14 13h2"/><path d="M14 17h2"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg>',
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>',
    arrowRight: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>',
    laptop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16"/></svg>',
    monitor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/></svg>',
    cpu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  };

  // --------------------------------------------------------------------------
  // DOMAIN CONFIG
  // --------------------------------------------------------------------------
  const NAV_TABS = [
    { id: 'visit', short: '拜訪', label: '拜訪', icon: 'visit' },
    { id: 'bom', short: '配置', label: '配置', icon: 'bom' },
    { id: 'poc', short: '借測', label: '借測', icon: 'poc' },
    { id: 'crm', short: '商機', label: '商機', icon: 'crm' },
  ];

  const VISIT_FIELDS = [
    { key: 'school', label: '學校 / 科系', required: true, placeholder: '例：新北高工 資訊科' },
    { key: 'contacts', label: '關鍵窗口', required: true, placeholder: '老師 / IT / 決策主管' },
    {
      key: 'software',
      label: '教學軟體',
      required: true,
      placeholder: '軟體名稱與版本',
      chips: ['Final Cut', 'Adobe CC', 'Xcode', 'Python', '地端 AI'],
    },
    { key: 'quantity', label: '教室與台數', required: true, placeholder: '例：1 間（師 1 + 生 30）' },
    {
      key: 'budget',
      label: '預算與途徑',
      required: true,
      placeholder: '例：160 萬／補助計畫',
      chips: ['共契', '公開招標', '教育部補助', '校內自籌', '租賃分期'],
    },
    { key: 'timeline', label: '預計時程', required: true, placeholder: '例：3 月招標、8 月上線' },
    { key: 'concerns', label: '顧慮 / 沿用周邊', required: false, placeholder: '選填：軟體相容、沿用螢幕等' },
    { key: 'nextAction', label: '下一步與期限', required: true, placeholder: '例：1/08 前寄三檔報價' },
  ];

  const BOM_PLANS = [
    { id: 'A', code: 'A', name: '教師先行', sub: '先導示範', icon: 'laptop', tags: ['教師機', '無線投影', 'Apple 課堂'], defaultQty: '2' },
    { id: 'B', code: 'B', name: 'Mac Lab', sub: '影音 / 設計 / 專題', icon: 'monitor', tags: ['標準班級', '高色準', '靜音效能'], defaultQty: '31' },
    { id: 'C', code: 'C', name: 'AI Lab', sub: '地端 AI / 運算', icon: 'cpu', tags: ['高記憶體', '地端模型', 'RAG 教材'], defaultQty: '21' },
  ];

  const BOM_ADDONS = [
    { id: 'peripherals', title: '周邊與線材', hint: '螢幕 / 鍵鼠 / 轉接線 / 防盜鎖', placeholder: '例：沿用螢幕、新購鍵鼠 30 組' },
    { id: 'broadcast', title: '教學廣播', hint: '硬體切換器 / Apple 課堂', placeholder: '例：Apple 課堂＋無線投影' },
    { id: 'software', title: '教學軟體', hint: '授權版本 / 買斷或訂閱', placeholder: '例：既有 Adobe CC＋教育套裝' },
    { id: 'mdm', title: 'ASM & MDM', hint: 'Jamf School / SUDO MDM', placeholder: '例：已有 ASM，導入 31 授權' },
    { id: 'deploy', title: '現場施工', hint: '定位 / 整線 / 802.1X', placeholder: '例：週末施工含包材清運' },
    { id: 'training', title: '教育訓練', hint: 'IT 交接 / 教師研習', placeholder: '例：IT 1 場＋教師 2 場' },
  ];

  const POC_TESTS = [
    { id: 'sw', label: '核心軟體' },
    { id: 'perf', label: '效能靜音' },
    { id: 'env', label: '網路 / MDM' },
    { id: 'teach', label: '教師試教' },
  ];

  const CRM_STAGES = [
    { code: 'S1', name: '開發', color: '#86868B' },
    { code: 'S2', name: '訪談', color: '#0071E3' },
    { code: 'S3', name: '提案', color: '#5856D6' },
    { code: 'S4', name: '借測', color: '#FF9500' },
    { code: 'S5', name: '招標', color: '#AF52DE' },
    { code: 'S6', name: '成交', color: '#34C759' },
  ];

  function createDefaultDeals() {
    const today = getTodayStr();
    return [
      {
        id: 'd1',
        school: '台北範例科大 數媒系',
        stage: 'S3',
        qty: 30,
        targetDate: '2027/02',
        blocker: '3D 外掛相容與螢幕交期',
        nextAction: '確認外掛清單後寄正式報價',
        dueDate: addDaysStr(today, 5),
        owner: '範例業務',
      },
      {
        id: 'd2',
        school: '新北範例高中 資訊科',
        stage: 'S4',
        qty: 40,
        targetDate: '2027/02',
        blocker: '802.1X 憑證派送支援',
        nextAction: '陪同 IT 完成 MDM 測試結案',
        dueDate: addDaysStr(today, 8),
        owner: '範例業務',
      },
      {
        id: 'd3',
        school: '中華範例大學 AI 學程',
        stage: 'S2',
        qty: 10,
        targetDate: '2027/04',
        blocker: '缺必跑軟體清單與預算',
        nextAction: '致電許主任補齊軟體清單',
        dueDate: addDaysStr(today, -2),
        owner: '範例業務',
      },
    ];
  }

  // --------------------------------------------------------------------------
  // STATE & ADMIN SESSION
  // --------------------------------------------------------------------------
  const STORAGE_KEY = 'mfk_state_v4';
  const ADMIN_SESSION_KEY = 'mfk_admin_key';

  function createDefaultState() {
    return {
      activeTab: 'visit',
      brandName: 'Mac 教育外勤',
      userName: '',
      syncUrl: DEFAULT_SYNC_URL,
      lastSyncAt: '',
      visitData: {
        school: '',
        contacts: '',
        software: '',
        quantity: '',
        budget: '',
        timeline: '',
        concerns: '',
        nextAction: '',
      },
      bom: {
        selectedPlan: 'B',
        planQty: '31',
        bomSchoolName: '',
        addonChecked: {
          peripherals: false,
          broadcast: false,
          software: false,
          mdm: false,
          deploy: false,
          training: false,
        },
        addonNotes: {},
      },
      pocData: {
        device: '',
        period: '',
        teacherContact: '',
        itContact: '',
        checks: { sw: true, perf: true, env: true, teach: false },
        testNote: '',
        briefingDate: '',
        nextCommitDate: '',
        verdict: 'pass',
        verdictNote: '',
      },
      deals: createDefaultDeals(),
      stageFilter: 'ALL',
      crmSearch: '',
    };
  }

  function loadState() {
    const def = createDefaultState();
    try {
      const saved =
        localStorage.getItem(STORAGE_KEY) ||
        localStorage.getItem('mfk_state_v3') ||
        localStorage.getItem('mfk_state_v2');
      if (saved) {
        const p = JSON.parse(saved);
        return {
          ...def,
          ...p,
          syncUrl: p.syncUrl || DEFAULT_SYNC_URL,
          visitData: { ...def.visitData, ...(p.visitData || {}) },
          bom: {
            ...def.bom,
            ...(p.bom || {}),
            addonChecked: { ...def.bom.addonChecked, ...((p.bom && p.bom.addonChecked) || {}) },
            addonNotes: { ...((p.bom && p.bom.addonNotes) || {}) },
          },
          pocData: {
            ...def.pocData,
            ...(p.pocData || {}),
            checks: { ...def.pocData.checks, ...((p.pocData && p.pocData.checks) || {}) },
          },
          deals: Array.isArray(p.deals) ? p.deals.map(normalizeDeal) : def.deals,
        };
      }
    } catch {}
    return def;
  }

  let state = loadState();
  let adminKey = '';
  try {
    adminKey = sessionStorage.getItem(ADMIN_SESSION_KEY) || '';
  } catch {}
  let isSyncing = false;
  let syncError = false;
  let deferredInstallPrompt = null;
  let toastTimer = null;
  let editingDealId = null;

  function isAdmin() {
    return Boolean(adminKey);
  }

  function hasSync() {
    return Boolean((state.syncUrl || '').trim());
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }

  function getMetrics() {
    const today = getTodayStr();
    const requiredTotal = VISIT_FIELDS.filter((f) => f.required).length;
    const requiredDone = VISIT_FIELDS.filter(
      (f) => f.required && (state.visitData[f.key] || '').trim().length > 0
    ).length;
    const bomChecked = Object.values(state.bom.addonChecked).filter(Boolean).length;
    const totalUnits = state.deals.reduce((s, d) => s + (Number(d.qty) || 0), 0);
    const overdueCount = state.deals.filter(
      (d) => d.stage !== 'S6' && d.dueDate && d.dueDate < today
    ).length;
    return { today, requiredTotal, requiredDone, bomChecked, totalUnits, overdueCount };
  }

  // --------------------------------------------------------------------------
  // CLOUD SYNC (Google Apps Script)
  // --------------------------------------------------------------------------
  function updateSyncButtonUI() {
    const btn = document.getElementById('syncBtn');
    if (!btn) return;
    if (!hasSync()) {
      btn.classList.add('hidden');
      return;
    }
    btn.classList.remove('hidden');
    btn.classList.toggle('syncing', isSyncing);
    btn.classList.toggle('sync-ok', !isSyncing && !syncError && Boolean(state.lastSyncAt));
  }

  async function pullFromCloud(silent = false) {
    if (!hasSync()) return false;
    isSyncing = true;
    syncError = false;
    updateSyncButtonUI();
    try {
      const sep = state.syncUrl.includes('?') ? '&' : '?';
      const res = await fetch(`${state.syncUrl}${sep}t=${Date.now()}`, { method: 'GET' });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || '同步失敗');
      if (Array.isArray(data.deals)) {
        state.deals = data.deals.map(normalizeDeal);
      }
      state.lastSyncAt = data.syncedAt || new Date().toLocaleTimeString('zh-TW', { hour12: false });
      persist();
      isSyncing = false;
      syncError = false;
      updateSyncButtonUI();
      renderAll();
      if (!silent) showToast(`已同步（共 ${state.deals.length} 筆商機）`);
      return true;
    } catch (err) {
      isSyncing = false;
      syncError = true;
      updateSyncButtonUI();
      if (!silent) showToast('雲端同步失敗，已保留本機資料');
      return false;
    }
  }

  async function postCloud(payload) {
    if (!hasSync()) return { ok: false, offline: true };
    isSyncing = true;
    updateSyncButtonUI();
    try {
      const res = await fetch(state.syncUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      isSyncing = false;
      syncError = !data.ok;
      if (data.ok && data.syncedAt) state.lastSyncAt = data.syncedAt;
      if (data.ok && Array.isArray(data.deals)) state.deals = data.deals.map(normalizeDeal);
      persist();
      updateSyncButtonUI();
      return data;
    } catch (err) {
      isSyncing = false;
      syncError = true;
      updateSyncButtonUI();
      return { ok: false, error: '網路連線異常' };
    }
  }

  async function verifyAndUnlockAdmin(passcode) {
    const key = String(passcode || '').trim();
    if (!key) {
      showToast('請輸入管理者密鑰');
      return false;
    }
    if (hasSync()) {
      const res = await postCloud({ action: 'verify_admin', adminKey: key });
      if (!res.ok || !res.isAdmin) {
        showToast(res.error || '管理者密鑰錯誤');
        return false;
      }
    } else if (key !== LOCAL_FALLBACK_ADMIN_KEY) {
      showToast('密鑰錯誤（本機預設：mac-admin-2026）');
      return false;
    }

    adminKey = key;
    try {
      sessionStorage.setItem(ADMIN_SESSION_KEY, key);
    } catch {}
    showToast('已開啟管理者模式');
    renderAll();
    return true;
  }

  function lockAdmin() {
    adminKey = '';
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {}
    showToast('已鎖定管理者模式');
    renderAll();
  }

  // --------------------------------------------------------------------------
  // TOAST / CLIPBOARD / SHARE / EXPORT
  // --------------------------------------------------------------------------
  function showToast(msg) {
    const t = document.getElementById('toast');
    const txt = document.getElementById('toastText');
    if (!t || !txt) return;
    txt.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
  }

  function copyText(text, label = '已複製') {
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        showToast(label);
      } catch {
        showToast('請手動複製');
      }
      document.body.removeChild(ta);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast(label)).catch(fallback);
    } else {
      fallback();
    }
  }

  async function shareOrCopy(title, text, label) {
    if (navigator.share) {
      try {
        await navigator.share({ title, text });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
      }
    }
    copyText(text, label);
  }

  function buildVisitReport() {
    return [
      `【${state.brandName}｜拜訪快報】${state.userName ? `（${state.userName}）` : ''}`,
      ...VISIT_FIELDS.map((f) => `${f.label}：${(state.visitData[f.key] || '').trim() || '—'}`),
    ].join('\n');
  }

  function buildBomReport() {
    const plan = BOM_PLANS.find((p) => p.id === state.bom.selectedPlan) || BOM_PLANS[1];
    const addons = BOM_ADDONS.map((a) => {
      const mark = state.bom.addonChecked[a.id] ? '✓' : '☐';
      const note = (state.bom.addonNotes[a.id] || '').trim();
      return `${mark} ${a.title}${note ? `（${note}）` : ''}`;
    });
    return [
      `【${state.brandName}｜配置需求】${state.userName ? `（${state.userName}）` : ''}`,
      `學校：${(state.bom.bomSchoolName || state.visitData.school || '').trim() || '—'}`,
      `方案：${plan.code} ${plan.name} × ${state.bom.planQty || 0} 套`,
      '配套：',
      ...addons,
    ].join('\n');
  }

  function buildPocReport() {
    const p = state.pocData;
    const vMap = { pass: '通過', conditional: '有條件通過', hold: '暫緩' };
    const checkedTests = POC_TESTS.filter((t) => p.checks[t.id]).map((t) => t.label).join('、') || '—';
    return [
      `【${state.brandName}｜借測確認】${state.userName ? `（${state.userName}）` : ''}`,
      `機型：${p.device || '—'}`,
      `期間：${p.period || '—'}`,
      `窗口：師 ${p.teacherContact || '—'} ／ IT ${p.itContact || '—'}`,
      `驗收：${checkedTests}${p.testNote ? `（${p.testNote}）` : ''}`,
      `簡報日：${p.briefingDate || '—'} ｜ 請購日：${p.nextCommitDate || '—'}`,
      `判定：${vMap[p.verdict] || ''}${p.verdictNote ? `（${p.verdictNote}）` : ''}`,
    ].join('\n');
  }

  function buildWeeklyReport() {
    const { totalUnits } = getMetrics();
    return [
      `【${state.brandName}｜團隊商機（${state.deals.length} 案 / ${totalUnits} 台）】`,
      ...state.deals.map(
        (d, i) =>
          `${i + 1}. [${d.stage}] ${d.school}（${d.qty}台｜${d.owner || '未標註'}｜${d.targetDate || '未定'}）\n   下一步：${d.nextAction}（${d.dueDate || '未定'}）${d.blocker ? `\n   卡點：${d.blocker}` : ''}`
      ),
    ].join('\n');
  }

  function downloadFile(content, filename, mime) {
    try {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    } catch {
      return false;
    }
  }

  function exportWord() {
    const today = getTodayStr();
    const plan = BOM_PLANS.find((p) => p.id === state.bom.selectedPlan) || BOM_PLANS[1];
    const p = state.pocData;
    const vMap = { pass: '通過', conditional: '有條件通過', hold: '暫緩' };
    const html = `<!DOCTYPE html><html lang="zh-Hant-TW"><head><meta charset="UTF-8"/><style>
      body{font-family:"PingFang TC","Microsoft JhengHei",sans-serif;font-size:11pt;color:#0F172A;line-height:1.55;margin:24px}
      h1{font-size:16pt;border-bottom:2px solid #4F46E5;padding-bottom:6px}
      h2{font-size:12.5pt;color:#4F46E5;margin-top:18px}
      table{width:100%;border-collapse:collapse;font-size:10pt;margin-bottom:12px}
      th,td{border:1px solid #CBD5E1;padding:6px 8px;text-align:left;vertical-align:top}
      th{background:#EEF2FF}
    </style></head><body>
      <h1>${escapeDocHtml(state.brandName)}｜外勤報告（${today}）</h1>
      <h2>一、拜訪紀錄</h2>
      <table>${VISIT_FIELDS.map((f) => `<tr><th style="width:26%">${escapeDocHtml(f.label)}</th><td>${escapeDocHtml(state.visitData[f.key] || '—')}</td></tr>`).join('')}</table>
      <h2>二、快速配置</h2>
      <p>學校：${escapeDocHtml(state.bom.bomSchoolName || state.visitData.school || '—')} ｜ 方案：${plan.code} ${plan.name} × ${escapeDocHtml(state.bom.planQty)} 套</p>
      <table>${BOM_ADDONS.map((a) => `<tr><th style="width:8%;text-align:center">${state.bom.addonChecked[a.id] ? '☑' : '☐'}</th><th style="width:22%">${escapeDocHtml(a.title)}</th><td>${escapeDocHtml(state.bom.addonNotes[a.id] || '—')}</td></tr>`).join('')}</table>
      <h2>三、借測確認</h2>
      <table>
        <tr><th style="width:26%">機型 / 期間</th><td>${escapeDocHtml(p.device || '—')} ｜ ${escapeDocHtml(p.period || '—')}</td></tr>
        <tr><th>測試窗口</th><td>教師：${escapeDocHtml(p.teacherContact || '—')} ／ IT：${escapeDocHtml(p.itContact || '—')}</td></tr>
        <tr><th>驗收項目</th><td>${POC_TESTS.map((t) => `${p.checks[t.id] ? '☑' : '☐'} ${t.label}`).join('　')}${p.testNote ? `<br/>${escapeDocHtml(p.testNote)}` : ''}</td></tr>
        <tr><th>簡報 / 請購日</th><td>${escapeDocHtml(p.briefingDate || '—')} ／ ${escapeDocHtml(p.nextCommitDate || '—')}</td></tr>
        <tr><th>結案判定</th><td>${vMap[p.verdict] || ''}${p.verdictNote ? `（${escapeDocHtml(p.verdictNote)}）` : ''}</td></tr>
      </table>
      <h2>四、商機進度（${state.deals.length} 案）</h2>
      <table><thead><tr><th>學校</th><th>業務</th><th>階段</th><th>台數</th><th>預計</th><th>下一步</th><th>期限</th><th>卡點</th></tr></thead><tbody>
        ${state.deals.map((d) => `<tr><td>${escapeDocHtml(d.school)}</td><td>${escapeDocHtml(d.owner || '—')}</td><td>${escapeDocHtml(d.stage)}</td><td>${escapeDocHtml(d.qty)}</td><td>${escapeDocHtml(d.targetDate)}</td><td>${escapeDocHtml(d.nextAction)}</td><td>${escapeDocHtml(d.dueDate)}</td><td>${escapeDocHtml(d.blocker || '—')}</td></tr>`).join('')}
      </tbody></table>
    </body></html>`;
    downloadFile('\ufeff' + html, `Mac外勤報告_${today}.doc`, 'application/msword;charset=utf-8');
    showToast('已匯出 Word');
  }

  function exportCsv() {
    const today = getTodayStr();
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [
      ['學校', '負責業務', '階段', '台數', '預計採購', '下一步', '完成日', '卡點'].map(esc).join(','),
      ...state.deals.map((d) =>
        [d.school, d.owner, d.stage, d.qty, d.targetDate, d.nextAction, d.dueDate, d.blocker].map(esc).join(',')
      ),
    ];
    downloadFile('\ufeff' + rows.join('\r\n'), `商機_${today}.csv`, 'text/csv;charset=utf-8');
    showToast('已匯出 CSV');
  }

  function exportBackup() {
    const today = getTodayStr();
    downloadFile(JSON.stringify(state, null, 2), `Mac外勤備份_${today}.json`, 'application/json');
    showToast('已下載備份');
  }

  function handleImportFile(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target.result || ''));
        state = { ...createDefaultState(), ...parsed };
        persist();
        renderAll();
        showToast('已還原備份');
      } catch {
        showToast('備份檔格式無效');
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  // --------------------------------------------------------------------------
  // RENDER CHROME
  // --------------------------------------------------------------------------
  function renderChrome() {
    const m = getMetrics();
    const titleEl = document.getElementById('brandTitle');
    if (titleEl) titleEl.textContent = state.brandName;
    updateSyncButtonUI();

    const desktopNav = document.getElementById('desktopNav');
    if (desktopNav) {
      desktopNav.innerHTML = NAV_TABS.map((t) => {
        const active = state.activeTab === t.id;
        let badge = '';
        if (t.id === 'visit' && m.requiredDone > 0) badge = `<span class="nav-badge">${m.requiredDone}/${m.requiredTotal}</span>`;
        else if (t.id === 'crm' && m.overdueCount > 0) badge = `<span class="nav-badge danger">${m.overdueCount}</span>`;
        return `<button type="button" class="desktop-tab ${active ? 'active' : ''}" data-switch-tab="${t.id}">${ICONS[t.icon]}<span>${t.label}</span>${badge}</button>`;
      }).join('');
    }

    const mobileTabbar = document.getElementById('mobileTabbar');
    if (mobileTabbar) {
      mobileTabbar.innerHTML = NAV_TABS.map((t) => {
        const active = state.activeTab === t.id;
        let dot = '';
        if (t.id === 'visit' && m.requiredDone > 0) dot = `<span class="tab-dot">${m.requiredDone}</span>`;
        else if (t.id === 'bom' && m.bomChecked > 0) dot = `<span class="tab-dot">${m.bomChecked}</span>`;
        else if (t.id === 'crm' && m.overdueCount > 0) dot = `<span class="tab-dot danger">${m.overdueCount}</span>`;
        return `<button type="button" class="mobile-tab ${active ? 'active' : ''}" data-switch-tab="${t.id}">${ICONS[t.icon]}<span>${t.short}</span>${dot}</button>`;
      }).join('');
    }
  }

  // --------------------------------------------------------------------------
  // TAB 1: VISIT
  // --------------------------------------------------------------------------
  function renderVisitView() {
    const m = getMetrics();
    const pct = Math.round((m.requiredDone / m.requiredTotal) * 100);

    return `
      <div class="view-stack">
        <div class="view-bar">
          <div class="view-title-group">
            <h2 class="view-title">拜訪</h2>
            <span class="pill ${pct === 100 ? 'done' : ''} tabular" id="visitProgressPill">${m.requiredDone}/${m.requiredTotal}</span>
          </div>
          <div class="action-row">
            <button type="button" class="btn btn-ghost" data-action="visit-clear" title="清空">${ICONS.reset}</button>
            ${hasSync() ? `<button type="button" class="btn btn-soft" data-action="visit-upload">${ICONS.cloudUp}<span>上傳</span></button>` : ''}
            <button type="button" class="btn btn-soft" data-action="visit-share">${ICONS.share}<span>分享</span></button>
            <button type="button" class="btn btn-primary" data-action="visit-copy">${ICONS.copy}<span>複製</span></button>
          </div>
        </div>

        <div class="slim-progress">
          <div class="slim-progress-fill ${pct === 100 ? 'done' : ''}" id="visitProgressBar" style="width:${pct}%"></div>
        </div>

        <section class="card form-sheet">
          <div class="form-grid cols-2">
            ${VISIT_FIELDS.map((f) => {
              const val = state.visitData[f.key] || '';
              const filled = val.trim().length > 0;
              return `
                <div class="form-row">
                  <div class="row-head">
                    <label class="row-label" for="v_${f.key}">
                      ${f.required ? `<span class="req-dot ${filled ? 'filled' : ''}" id="v_dot_${f.key}"></span>` : ''}
                      <span>${f.label}</span>
                    </label>
                  </div>
                  <input
                    id="v_${f.key}"
                    type="text"
                    class="input"
                    data-visit-field="${f.key}"
                    value="${escapeHtml(val)}"
                    placeholder="${escapeHtml(f.placeholder)}"
                  />
                  ${
                    f.chips
                      ? `<div class="chip-row">
                          ${f.chips
                            .map((ch) => {
                              const act = val.includes(ch);
                              return `<button type="button" class="chip ${act ? 'active' : ''}" data-visit-chip="${f.key}" data-chip-val="${escapeHtml(ch)}">${act ? '✓ ' : ''}${escapeHtml(ch)}</button>`;
                            })
                            .join('')}
                        </div>`
                      : ''
                  }
                </div>`;
            }).join('')}
          </div>
        </section>

        <div class="bridge-row">
          <button type="button" class="bridge-btn" data-action="sync-to-bom">
            <span>帶入配置</span>${ICONS.arrowRight}
          </button>
          <button type="button" class="bridge-btn primary" data-action="sync-to-crm">
            ${ICONS.plus}<span>存成商機</span>
          </button>
        </div>
      </div>`;
  }

  // --------------------------------------------------------------------------
  // TAB 2: BOM
  // --------------------------------------------------------------------------
  function renderBomView() {
    const m = getMetrics();
    return `
      <div class="view-stack">
        <div class="view-bar">
          <h2 class="view-title">配置</h2>
          <div class="action-row">
            ${hasSync() ? `<button type="button" class="btn btn-soft" data-action="bom-upload">${ICONS.cloudUp}<span>上傳</span></button>` : ''}
            <button type="button" class="btn btn-soft" data-action="bom-share">${ICONS.share}<span>分享</span></button>
            <button type="button" class="btn btn-primary" data-action="bom-copy">${ICONS.copy}<span>複製</span></button>
          </div>
        </div>

        <div class="bom-top-row">
          <input
            type="text"
            class="input"
            data-bom-school
            value="${escapeHtml(state.bom.bomSchoolName)}"
            placeholder="學校 / 科系"
          />
          <div class="qty-stepper" aria-label="套數">
            <button type="button" class="qty-btn" data-qty-step="-1" aria-label="減 1">−</button>
            <input type="number" min="1" class="qty-input tabular" data-bom-qty value="${escapeHtml(state.bom.planQty)}" aria-label="套數" />
            <button type="button" class="qty-btn" data-qty-step="1" aria-label="加 1">+</button>
          </div>
        </div>

        <div class="plan-grid">
          ${BOM_PLANS.map((plan) => {
            const active = state.bom.selectedPlan === plan.id;
            return `
              <button type="button" class="plan-card ${active ? 'active' : ''}" data-select-plan="${plan.id}">
                <div class="plan-head">
                  <div class="plan-left">
                    <div class="plan-icon">${ICONS[plan.icon]}</div>
                    <div>
                      <div class="plan-code">方案 ${plan.code}</div>
                      <div class="plan-name">${plan.name}</div>
                    </div>
                  </div>
                  <span class="pill tabular">${plan.defaultQty} 套</span>
                </div>
                <div class="plan-sub">${plan.sub}</div>
                <div class="chip-row">
                  ${plan.tags.map((t) => `<span class="chip">${t}</span>`).join('')}
                </div>
              </button>`;
          }).join('')}
        </div>

        <div class="section-label">
          <span>配套項目</span>
          <span class="pill ${m.bomChecked === BOM_ADDONS.length ? 'done' : ''} tabular" id="bomAddonCounter">${m.bomChecked}/${BOM_ADDONS.length}</span>
        </div>

        <div class="addon-grid">
          ${BOM_ADDONS.map((a) => {
            const checked = !!state.bom.addonChecked[a.id];
            const note = state.bom.addonNotes[a.id] || '';
            return `
              <div class="addon-item ${checked ? 'checked' : ''}" id="addon_item_${a.id}">
                <label class="addon-toggle">
                  <div class="addon-left">
                    <input type="checkbox" class="custom-check" data-addon-check="${a.id}" ${checked ? 'checked' : ''} />
                    <div>
                      <div class="addon-name">${a.title}</div>
                      <div class="addon-hint">${a.hint}</div>
                    </div>
                  </div>
                </label>
                ${
                  checked
                    ? `<input type="text" class="input" data-addon-note="${a.id}" value="${escapeHtml(note)}" placeholder="${escapeHtml(a.placeholder)}" />`
                    : ''
                }
              </div>`;
          }).join('')}
        </div>
      </div>`;
  }

  // --------------------------------------------------------------------------
  // TAB 3: POC
  // --------------------------------------------------------------------------
  function renderPocView() {
    const p = state.pocData;
    return `
      <div class="view-stack">
        <div class="view-bar">
          <h2 class="view-title">借測</h2>
          <div class="action-row">
            ${hasSync() ? `<button type="button" class="btn btn-soft" data-action="poc-upload">${ICONS.cloudUp}<span>上傳</span></button>` : ''}
            <button type="button" class="btn btn-soft" data-action="poc-share">${ICONS.share}<span>分享</span></button>
            <button type="button" class="btn btn-primary" data-action="poc-copy">${ICONS.copy}<span>複製</span></button>
          </div>
        </div>

        <section class="card form-sheet">
          <div class="form-grid cols-2">
            <div class="form-row">
              <label class="row-label" for="poc_device">借測機型</label>
              <input id="poc_device" type="text" class="input" data-poc-field="device" value="${escapeHtml(p.device)}" placeholder="例：Mac mini M4 × 2" />
            </div>
            <div class="form-row">
              <div class="row-head">
                <label class="row-label" for="poc_period">借測期間</label>
                <button type="button" class="chip" data-action="poc-fill-14d">+14天</button>
              </div>
              <input id="poc_period" type="text" class="input tabular" data-poc-field="period" value="${escapeHtml(p.period)}" placeholder="7–14 天" />
            </div>
            <div class="form-row">
              <label class="row-label" for="poc_teacher">教師窗口</label>
              <input id="poc_teacher" type="text" class="input" data-poc-field="teacherContact" value="${escapeHtml(p.teacherContact)}" placeholder="授課 / 試教老師" />
            </div>
            <div class="form-row">
              <label class="row-label" for="poc_it">IT 窗口</label>
              <input id="poc_it" type="text" class="input" data-poc-field="itContact" value="${escapeHtml(p.itContact)}" placeholder="網管 / MDM 窗口" />
            </div>
          </div>
        </section>

        <section class="card card-pad view-stack" style="gap:10px;">
          <div class="row-label">驗收重點</div>
          <div class="poc-checks">
            ${POC_TESTS.map((t) => {
              const chk = !!p.checks[t.id];
              return `
                <label class="poc-check-pill ${chk ? 'checked' : ''}">
                  <input type="checkbox" class="custom-check" data-poc-check="${t.id}" ${chk ? 'checked' : ''} />
                  <span>${t.label}</span>
                </label>`;
            }).join('')}
          </div>
          <input type="text" class="input" data-poc-field="testNote" value="${escapeHtml(p.testNote)}" placeholder="驗收備註（選填）" />
        </section>

        <section class="card form-sheet">
          <div class="form-grid cols-2">
            <div class="form-row">
              <label class="row-label" for="poc_brief">成果簡報日</label>
              <input id="poc_brief" type="text" class="input tabular" data-poc-field="briefingDate" value="${escapeHtml(p.briefingDate)}" placeholder="例：1/14 10:00" />
            </div>
            <div class="form-row">
              <label class="row-label" for="poc_commit">預計請購日</label>
              <input id="poc_commit" type="text" class="input tabular" data-poc-field="nextCommitDate" value="${escapeHtml(p.nextCommitDate)}" placeholder="例：1/20 送簽" />
            </div>
          </div>
          <div class="form-row">
            <div class="row-label">結案判定</div>
            <div class="segmented">
              ${[
                { id: 'pass', label: '通過' },
                { id: 'conditional', label: '有條件' },
                { id: 'hold', label: '暫緩' },
              ]
                .map(
                  (v) =>
                    `<button type="button" class="seg-btn ${p.verdict === v.id ? `active-${v.id}` : ''}" data-poc-verdict="${v.id}">${v.label}</button>`
                )
                .join('')}
            </div>
            <input type="text" class="input" data-poc-field="verdictNote" value="${escapeHtml(p.verdictNote)}" placeholder="結案備註（選填）" />
          </div>
        </section>
      </div>`;
  }

  // --------------------------------------------------------------------------
  // TAB 4: CRM (Team Shared + Admin-Only Delete)
  // --------------------------------------------------------------------------
  function renderCrmView() {
    const m = getMetrics();
    const q = (state.crmSearch || '').trim().toLowerCase();
    const filtered = state.deals.filter((d) => {
      if (state.stageFilter !== 'ALL' && d.stage !== state.stageFilter) return false;
      if (!q) return true;
      return (
        (d.school || '').toLowerCase().includes(q) ||
        (d.owner || '').toLowerCase().includes(q) ||
        (d.blocker || '').toLowerCase().includes(q) ||
        (d.nextAction || '').toLowerCase().includes(q)
      );
    });

    const stageCounts = CRM_STAGES.map((s) => ({
      ...s,
      count: state.deals.filter((d) => d.stage === s.code).length,
    }));

    return `
      <div class="view-stack">
        <div class="view-bar">
          <div class="view-title-group">
            <h2 class="view-title">商機</h2>
            ${
              isAdmin()
                ? `<button type="button" class="admin-badge" data-action="lock-admin" title="點擊鎖定管理模式">管理中 · 鎖定</button>`
                : ''
            }
          </div>
          <div class="action-row">
            <button type="button" class="btn btn-soft" data-action="crm-share">${ICONS.share}<span>週報</span></button>
            <button type="button" class="btn btn-primary" data-action="open-add-deal">${ICONS.plus}<span>新增</span></button>
          </div>
        </div>

        ${
          hasSync()
            ? `<div class="sync-banner">
                <span class="sync-status">
                  <span class="sync-dot ${syncError ? 'error' : 'online'}"></span>
                  <span>${syncError ? '雲端連線異常' : state.lastSyncAt ? `團隊已同步 · ${state.lastSyncAt.slice(-8)}` : '團隊雲端已連線'}</span>
                </span>
                <button type="button" class="chip" data-action="manual-sync">立即同步</button>
              </div>`
            : ''
        }

        <div class="kpi-strip">
          <div class="kpi-box">
            <div class="kpi-label">進行中</div>
            <div class="kpi-num tabular">${state.deals.length}<span class="kpi-unit">案</span></div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">預估規模</div>
            <div class="kpi-num accent tabular">${m.totalUnits}<span class="kpi-unit">台</span></div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">已逾期</div>
            <div class="kpi-num ${m.overdueCount > 0 ? 'danger' : 'success'} tabular">${m.overdueCount}<span class="kpi-unit">筆</span></div>
          </div>
        </div>

        ${
          state.deals.length
            ? `<div class="pipeline-bar">
                ${stageCounts
                  .filter((s) => s.count > 0)
                  .map((s) => `<div class="pipeline-seg" style="flex-grow:${s.count};background:${s.color};" title="${s.code} ${s.name}: ${s.count}"></div>`)
                  .join('')}
              </div>`
            : ''
        }

        <div class="search-wrap">
          ${ICONS.search}
          <input type="search" class="input search-input" id="crmSearchInput" value="${escapeHtml(state.crmSearch)}" placeholder="搜尋學校、業務、卡點或行動..." />
        </div>

        <div class="stage-strip">
          <button type="button" class="stage-pill tabular ${state.stageFilter === 'ALL' ? 'active' : ''}" data-stage-filter="ALL">全部 ${state.deals.length}</button>
          ${stageCounts
            .map(
              (s) =>
                `<button type="button" class="stage-pill tabular ${state.stageFilter === s.code ? 'active' : ''}" data-stage-filter="${s.code}">${s.code} ${s.name} ${s.count}</button>`
            )
            .join('')}
        </div>

        <div class="view-stack" style="gap:10px;" id="dealListContainer">
          ${renderDealCards(filtered, m.today)}
        </div>
      </div>`;
  }

  function renderDealCards(list, today) {
    if (!list.length) return `<div class="card empty-state">目前沒有符合的商機</div>`;
    const adminUnlocked = isAdmin();
    return list
      .map((d) => {
        const overdue = d.stage !== 'S6' && d.dueDate && d.dueDate < today;
        return `
          <article class="card deal-card ${overdue ? 'overdue' : ''}">
            <div class="deal-top">
              <div style="min-width:0;">
                <h3 class="deal-name">${escapeHtml(d.school)}</h3>
                <div class="deal-sub tabular">
                  <span class="pill">${escapeHtml(d.qty)} 台</span>
                  ${d.owner ? `<span class="owner-tag">${escapeHtml(d.owner)}</span>` : ''}
                  <span>預計 ${escapeHtml(d.targetDate || '未定')}</span>
                </div>
              </div>
              <div class="deal-actions">
                <select class="stage-select stage-${d.stage}" data-deal-stage="${d.id}" aria-label="階段">
                  ${CRM_STAGES.map((s) => `<option value="${s.code}" ${d.stage === s.code ? 'selected' : ''}>${s.code} ${s.name}</option>`).join('')}
                </select>
                <button type="button" class="icon-btn sm" data-edit-deal="${d.id}" aria-label="編輯">${ICONS.edit}</button>
                ${
                  adminUnlocked
                    ? `<button type="button" class="btn-danger-icon" data-delete-deal="${d.id}" title="管理者刪除" aria-label="刪除">${ICONS.trash}</button>`
                    : ''
                }
              </div>
            </div>

            <div class="deal-next-row">
              <span class="deal-next-text">${escapeHtml(d.nextAction)}</span>
              <span class="deal-due tabular ${overdue ? 'overdue' : ''}">
                <span>${overdue ? `逾期 ${shortDate(d.dueDate)}` : shortDate(d.dueDate)}</span>
                ${overdue ? `<button type="button" class="chip" data-bump-deal="${d.id}">+7天</button>` : ''}
              </span>
            </div>

            ${d.blocker ? `<div class="deal-blocker">卡點：${escapeHtml(d.blocker)}</div>` : ''}
          </article>`;
      })
      .join('');
  }

  // --------------------------------------------------------------------------
  // DIALOGS
  // --------------------------------------------------------------------------
  function openMoreDialog() {
    const dlg = document.getElementById('moreDialog');
    const body = document.getElementById('moreDialogBody');
    if (!dlg || !body) return;
    body.innerHTML = `
      <div class="sheet-grid">
        <button type="button" class="sheet-tile" data-action="export-word">${ICONS.doc}<span>匯出 Word</span></button>
        <button type="button" class="sheet-tile" data-action="export-csv">${ICONS.csv}<span>匯出 CSV</span></button>
        <button type="button" class="sheet-tile" data-action="backup-export">${ICONS.download}<span>備份 JSON</span></button>
        <button type="button" class="sheet-tile" data-action="backup-import">${ICONS.upload}<span>還原 JSON</span></button>
      </div>

      <div class="sheet-section">
        <label class="row-label" for="userNameInput">我的名字（同步時標記負責業務）</label>
        <div style="display:flex;gap:8px;">
          <input id="userNameInput" type="text" class="input" value="${escapeHtml(state.userName)}" placeholder="例：王小明" />
          <button type="button" class="btn btn-secondary" data-action="save-profile">儲存</button>
        </div>
      </div>

      <div class="sheet-section">
        <label class="row-label" for="syncUrlInput">團隊同步網址（Google Apps Script）</label>
        <input id="syncUrlInput" type="url" class="input" value="${escapeHtml(state.syncUrl)}" placeholder="https://script.google.com/macros/s/.../exec" />
        <div class="action-row" style="justify-content:space-between;">
          ${
            hasSync()
              ? `<button type="button" class="btn btn-soft" data-action="copy-team-link">${ICONS.copy}<span>複製團隊連結</span></button>`
              : `<span style="font-size:11.5px;color:var(--text-muted);">未連線時僅存本機</span>`
          }
          <button type="button" class="btn btn-primary" data-action="save-sync-url">連線同步</button>
        </div>
      </div>

      <div class="sheet-section">
        <div class="row-head">
          <span class="row-label">${ICONS.shield}<span>管理者模式（刪除商機權限）</span></span>
          ${isAdmin() ? `<span class="admin-badge">已解鎖</span>` : ''}
        </div>
        ${
          isAdmin()
            ? `<button type="button" class="btn btn-secondary" data-action="lock-admin">鎖定管理者模式</button>`
            : `<div style="display:flex;gap:8px;">
                <input id="adminKeyInput" type="password" class="input" placeholder="輸入管理者密鑰" />
                <button type="button" class="btn btn-primary" data-action="unlock-admin">解鎖</button>
              </div>`
        }
      </div>

      <div class="sheet-section">
        <label class="row-label" for="brandNameInput">App 標題</label>
        <div style="display:flex;gap:8px;">
          <input id="brandNameInput" type="text" class="input" value="${escapeHtml(state.brandName)}" placeholder="Mac 教育外勤" />
          <button type="button" class="btn btn-secondary" data-action="save-brand">套用</button>
        </div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px solid var(--border);font-size:12px;color:var(--text-muted);">
        <span>${hasSync() ? '團隊雲端同步模式' : '本機離線模式'}</span>
        ${isAdmin() || !hasSync() ? `<button type="button" class="btn btn-ghost" data-action="reset-all" style="color:var(--danger);height:32px;">重設本機</button>` : ''}
      </div>`;
    dlg.showModal();
  }

  function openInstallDialog() {
    const dlg = document.getElementById('installDialog');
    const body = document.getElementById('installDialogBody');
    if (!dlg || !body) return;
    body.innerHTML = `
      ${
        deferredInstallPrompt
          ? `<button type="button" class="btn btn-primary" style="width:100%;height:42px;" data-action="trigger-pwa-install">${ICONS.download}<span>立即安裝 App</span></button>`
          : ''
      }
      <div class="guide-row">
        <span class="guide-badge">iPhone</span>
        <span>Safari 底部「分享 ↑」→「加入主畫面」</span>
      </div>
      <div class="guide-row">
        <span class="guide-badge">Android</span>
        <span>Chrome 右上角「⋮」→「安裝應用程式」</span>
      </div>`;
    dlg.showModal();
  }

  function openDealDialog(deal = null, prefill = null) {
    const dlg = document.getElementById('dealDialog');
    const title = document.getElementById('dealDialogTitle');
    const form = document.getElementById('dealForm');
    if (!dlg || !title || !form) return;

    editingDealId = deal ? deal.id : null;
    title.textContent = deal ? '編輯商機' : '新增商機';
    const d = deal || prefill || {
      school: '',
      stage: 'S2',
      qty: '30',
      targetDate: '2027/03',
      blocker: '',
      nextAction: '',
      dueDate: addDaysStr(getTodayStr(), 7),
      owner: state.userName || '',
    };

    form.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:5px;">
        <label class="row-label" for="df_school">學校 / 科系 *</label>
        <input id="df_school" name="school" type="text" class="input" required value="${escapeHtml(d.school)}" placeholder="例：新北高中 資訊科" />
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div style="display:flex;flex-direction:column;gap:5px;">
          <label class="row-label" for="df_owner">負責業務</label>
          <input id="df_owner" name="owner" type="text" class="input" value="${escapeHtml(d.owner || state.userName || '')}" placeholder="例：王小明" />
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;">
          <label class="row-label" for="df_stage">階段</label>
          <select id="df_stage" name="stage" class="select">
            ${CRM_STAGES.map((s) => `<option value="${s.code}" ${d.stage === s.code ? 'selected' : ''}>${s.code} ${s.name}</option>`).join('')}
          </select>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
        <div style="display:flex;flex-direction:column;gap:5px;">
          <label class="row-label" for="df_qty">台數</label>
          <input id="df_qty" name="qty" type="number" min="1" class="input tabular" value="${escapeHtml(d.qty)}" />
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;">
          <label class="row-label" for="df_target">預計採購</label>
          <input id="df_target" name="targetDate" type="text" class="input tabular" value="${escapeHtml(d.targetDate)}" placeholder="2027/03" />
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;">
          <label class="row-label" for="df_due">完成期限</label>
          <input id="df_due" name="dueDate" type="date" class="input tabular" value="${escapeHtml(d.dueDate)}" />
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:5px;">
        <label class="row-label" for="df_next">下一步行動 *</label>
        <input id="df_next" name="nextAction" type="text" class="input" required value="${escapeHtml(d.nextAction)}" placeholder="例：下週三寄出報價" />
      </div>
      <div style="display:flex;flex-direction:column;gap:5px;">
        <label class="row-label" for="df_blocker">卡點（選填）</label>
        <input id="df_blocker" name="blocker" type="text" class="input" value="${escapeHtml(d.blocker)}" placeholder="例：需技術確認 802.1X" />
      </div>
      <div class="action-row" style="justify-content:flex-end;margin-top:4px;">
        <button type="button" class="btn btn-secondary" data-close-dialog>取消</button>
        <button type="submit" class="btn btn-primary">${deal ? '更新' : '儲存'}</button>
      </div>`;
    dlg.showModal();
  }

  // --------------------------------------------------------------------------
  // RENDER & NAVIGATION
  // --------------------------------------------------------------------------
  function renderMain() {
    const main = document.getElementById('mainContent');
    if (!main) return;
    if (state.activeTab === 'visit') main.innerHTML = renderVisitView();
    else if (state.activeTab === 'bom') main.innerHTML = renderBomView();
    else if (state.activeTab === 'poc') main.innerHTML = renderPocView();
    else if (state.activeTab === 'crm') main.innerHTML = renderCrmView();
  }

  function renderAll() {
    renderChrome();
    renderMain();
  }

  function switchTab(id) {
    if (!NAV_TABS.some((t) => t.id === id)) return;
    state.activeTab = id;
    if (window.location.hash !== `#${id}`) history.replaceState(null, '', `#${id}`);
    persist();
    renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (id === 'crm' && hasSync()) pullFromCloud(true);
  }

  function updateVisitLiveUI(key) {
    const m = getMetrics();
    const pct = Math.round((m.requiredDone / m.requiredTotal) * 100);
    const pill = document.getElementById('visitProgressPill');
    const bar = document.getElementById('visitProgressBar');
    if (pill) {
      pill.textContent = `${m.requiredDone}/${m.requiredTotal}`;
      pill.className = `pill ${pct === 100 ? 'done' : ''} tabular`;
    }
    if (bar) {
      bar.style.width = `${pct}%`;
      bar.classList.toggle('done', pct === 100);
    }
    const dot = document.getElementById(`v_dot_${key}`);
    if (dot) dot.classList.toggle('filled', (state.visitData[key] || '').trim().length > 0);
    renderChrome();
  }

  // --------------------------------------------------------------------------
  // CLOUD SUBMIT HELPERS
  // --------------------------------------------------------------------------
  async function syncDealUpsert(rec) {
    if (!hasSync()) return;
    const res = await postCloud({ action: 'upsert_deal', deal: rec, owner: rec.owner || state.userName });
    if (res.ok) {
      renderAll();
      showToast('已同步至團隊試算表');
    } else {
      showToast(res.error || '雲端同步失敗，已暫存本機');
    }
  }

  async function handleDeleteDeal(id) {
    if (!isAdmin()) {
      showToast('僅管理者可刪除商機');
      return;
    }
    if (!window.confirm('確定要永久刪除此筆商機嗎？')) return;

    if (hasSync()) {
      const res = await postCloud({ action: 'delete_deal', id, adminKey });
      if (!res.ok) {
        showToast(res.error || '刪除失敗（權限驗證未通過）');
        return;
      }
      renderAll();
      showToast('已從團隊資料刪除');
    } else {
      state.deals = state.deals.filter((d) => d.id !== id);
      persist();
      renderAll();
      showToast('已刪除商機');
    }
  }

  async function uploadVisit() {
    if (!hasSync()) return;
    if (!(state.visitData.school || '').trim()) {
      showToast('請先填寫學校 / 科系');
      return;
    }
    const res = await postCloud({ action: 'log_visit', visit: state.visitData, owner: state.userName });
    showToast(res.ok ? '已上傳拜訪紀錄' : res.error || '上傳失敗');
  }

  async function uploadBom() {
    if (!hasSync()) return;
    const plan = BOM_PLANS.find((p) => p.id === state.bom.selectedPlan) || BOM_PLANS[1];
    const checked = BOM_ADDONS.filter((a) => state.bom.addonChecked[a.id]);
    const res = await postCloud({
      action: 'log_bom',
      owner: state.userName,
      bom: {
        school: state.bom.bomSchoolName || state.visitData.school || '',
        plan: `${plan.code} ${plan.name}`,
        qty: state.bom.planQty,
        checkedSummary: checked.map((a) => a.title).join('、'),
        detail: checked.map((a) => `${a.title}:${state.bom.addonNotes[a.id] || '已確認'}`).join('；'),
      },
    });
    showToast(res.ok ? '已上傳配置單' : res.error || '上傳失敗');
  }

  async function uploadPoc() {
    if (!hasSync()) return;
    const p = state.pocData;
    const vMap = { pass: '通過', conditional: '有條件通過', hold: '暫緩' };
    const res = await postCloud({
      action: 'log_poc',
      owner: state.userName,
      poc: {
        ...p,
        checkedSummary: POC_TESTS.filter((t) => p.checks[t.id]).map((t) => t.label).join('、'),
        verdictLabel: vMap[p.verdict] || '',
      },
    });
    showToast(res.ok ? '已上傳借測單' : res.error || '上傳失敗');
  }

  // --------------------------------------------------------------------------
  // EVENTS
  // --------------------------------------------------------------------------
  function setupEvents() {
    document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
      const cur = document.documentElement.dataset.theme;
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const next = (cur ? cur === 'dark' : prefersDark) ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      try {
        localStorage.setItem('mfk_theme_v2', next);
      } catch {}
      showToast(next === 'dark' ? '深色模式' : '淺色模式');
    });

    document.getElementById('syncBtn')?.addEventListener('click', () => pullFromCloud(false));
    document.getElementById('moreSheetBtn')?.addEventListener('click', openMoreDialog);
    document.getElementById('installBtn')?.addEventListener('click', openInstallDialog);
    document.getElementById('backupFileInput')?.addEventListener('change', handleImportFile);

    document.querySelectorAll('dialog.sheet-dialog').forEach((dlg) => {
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg) dlg.close();
      });
    });

    document.getElementById('dealForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const school = String(fd.get('school') || '').trim();
      const nextAction = String(fd.get('nextAction') || '').trim();
      const owner = String(fd.get('owner') || '').trim();
      if (!school || !nextAction) {
        showToast('請填寫學校與下一步');
        return;
      }
      if (owner && !state.userName) {
        state.userName = owner;
      }

      const rec = {
        id: editingDealId || `deal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        school,
        owner: owner || state.userName || '',
        stage: String(fd.get('stage') || 'S2'),
        qty: Math.max(0, Number(fd.get('qty')) || 0),
        targetDate: String(fd.get('targetDate') || '').trim(),
        blocker: String(fd.get('blocker') || '').trim(),
        nextAction,
        dueDate: String(fd.get('dueDate') || '').trim(),
      };

      if (editingDealId) {
        state.deals = state.deals.map((d) => (d.id === editingDealId ? rec : d));
      } else {
        state.deals = [rec, ...state.deals];
      }
      const wasEdit = Boolean(editingDealId);
      editingDealId = null;
      document.getElementById('dealDialog')?.close();
      persist();
      if (state.activeTab !== 'crm') switchTab('crm');
      else renderAll();

      if (hasSync()) {
        await syncDealUpsert(rec);
      } else {
        showToast(wasEdit ? '已更新' : '已新增商機');
      }
    });

    document.addEventListener('click', async (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;

      if (btn.hasAttribute('data-close-dialog')) {
        btn.closest('dialog')?.close();
        return;
      }
      if (btn.dataset.switchTab) {
        switchTab(btn.dataset.switchTab);
        return;
      }
      if (btn.dataset.visitChip) {
        const key = btn.dataset.visitChip;
        const val = btn.dataset.chipVal;
        const cur = (state.visitData[key] || '').trim();
        const sep = key === 'software' ? '、' : '／';
        if (cur.includes(val)) {
          state.visitData[key] = cur
            .split(/[、／,]+/)
            .map((s) => s.trim())
            .filter((s) => s && s !== val)
            .join(sep);
        } else {
          state.visitData[key] = cur ? `${cur}${sep}${val}` : val;
        }
        persist();
        renderAll();
        return;
      }
      if (btn.dataset.selectPlan) {
        const plan = BOM_PLANS.find((p) => p.id === btn.dataset.selectPlan);
        if (plan) {
          state.bom.selectedPlan = plan.id;
          state.bom.planQty = plan.defaultQty;
          persist();
          renderAll();
        }
        return;
      }
      if (btn.dataset.qtyStep) {
        const next = Math.max(1, (Number(state.bom.planQty) || 1) + Number(btn.dataset.qtyStep));
        state.bom.planQty = String(next);
        persist();
        const inp = document.querySelector('[data-bom-qty]');
        if (inp) inp.value = state.bom.planQty;
        return;
      }
      if (btn.dataset.pocVerdict) {
        state.pocData.verdict = btn.dataset.pocVerdict;
        persist();
        renderMain();
        return;
      }
      if (btn.dataset.stageFilter) {
        state.stageFilter = btn.dataset.stageFilter;
        persist();
        renderMain();
        return;
      }
      if (btn.dataset.editDeal) {
        const found = state.deals.find((d) => d.id === btn.dataset.editDeal);
        if (found) openDealDialog(found);
        return;
      }
      if (btn.dataset.deleteDeal) {
        await handleDeleteDeal(btn.dataset.deleteDeal);
        return;
      }
      if (btn.dataset.bumpDeal) {
        const nextDate = addDaysStr(getTodayStr(), 7);
        let updated = null;
        state.deals = state.deals.map((d) => {
          if (d.id === btn.dataset.bumpDeal) {
            updated = { ...d, dueDate: nextDate };
            return updated;
          }
          return d;
        });
        persist();
        renderAll();
        if (updated && hasSync()) await syncDealUpsert(updated);
        else showToast(`已順延至 ${shortDate(nextDate)}`);
        return;
      }

      switch (btn.dataset.action) {
        case 'visit-clear':
          state.visitData = createDefaultState().visitData;
          persist();
          renderAll();
          showToast('已清空');
          break;
        case 'visit-copy':
          copyText(buildVisitReport(), '已複製 LINE 回報');
          break;
        case 'visit-share':
          shareOrCopy(`${state.brandName}｜拜訪`, buildVisitReport(), '已複製 LINE 回報');
          break;
        case 'visit-upload':
          await uploadVisit();
          break;
        case 'sync-to-bom': {
          const s = (state.visitData.school || '').trim();
          const q = parseQtyFromText(state.visitData.quantity);
          if (s) state.bom.bomSchoolName = s;
          if (q) state.bom.planQty = q;
          persist();
          switchTab('bom');
          showToast('已帶入配置');
          break;
        }
        case 'sync-to-crm':
          openDealDialog(null, {
            school: (state.visitData.school || '').trim(),
            owner: state.userName || '',
            stage: 'S2',
            qty: parseQtyFromText(state.visitData.quantity) || '30',
            targetDate: '2027/03',
            blocker: (state.visitData.concerns || '').trim(),
            nextAction: (state.visitData.nextAction || '').trim(),
            dueDate: addDaysStr(getTodayStr(), 7),
          });
          break;
        case 'bom-copy':
          copyText(buildBomReport(), '已複製配置');
          break;
        case 'bom-share':
          shareOrCopy(`${state.brandName}｜配置`, buildBomReport(), '已複製配置');
          break;
        case 'bom-upload':
          await uploadBom();
          break;
        case 'poc-fill-14d': {
          const t = getTodayStr();
          state.pocData.period = `${shortDate(t)} ～ ${shortDate(addDaysStr(t, 14))}（14天）`;
          persist();
          const el = document.getElementById('poc_period');
          if (el) el.value = state.pocData.period;
          break;
        }
        case 'poc-copy':
          copyText(buildPocReport(), '已複製借測單');
          break;
        case 'poc-share':
          shareOrCopy(`${state.brandName}｜借測`, buildPocReport(), '已複製借測單');
          break;
        case 'poc-upload':
          await uploadPoc();
          break;
        case 'open-add-deal':
          openDealDialog(null);
          break;
        case 'crm-share':
          shareOrCopy(`${state.brandName}｜週報`, buildWeeklyReport(), '已複製週報');
          break;
        case 'manual-sync':
          await pullFromCloud(false);
          break;
        case 'export-word':
          exportWord();
          btn.closest('dialog')?.close();
          break;
        case 'export-csv':
          exportCsv();
          btn.closest('dialog')?.close();
          break;
        case 'backup-export':
          exportBackup();
          btn.closest('dialog')?.close();
          break;
        case 'backup-import':
          btn.closest('dialog')?.close();
          document.getElementById('backupFileInput')?.click();
          break;
        case 'save-profile': {
          const inp = document.getElementById('userNameInput');
          state.userName = (inp && inp.value.trim()) || '';
          persist();
          showToast('已儲存名字');
          break;
        }
        case 'save-sync-url': {
          const inp = document.getElementById('syncUrlInput');
          const url = (inp && inp.value.trim()) || '';
          state.syncUrl = url;
          state.lastSyncAt = '';
          persist();
          btn.closest('dialog')?.close();
          renderChrome();
          if (url) {
            await pullFromCloud(false);
          } else {
            renderAll();
            showToast('已切換回本機模式');
          }
          break;
        }
        case 'copy-team-link': {
          const base = `${location.origin}${location.pathname}`;
          const shareUrl = `${base}?sync=${encodeURIComponent(state.syncUrl)}`;
          copyText(shareUrl, '已複製團隊專屬連結');
          break;
        }
        case 'unlock-admin': {
          const inp = document.getElementById('adminKeyInput');
          const ok = await verifyAndUnlockAdmin(inp ? inp.value : '');
          if (ok) btn.closest('dialog')?.close();
          break;
        }
        case 'lock-admin':
          lockAdmin();
          btn.closest('dialog')?.close();
          break;
        case 'save-brand': {
          const inp = document.getElementById('brandNameInput');
          state.brandName = (inp && inp.value.trim()) || 'Mac 教育外勤';
          persist();
          renderChrome();
          btn.closest('dialog')?.close();
          showToast('已更新標題');
          break;
        }
        case 'reset-all':
          localStorage.removeItem(STORAGE_KEY);
          localStorage.removeItem('mfk_state_v3');
          localStorage.removeItem('mfk_state_v2');
          state = createDefaultState();
          persist();
          btn.closest('dialog')?.close();
          renderAll();
          showToast('已重設');
          break;
        case 'trigger-pwa-install':
          if (deferredInstallPrompt) {
            deferredInstallPrompt.prompt();
            deferredInstallPrompt.userChoice.then(() => {
              deferredInstallPrompt = null;
              btn.closest('dialog')?.close();
            });
          }
          break;
      }
    });

    document.addEventListener('input', (e) => {
      const el = e.target;
      if (el.dataset.visitField) {
        state.visitData[el.dataset.visitField] = el.value;
        persist();
        updateVisitLiveUI(el.dataset.visitField);
      } else if (el.hasAttribute('data-bom-school')) {
        state.bom.bomSchoolName = el.value;
        persist();
      } else if (el.hasAttribute('data-bom-qty')) {
        state.bom.planQty = el.value;
        persist();
      } else if (el.dataset.addonNote) {
        state.bom.addonNotes[el.dataset.addonNote] = el.value;
        persist();
      } else if (el.dataset.pocField) {
        state.pocData[el.dataset.pocField] = el.value;
        persist();
      } else if (el.id === 'crmSearchInput') {
        state.crmSearch = el.value;
        const m = getMetrics();
        const q = state.crmSearch.trim().toLowerCase();
        const filtered = state.deals.filter((d) => {
          if (state.stageFilter !== 'ALL' && d.stage !== state.stageFilter) return false;
          if (!q) return true;
          return (
            (d.school || '').toLowerCase().includes(q) ||
            (d.owner || '').toLowerCase().includes(q) ||
            (d.blocker || '').toLowerCase().includes(q) ||
            (d.nextAction || '').toLowerCase().includes(q)
          );
        });
        const box = document.getElementById('dealListContainer');
        if (box) box.innerHTML = renderDealCards(filtered, m.today);
      }
    });

    document.addEventListener('change', async (e) => {
      const el = e.target;
      if (el.dataset.addonCheck) {
        state.bom.addonChecked[el.dataset.addonCheck] = el.checked;
        persist();
        renderAll();
      } else if (el.dataset.pocCheck) {
        state.pocData.checks[el.dataset.pocCheck] = el.checked;
        persist();
        el.closest('.poc-check-pill')?.classList.toggle('checked', el.checked);
      } else if (el.dataset.dealStage) {
        let updated = null;
        state.deals = state.deals.map((d) => {
          if (d.id === el.dataset.dealStage) {
            updated = { ...d, stage: el.value };
            return updated;
          }
          return d;
        });
        persist();
        renderAll();
        if (updated && hasSync()) await syncDealUpsert(updated);
      }
    });
  }

  function initPwa() {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (standalone) document.getElementById('installBtn')?.classList.add('hidden');

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      document.getElementById('installBtn')?.classList.remove('hidden');
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      document.getElementById('installBtn')?.classList.add('hidden');
      showToast('已安裝到主畫面');
    });

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  function init() {
    // Support one-tap team onboarding link: ?sync=<Apps Script Web App URL>
    const params = new URLSearchParams(window.location.search);
    const syncParam = params.get('sync');
    if (syncParam && syncParam.startsWith('https://')) {
      state.syncUrl = syncParam.trim();
      persist();
      const cleanUrl = `${location.pathname}${location.hash}`;
      history.replaceState(null, '', cleanUrl);
    }

    const hash = window.location.hash.replace('#', '');
    if (NAV_TABS.some((t) => t.id === hash)) state.activeTab = hash;

    setupEvents();
    initPwa();
    renderAll();

    if (hasSync()) {
      pullFromCloud(true);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
