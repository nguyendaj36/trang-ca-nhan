import { listeningAvailability, normalizeExam } from './exam.mjs?v=6fed8a8401';
import { auditSavedExam, examFolderName, replaceExamFolder, saveExamFolder } from './exam-storage.mjs?v=6fed8a8401';
import { getLocalPreferences } from './auth-core.mjs?v=6fed8a8401';
import { showToast } from './toast.mjs?v=6fed8a8401';
import { prepareChromeToeicReview, readChromeReview, scanChromeToeicCatalog } from './chrome-review.mjs?v=6fed8a8401';

const STORAGE_KEYS = {
  parent: 'toeic-batch-parent-path',
  code: 'toeic-batch-student-code',
  wait: 'toeic-batch-wait-seconds',
  reuse: 'toeic-batch-reuse-completed',
  issues: 'toeic-batch-last-issues',
};

const IDB_NAME = 'toeic-batch-db';
const IDB_STORE = 'handles';
const IDB_DIR_KEY = 'destination-folder';

function normalizeKey(value) {
  return typeof value === 'string'
    ? value.normalize('NFC').replace(/\s+/gu, ' ').trim().toLowerCase()
    : '';
}

export function formatBatchExamName(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFC')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/^đề\s+/iu, 'Đề ')
    .replace(/(?<!ACTUAL\s)\btest\s+(\d+)$/iu, 'Test $1')
    .replace(/[. ]+$/u, '')
    .slice(0, 100);
}

export function isDuplicateSaveError(error) {
  return Boolean(error && typeof error.message === 'string' && /đã có tệp hoặc thư mục mang tên này|đã có dữ liệu/iu.test(error.message));
}

function openHandleDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function loadSavedDirHandle() {
  const db = await openHandleDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_DIR_KEY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function persistDirHandle(handle) {
  const db = await openHandleDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(handle, IDB_DIR_KEY);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
    } catch {
      db.close();
      resolve();
    }
  });
}

function loadSavedIssues() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.issues);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveSavedIssues(map) {
  try {
    localStorage.setItem(STORAGE_KEYS.issues, JSON.stringify(map));
  } catch {}
}

function playCompletionChime(hasErrors = false) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = hasErrors ? [523.25, 440] : [523.25, 659.25, 783.99];
    const start = ctx.currentTime + 0.03;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = start + idx * 0.14;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.14, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.35);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1200);
  } catch {}
}

function showDesktopNotification(title, body) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const notice = new Notification(title, { body, icon: new URL('./favicon.svg', import.meta.url).href });
    notice.onclick = () => {
      window.focus();
      notice.close();
    };
  } catch {}
}

function sleepAbortable(ms, signal) {
  if (signal?.aborted) {
    const err = new Error('Đã dừng theo yêu cầu.');
    err.name = 'AbortError';
    return Promise.reject(err);
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      const err = new Error('Đã dừng theo yêu cầu.');
      err.name = 'AbortError';
      reject(err);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function readNdjsonResult(response, onProgress, interrupted) {
  if (!response.ok) {
    let message = interrupted;
    try { message = (await response.json()).error || message; } catch {}
    throw new Error(message);
  }
  let pending = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    let newline;
    while ((newline = pending.indexOf('\n')) >= 0) {
      const event = JSON.parse(pending.slice(0, newline));
      pending = pending.slice(newline + 1);
      if (event.error) throw new Error(event.error);
      if (event.result) return event.result;
      if (event.status) onProgress?.(event.status);
    }
  }
  throw new Error(interrupted);
}

function buildDiskStateFromFolders(parent, folders, occupiedNames) {
  const byFolder = new Map();
  const byTitle = new Map();
  let savedCount = 0;
  let incompleteCount = 0;

  for (const folder of folders) {
    byFolder.set(folder.normalizedName, folder);
    if (folder.hasReviewJson && folder.title) {
      const titleKey = normalizeKey(folder.title);
      if (!byTitle.has(titleKey)) byTitle.set(titleKey, folder);
    }
    if (folder.hasReviewJson && !folder.audit?.needsRepair) savedCount++;
    else incompleteCount++;
  }

  return {
    parent,
    folders,
    byFolder,
    byTitle,
    occupiedNames: new Set(occupiedNames ?? []),
    savedCount,
    incompleteCount,
  };
}

export async function inspectDirectoryHandle(dirHandle) {
  const folders = [];
  const occupiedNames = [];

  for await (const [name, handle] of dirHandle.entries()) {
    if (name.startsWith('.')) continue;
    const normalizedName = normalizeKey(name);
    occupiedNames.push(normalizedName);
    if (handle.kind !== 'directory') continue;

    let hasReviewJson = false;
    let title = null;
    let audit = null;
    try {
      const fileHandle = await handle.getFileHandle('review.json');
      const file = await fileHandle.getFile();
      const parsed = JSON.parse(await file.text());
      const mediaPaths = new Set();
      try {
        const mediaDir = await handle.getDirectoryHandle('media');
        for await (const [mediaName, mediaHandle] of mediaDir.entries()) {
          if (mediaHandle.kind === 'file') mediaPaths.add(`media/${mediaName}`);
        }
      } catch {
        // Exam folder may not have a media subfolder.
      }
      audit = auditSavedExam(parsed, mediaPaths);
      hasReviewJson = audit.valid;
      title = audit.title;
    } catch {
      hasReviewJson = false;
      audit = {
        valid: false, title: null, questionCount: 0, listeningTotal: 0, listeningMissing: 0,
        missingMediaCount: 0, missingImageFiles: 0, missingAnswers: 0,
        issues: ['Thiếu hoặc hỏng tệp review.json'], needsRepair: true,
      };
    }

    folders.push({ name, normalizedName, hasReviewJson, title, audit });
  }

  folders.sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }));
  return buildDiskStateFromFolders(dirHandle.name, folders, occupiedNames);
}

export function matchExamDiskState(examName, diskState) {
  if (!diskState) return { disk: 'unknown', detail: '', folderName: null, audit: null };
  const key = normalizeKey(examName);
  const folder = diskState.byFolder.get(key) ?? diskState.byTitle.get(key) ?? null;
  if (folder) {
    const audit = folder.audit ?? null;
    if (!folder.hasReviewJson || audit?.needsRepair) {
      const reason = audit?.issues?.length ? audit.issues.join(', ') : 'thiếu tệp review.json';
      return {
        disk: 'incomplete',
        detail: `Cần cập nhật (${reason})`,
        folderName: folder.name,
        audit,
      };
    }
    const extra = audit?.issues?.length ? ` · ${audit.issues.join(', ')}` : '';
    return {
      disk: 'saved',
      detail: `Đã đủ (${audit?.questionCount ?? 200} câu${extra})`,
      folderName: folder.name,
      audit,
    };
  }
  if (diskState.occupiedNames.has(key)) {
    return { disk: 'conflict', detail: 'Đã có tệp trùng tên trong thư mục đích', folderName: null, audit: null };
  }
  return { disk: 'missing', detail: '', folderName: null, audit: null };
}

export function createBatchToeic({ onDownloadExtension } = {}) {
  const hosted = location.protocol === 'https:';
  const canPickDirectory = typeof window.showDirectoryPicker === 'function';

  const setupForm = document.querySelector('#batch-setup-form');
  const parentInput = document.querySelector('#batch-parent-path');
  const chooseFolderBtn = document.querySelector('#batch-choose-folder');
  const codeInput = document.querySelector('#batch-code');
  const waitInput = document.querySelector('#batch-wait-seconds');
  const reuseCheckbox = document.querySelector('#batch-reuse-completed');
  const scanBtn = document.querySelector('#batch-scan');
  const recheckBtn = document.querySelector('#batch-recheck-folder');
  const hostedExtBtn = document.querySelector('#batch-hosted-extension');
  const scanFeedback = document.querySelector('#batch-scan-feedback');

  const summary = document.querySelector('#batch-summary');
  const categoriesBar = document.querySelector('#batch-categories');
  const onlyMissingCheckbox = document.querySelector('#batch-only-missing');
  const selectMissingBtn = document.querySelector('#batch-select-missing');
  const selectVisibleBtn = document.querySelector('#batch-select-visible');
  const clearSelectionBtn = document.querySelector('#batch-clear-selection');

  const startBtn = document.querySelector('#batch-start');
  const stopBtn = document.querySelector('#batch-stop');
  const retryFailedBtn = document.querySelector('#batch-retry-failed');
  const progressBox = document.querySelector('#batch-progress-box');
  const progressText = document.querySelector('#batch-progress-text');
  const progressBar = document.querySelector('#batch-progress-bar');
  const currentStep = document.querySelector('#batch-current-step');
  const runFeedback = document.querySelector('#batch-run-feedback');
  const issuesBox = document.querySelector('#batch-issues-box');
  const issuesTitle = document.querySelector('#batch-issues-title');
  const issuesList = document.querySelector('#batch-issues-list');
  const clearIssuesBtn = document.querySelector('#batch-clear-issues');
  const listEl = document.querySelector('#batch-list');
  const doneDialog = document.querySelector('#batch-done-dialog');
  const doneTitle = document.querySelector('#batch-done-title');
  const doneSummary = document.querySelector('#batch-done-summary');
  const doneRetryBtn = document.querySelector('#batch-done-retry');
  const doneCloseBtn = document.querySelector('#batch-done-close');
  const baseDocumentTitle = document.title;

  let categories = [];
  let items = [];
  let activeCategory = 'ALL';
  let diskState = null;
  let selectedDirHandle = null;
  let lastIssues = loadSavedIssues();
  let scanning = false;
  let running = false;
  let runController = null;
  let availability = new AbortController();
  let activeUser = '';

  if (hosted) {
    parentInput.readOnly = true;
    parentInput.placeholder = canPickDirectory
      ? 'Bấm "Chọn thư mục…" (chỉ chọn 1 lần trên Chrome/Edge)'
      : 'Cần mở bằng Chrome hoặc Edge trên máy tính để ghi trực tiếp vào thư mục';
    if (hostedExtBtn && onDownloadExtension) hostedExtBtn.hidden = false;
  }

  // Restore saved local preferences.
  try {
    if (!hosted) parentInput.value = localStorage.getItem(STORAGE_KEYS.parent) ?? '';
    codeInput.value = localStorage.getItem(STORAGE_KEYS.code) ?? '';
    const savedWait = localStorage.getItem(STORAGE_KEYS.wait);
    if (savedWait !== null && savedWait !== '') waitInput.value = savedWait;
    const savedReuse = localStorage.getItem(STORAGE_KEYS.reuse);
    if (savedReuse !== null) reuseCheckbox.checked = savedReuse !== 'false';
  } catch {}

  const persistPrefs = () => {
    try {
      if (!hosted) localStorage.setItem(STORAGE_KEYS.parent, parentInput.value.trim());
      localStorage.setItem(STORAGE_KEYS.code, codeInput.value.trim());
      localStorage.setItem(STORAGE_KEYS.wait, String(waitInput.value));
      localStorage.setItem(STORAGE_KEYS.reuse, String(reuseCheckbox.checked));
    } catch {}
  };
  parentInput.addEventListener('change', persistPrefs);
  parentInput.addEventListener('input', syncControls);
  codeInput.addEventListener('change', persistPrefs);
  waitInput.addEventListener('change', persistPrefs);
  reuseCheckbox.addEventListener('change', persistPrefs);

  if (hosted && !canPickDirectory) {
    setScanFeedback('Trình duyệt này chưa hỗ trợ lưu trực tiếp nhiều đề vào thư mục. Hãy mở trang bằng Google Chrome hoặc Microsoft Edge trên máy tính.', { error: true });
  }

  window.addEventListener('beforeunload', (event) => {
    if (!running) return;
    event.preventDefault();
    event.returnValue = '';
  });

  function setScanFeedback(message, { error = false, loading = false } = {}) {
    if (loading) {
      scanFeedback.textContent = message;
      scanFeedback.hidden = !message;
      scanFeedback.classList.toggle('error', error);
      scanFeedback.toggleAttribute('data-loading', true);
      return;
    }
    scanFeedback.textContent = '';
    scanFeedback.hidden = true;
    scanFeedback.removeAttribute('data-loading');
    if (message) showToast(message, error ? 'error' : 'success');
  }

  function setRunFeedback(message, { error = false } = {}) {
    runFeedback.textContent = '';
    runFeedback.hidden = true;
    if (message) showToast(message, error ? 'error' : 'success');
  }

  function recordIssue(name, state, message, reviewUrl = null) {
    const key = normalizeKey(name);
    if (!key) return;
    lastIssues[key] = { name, state, message, reviewUrl, at: Date.now() };
    saveSavedIssues(lastIssues);
  }

  function clearIssue(name) {
    const key = normalizeKey(name);
    if (!key || !(key in lastIssues)) return;
    delete lastIssues[key];
    saveSavedIssues(lastIssues);
  }

  async function ensureDirectoryWritePermission(handle, { request = true } = {}) {
    if (typeof handle.queryPermission !== 'function') return true;
    let permission = await handle.queryPermission({ mode: 'readwrite' });
    if (permission !== 'granted' && request && typeof handle.requestPermission === 'function') {
      permission = await handle.requestPermission({ mode: 'readwrite' });
    }
    return permission === 'granted';
  }

  async function inspectDestination({ requestPermission = true } = {}) {
    if (hosted) {
      if (!selectedDirHandle) {
        diskState = null;
        return null;
      }
      const granted = await ensureDirectoryWritePermission(selectedDirHandle, { request: requestPermission });
      if (!granted) {
        diskState = null;
        throw new Error(`Trình duyệt cần bạn cấp lại quyền đọc/ghi cho thư mục "${selectedDirHandle.name}". Hãy bấm "Kiểm tra lại thư mục" hoặc "Chọn thư mục…".`);
      }
      diskState = await inspectDirectoryHandle(selectedDirHandle);
      parentInput.value = selectedDirHandle.name;
      return diskState;
    }
    const trimmed = parentInput.value.trim();
    if (!trimmed) {
      diskState = null;
      return null;
    }
    const response = await fetch('/api/list-saved-exams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent: trimmed }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không kiểm tra được thư mục đã chọn.');
    parentInput.value = data.parent;
    persistPrefs();
    diskState = buildDiskStateFromFolders(data.parent, data.folders ?? [], data.occupiedNames ?? []);
    return diskState;
  }

  function applyDiskState({ autoSelectMissing = false } = {}) {
    for (const item of items) {
      const matched = matchExamDiskState(item.name, diskState);
      item.disk = matched.disk;
      item.folderName = matched.folderName;
      item.audit = matched.audit;

      const remembered = lastIssues[normalizeKey(item.name)] ?? null;
      if (remembered?.reviewUrl && !item.reviewUrl) item.reviewUrl = remembered.reviewUrl;

      if (matched.disk === 'saved') {
        if (!matched.audit?.issues?.length) clearIssue(item.name);
        if (item.runState !== 'done' && item.runState !== 'warning') {
          item.runState = matched.audit?.missingAnswers ? 'warning' : 'saved';
          item.message = matched.detail;
        }
        if (autoSelectMissing) item.selected = false;
      } else if (matched.disk === 'incomplete') {
        if (item.runState !== 'running' && item.runState !== 'queued' && item.runState !== 'error') {
          item.runState = 'incomplete';
          item.message = matched.detail;
        }
        if (autoSelectMissing) item.selected = true;
      } else if (matched.disk === 'conflict') {
        item.runState = 'conflict';
        item.message = matched.detail;
        if (autoSelectMissing) item.selected = false;
      } else {
        if (item.runState !== 'running' && item.runState !== 'queued') {
          if (remembered?.state === 'error') {
            item.runState = 'error';
            item.message = `Lỗi lần trước: ${remembered.message}`;
          } else {
            item.runState = 'idle';
            item.message = item.completedSessionId ? 'Chưa tải · có thể dùng lại lượt thi cũ' : 'Chưa tải';
          }
        }
        if (autoSelectMissing) item.selected = true;
      }
    }
  }

  function isCompleteItem(item) {
    return item.disk === 'saved' && (item.runState === 'saved' || item.runState === 'done') && !item.audit?.needsRepair;
  }

  function visibleItems() {
    return items.filter((item) => {
      if (activeCategory !== 'ALL' && item.categoryName !== activeCategory) return false;
      if (onlyMissingCheckbox.checked && isCompleteItem(item)) return false;
      return true;
    });
  }

  function renderIssuesSummary() {
    if (!issuesBox || !issuesList || !issuesTitle) return;
    const entries = [];

    if (items.length) {
      for (const item of items) {
        if (item.runState === 'error') {
          entries.push({ name: item.name, kind: 'error', label: 'Lỗi', detail: item.message, reviewUrl: item.reviewUrl });
        } else if (item.disk === 'incomplete' || item.runState === 'incomplete') {
          entries.push({ name: item.name, kind: 'warning', label: 'Thiếu file', detail: item.message, reviewUrl: item.reviewUrl });
        } else if (item.runState === 'warning') {
          entries.push({ name: item.name, kind: 'warning', label: 'Lưu ý', detail: item.message, reviewUrl: item.reviewUrl });
        }
      }
    } else {
      // Even before scanning the online catalog, report any incomplete folders discovered on disk
      // and any errors remembered from the previous run.
      const seen = new Set();
      if (diskState?.folders) {
        for (const folder of diskState.folders) {
          if (!folder.hasReviewJson || folder.audit?.needsRepair || folder.audit?.missingAnswers) {
            const key = normalizeKey(folder.title || folder.name);
            seen.add(key);
            const reason = folder.audit?.issues?.join(', ') || 'thiếu review.json';
            entries.push({
              name: folder.name,
              kind: folder.audit?.needsRepair || !folder.hasReviewJson ? 'warning' : 'note',
              label: folder.audit?.needsRepair || !folder.hasReviewJson ? 'Thiếu file' : 'Lưu ý',
              detail: reason,
              reviewUrl: lastIssues[key]?.reviewUrl ?? null,
            });
          }
        }
      }
      for (const [key, saved] of Object.entries(lastIssues)) {
        if (seen.has(key)) continue;
        if (diskState && matchExamDiskState(saved.name, diskState).disk === 'saved') {
          clearIssue(saved.name);
          continue;
        }
        entries.push({
          name: saved.name,
          kind: saved.state === 'error' ? 'error' : 'warning',
          label: saved.state === 'error' ? 'Lỗi lần trước' : 'Lưu ý',
          detail: saved.message,
          reviewUrl: saved.reviewUrl ?? null,
        });
      }
    }

    if (!entries.length) {
      issuesBox.hidden = true;
      return;
    }

    issuesBox.hidden = false;
    const errorCount = entries.filter((e) => e.kind === 'error').length;
    const warnCount = entries.length - errorCount;
    const parts = [];
    if (errorCount) parts.push(`${errorCount} lỗi`);
    if (warnCount) parts.push(`${warnCount} đề thiếu file / cần lưu ý`);
    issuesTitle.textContent = `Cần chú ý (${parts.join(' · ')})`;

    issuesList.replaceChildren();
    for (const entry of entries) {
      const li = document.createElement('li');
      li.className = 'batch-issue-row';

      const badge = document.createElement('span');
      badge.className = 'batch-badge';
      badge.dataset.state = entry.kind === 'error' ? 'error' : 'warning';
      badge.textContent = entry.label;

      const text = document.createElement('span');
      text.className = 'batch-issue-text';
      const strong = document.createElement('strong');
      strong.textContent = entry.name;
      text.append(strong, ` — ${entry.detail}`);

      li.append(badge, text);
      if (entry.reviewUrl) {
        const link = document.createElement('a');
        link.href = entry.reviewUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.className = 'batch-review-link';
        link.textContent = 'Mở giải thích';
        li.append(link);
      }
      issuesList.append(li);
    }
    if (clearIssuesBtn) clearIssuesBtn.hidden = Object.keys(lastIssues).length === 0;
  }

  function syncControls() {
    const busy = scanning || running;
    const hasDestination = hosted ? Boolean(selectedDirHandle) : Boolean(parentInput.value.trim());
    parentInput.disabled = busy;
    chooseFolderBtn.disabled = busy || (hosted && !canPickDirectory);
    codeInput.disabled = busy;
    waitInput.disabled = busy;
    reuseCheckbox.disabled = busy;
    scanBtn.disabled = busy;
    recheckBtn.disabled = busy || !hasDestination;
    if (hostedExtBtn) hostedExtBtn.disabled = busy;

    const selected = items.filter((item) => item.selected);
    const failed = items.filter((item) => item.runState === 'error');
    const complete = items.filter((item) => isCompleteItem(item));
    const incomplete = items.filter((item) => item.disk === 'incomplete' || item.runState === 'incomplete');
    const missing = items.filter((item) => item.disk === 'missing' || item.disk === 'unknown');

    startBtn.disabled = busy || !selected.length || (hosted && !canPickDirectory);
    startBtn.textContent = selected.length ? `Bắt đầu tải / cập nhật (${selected.length} đề)` : 'Bắt đầu tải';
    stopBtn.disabled = !running;
    retryFailedBtn.hidden = failed.length === 0;
    retryFailedBtn.disabled = busy;
    retryFailedBtn.textContent = `Thử lại đề lỗi (${failed.length})`;
    selectMissingBtn.disabled = busy || !items.length;
    selectVisibleBtn.disabled = busy || !items.length;
    clearSelectionBtn.disabled = busy || !items.length;

    if (!items.length) {
      if (diskState) {
        const incNote = diskState.incompleteCount ? ` · ${diskState.incompleteCount} đề thiếu file cần cập nhật` : '';
        summary.textContent = `Thư mục "${diskState.parent}": ${diskState.savedCount} đề đầy đủ${incNote}. Bấm "Quét danh sách đề" để đối chiếu đủ 55 đề.`;
      } else {
        summary.textContent = 'Chọn thư mục lưu đề rồi bấm "Quét danh sách đề" để tự động phát hiện đề chưa tải và đề bị thiếu file.';
      }
    } else if (!diskState) {
      const userSuffix = activeUser ? ` · Tài khoản: ${activeUser}` : '';
      summary.textContent = `Tổng ${items.length} đề · Chưa chọn thư mục để đối chiếu (hãy bấm "Chọn thư mục…") · Đã chọn ${selected.length}${userSuffix}`;
    } else {
      const userSuffix = activeUser ? ` · Tài khoản: ${activeUser}` : '';
      const incPart = incomplete.length ? ` · Thiếu file ${incomplete.length}` : '';
      const errPart = failed.length ? ` · Lỗi ${failed.length}` : '';
      summary.textContent = `Tổng ${items.length} đề · Đủ ${complete.length}${incPart} · Chưa tải ${missing.length}${errPart} · Đã chọn ${selected.length}${userSuffix}`;
    }

    renderIssuesSummary();
  }

  function renderCategories() {
    categoriesBar.replaceChildren();
    if (!items.length) {
      categoriesBar.hidden = true;
      return;
    }
    categoriesBar.hidden = false;
    const allNames = ['ALL', ...categories.map((c) => c.name)];
    for (const item of items) {
      if (item.categoryName && !allNames.includes(item.categoryName)) allNames.push(item.categoryName);
    }
    for (const name of allNames) {
      const subset = name === 'ALL' ? items : items.filter((i) => i.categoryName === name);
      if (name !== 'ALL' && !subset.length) continue;
      const needCount = subset.filter((i) => !isCompleteItem(i)).length;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'batch-chip';
      button.setAttribute('aria-pressed', String(activeCategory === name));
      button.textContent = name === 'ALL'
        ? `Tất cả (${subset.length})`
        : diskState ? `${name} (còn ${needCount}/${subset.length})` : `${name} (${subset.length})`;
      button.addEventListener('click', () => {
        activeCategory = name;
        renderCategories();
        renderList();
      });
      categoriesBar.append(button);
    }
  }

  function badgeInfo(item) {
    switch (item.runState) {
      case 'saved': return { label: 'Đã đủ', state: 'saved' };
      case 'incomplete': return { label: 'Thiếu file', state: 'warning' };
      case 'queued': return { label: 'Đang chờ', state: 'pending' };
      case 'running': return { label: 'Đang lấy', state: 'running' };
      case 'done': return { label: 'Đã lưu', state: 'done' };
      case 'warning': return { label: 'Đã lưu (lưu ý)', state: 'warning' };
      case 'error': return { label: 'Lỗi', state: 'error' };
      case 'conflict': return { label: 'Trùng tên (bỏ qua)', state: 'conflict' };
      default: return { label: 'Chưa tải', state: 'pending' };
    }
  }

  function renderRow(item) {
    const li = document.createElement('li');
    li.className = 'batch-item';
    li.dataset.examId = item.id;
    li.dataset.state = item.runState;

    const label = document.createElement('label');
    label.className = 'batch-item-main';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = item.selected;
    checkbox.disabled = running || scanning;
    checkbox.addEventListener('change', () => {
      item.selected = checkbox.checked;
      syncControls();
    });

    const info = document.createElement('span');
    info.className = 'batch-item-info';

    const title = document.createElement('strong');
    title.textContent = item.name;

    const meta = document.createElement('span');
    meta.className = 'batch-item-meta';
    const metaParts = [];
    if (item.categoryName) metaParts.push(item.categoryName);
    metaParts.push(item.isPremium ? 'Cho học viên' : 'Miễn phí');
    metaParts.push(`${item.numberOfQuestion} câu`);
    if (item.completedSessionId) metaParts.push('Đã có lịch sử thi');
    meta.textContent = metaParts.join(' · ');

    info.append(title, meta);
    label.append(checkbox, info);

    const statusWrap = document.createElement('div');
    statusWrap.className = 'batch-item-status';

    const { label: badgeLabel, state } = badgeInfo(item);
    const badge = document.createElement('span');
    badge.className = 'batch-badge';
    badge.dataset.state = state;
    badge.textContent = badgeLabel;
    statusWrap.append(badge);

    if (item.message) {
      const detail = document.createElement('span');
      detail.className = 'batch-item-message';
      detail.textContent = item.message;
      statusWrap.append(detail);
    }

    if (item.reviewUrl) {
      const link = document.createElement('a');
      link.href = item.reviewUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'batch-review-link';
      link.textContent = 'Mở giải thích';
      statusWrap.append(link);
    }

    li.append(label, statusWrap);
    return li;
  }

  function renderList() {
    listEl.replaceChildren();
    const list = visibleItems();
    if (!items.length) {
      listEl.hidden = true;
      syncControls();
      return;
    }
    listEl.hidden = false;
    if (!list.length) {
      const empty = document.createElement('li');
      empty.className = 'batch-empty';
      empty.textContent = onlyMissingCheckbox.checked
        ? 'Tất cả đề trong mục đang lọc đều đã đầy đủ!'
        : 'Không có đề nào trong mục đang lọc.';
      listEl.append(empty);
      syncControls();
      return;
    }
    for (const item of list) listEl.append(renderRow(item));
    syncControls();
  }

  function updateItemRow(item) {
    const existing = listEl.querySelector(`li[data-exam-id="${CSS.escape(item.id)}"]`);
    if (existing) existing.replaceWith(renderRow(item));
    syncControls();
  }

  async function saveExamDirect(name, parent, bundle, signal, { replace = false, existingName = null } = {}) {
    if (hosted) {
      if (!selectedDirHandle) throw new Error('Chưa chọn thư mục lưu đề.');
      const folder = replace
        ? await replaceExamFolder(selectedDirHandle, name, bundle, existingName)
        : await saveExamFolder(selectedDirHandle, name, bundle);
      return `${selectedDirHandle.name} / ${folder}`;
    }
    const folderName = examFolderName(name);
    const data = new FormData();
    data.set('name', folderName);
    data.set('parent', parent);
    if (replace) data.set('replace', '1');
    data.set('exam', JSON.stringify(bundle.exam));
    for (const [path, file] of bundle.media) data.append(path, file);
    const response = await fetch('/api/save-exam', { method: 'POST', body: data, signal });
    const saved = await readNdjsonResult(response, null, 'Kết nối khi lưu đề bị gián đoạn.');
    if (saved.cancelled) throw new Error('Đã hủy lưu đề.');
    return saved.path;
  }

  async function scanCatalog() {
    const { signal } = availability;
    if (signal.aborted || scanning || running) return;
    scanning = true;
    setRunFeedback('');
    setScanFeedback('Đang quét danh sách đề từ study.thaylongtoeic.com…', { loading: true });
    syncControls();
    try {
      let diskWarning = '';
      try {
        await inspectDestination({ requestPermission: true });
      } catch (error) {
        diskState = null;
        diskWarning = ` (${error.message})`;
      }

      if (signal.aborted) return;
      const catalog = await scanChromeToeicCatalog((msg) => setScanFeedback(msg, { loading: true }), signal);
      activeUser = catalog.user || '';
      categories = catalog.categories || [];
      const catOrder = new Map(categories.map((cat, idx) => [cat.name, idx]));

      const previousById = new Map(items.map((item) => [item.id, item]));
      items = (catalog.exams || []).map((exam) => {
        const prev = previousById.get(exam.id);
        return {
          ...exam,
          name: formatBatchExamName(exam.name) || exam.id,
          reviewUrl: prev?.reviewUrl ?? null,
          disk: 'unknown',
          folderName: null,
          audit: null,
          runState: 'idle',
          message: '',
          selected: true,
        };
      });
      items.sort((a, b) => {
        const orderA = catOrder.has(a.categoryName) ? catOrder.get(a.categoryName) : 999;
        const orderB = catOrder.has(b.categoryName) ? catOrder.get(b.categoryName) : 999;
        if (orderA !== orderB) return orderA - orderB;
        return a.name.localeCompare(b.name, 'vi', { numeric: true });
      });

      applyDiskState({ autoSelectMissing: true });
      activeCategory = 'ALL';
      renderCategories();
      renderList();

      const completeCount = items.filter((item) => isCompleteItem(item)).length;
      const incompleteCount = items.filter((item) => item.disk === 'incomplete').length;
      const missingCount = items.filter((item) => item.disk === 'missing').length;
      const folderNote = diskState
        ? ` Đã soi thư mục "${diskState.parent}": ${completeCount} đề đủ, ${incompleteCount} đề thiếu file, ${missingCount} đề chưa tải.`
        : ` Hãy bấm "Chọn thư mục…" để tự động phát hiện các đề đã có hoặc bị thiếu file.${diskWarning}`;
      setScanFeedback(`Đã quét xong ${items.length} đề.${folderNote}`);
    } catch (error) {
      setScanFeedback(error.message || 'Không quét được danh sách đề.', { error: true });
    } finally {
      scanning = false;
      syncControls();
    }
  }

  async function recheckFolder() {
    if (scanning || running) return;
    if (hosted ? !selectedDirHandle : !parentInput.value.trim()) {
      setScanFeedback('Hãy chọn thư mục lưu đề trước.', { error: true });
      return;
    }
    setScanFeedback('Đang soi toàn bộ tệp review.json và media trong thư mục…', { loading: true });
    try {
      await inspectDestination({ requestPermission: true });
      if (items.length) {
        applyDiskState({ autoSelectMissing: true });
        renderCategories();
        renderList();
        const completeCount = items.filter((item) => isCompleteItem(item)).length;
        const incompleteCount = items.filter((item) => item.disk === 'incomplete').length;
        const missingCount = items.filter((item) => item.disk === 'missing').length;
        setScanFeedback(`Đã kiểm tra thư mục "${diskState.parent}": ${completeCount} đề đủ, ${incompleteCount} đề thiếu file (đã tự tích để cập nhật), ${missingCount} đề chưa tải.`);
      } else {
        const incMsg = diskState.incompleteCount ? `, phát hiện ${diskState.incompleteCount} đề bị thiếu file` : '';
        setScanFeedback(`Thư mục "${diskState.parent}": ${diskState.savedCount} đề đầy đủ${incMsg}. Bấm "Quét danh sách đề" để tải hoặc cập nhật.`);
        syncControls();
      }
    } catch (error) {
      diskState = null;
      setScanFeedback(error.message, { error: true });
      syncControls();
    }
  }

  async function runQueue(queue) {
    const accessSignal = availability.signal;
    if (accessSignal.aborted || running || scanning || !queue.length) return;
    if (hosted) {
      if (!canPickDirectory) {
        setRunFeedback('Hãy mở trang bằng Google Chrome hoặc Microsoft Edge trên máy tính để lưu hàng loạt vào thư mục.', { error: true });
        return;
      }
      if (!selectedDirHandle) {
        try {
          selectedDirHandle = await window.showDirectoryPicker({ mode: 'readwrite', id: 'english-exam-save' });
          parentInput.value = selectedDirHandle.name;
          await persistDirHandle(selectedDirHandle);
        } catch (error) {
          setRunFeedback(error.name === 'AbortError' ? 'Đã hủy chọn thư mục lưu đề.' : error.message, { error: error.name !== 'AbortError' });
          return;
        }
      }
      try {
        await inspectDestination({ requestPermission: true });
      } catch (error) {
        setRunFeedback(error.message, { error: true });
        return;
      }
    } else {
      const parentPath = parentInput.value.trim();
      if (!parentPath) {
        setRunFeedback('Hãy chọn hoặc nhập đường dẫn thư mục lưu đề trước khi bắt đầu.', { error: true });
        parentInput.focus();
        return;
      }
      try {
        await inspectDestination();
      } catch (error) {
        setRunFeedback(error.message, { error: true });
        return;
      }
    }
    if (accessSignal.aborted || running) return;
    const parentLabel = diskState?.parent ?? parentInput.value.trim();

    const code = codeInput.value.trim();
    const waitSeconds = Math.max(0, Math.min(60, Math.round(Number(waitInput.value) || 0)));
    waitInput.value = String(waitSeconds);
    const reuseCompleted = reuseCheckbox.checked;
    persistPrefs();

    const needsCode = queue.some((item) => {
      const disk = matchExamDiskState(item.name, diskState).disk;
      if (disk === 'saved' || disk === 'conflict') return false;
      if (item.reviewUrl) return false;
      if (reuseCompleted && item.completedSessionId) return false;
      return item.isPremium;
    });
    if (needsCode && !code) {
      setRunFeedback('Có đề "Cho học viên" cần tạo lượt thi mới. Hãy nhập mã học viên trước khi chạy.', { error: true });
      codeInput.focus();
      return;
    }

    try {
      if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
    } catch {}

    running = true;
    runController = new AbortController();
    const { signal } = runController;
    setRunFeedback('');
    progressBox.hidden = false;
    progressBar.max = queue.length;
    progressBar.value = 0;

    for (const item of queue) {
      item.runState = 'queued';
      item.message = 'Đang chờ đến lượt…';
    }
    renderList();

    let completed = 0;
    let savedNow = 0;
    let repairedNow = 0;
    let skipped = 0;
    let warningsCount = 0;
    let failedCount = 0;
    let stoppedEarlyReason = '';

    const updateProgress = (index, item, stepText) => {
      progressBar.value = index;
      progressText.textContent = `Tiến độ: ${index}/${queue.length} đề (Mới: ${savedNow} · Cập nhật: ${repairedNow} · Bỏ qua: ${skipped} · Lỗi: ${failedCount})`;
      currentStep.textContent = item ? `[${Math.min(index + 1, queue.length)}/${queue.length}] ${item.name} — ${stepText}` : stepText;
      document.title = `(${index}/${queue.length}) Đang tải đề TOEIC…`;
    };

    try {
      for (let index = 0; index < queue.length; index++) {
        if (signal.aborted) break;
        const item = queue[index];

        const freshDisk = matchExamDiskState(item.name, diskState);
        const isRepair = freshDisk.disk === 'incomplete';

        // Skip already-complete exams and non-directory filename conflicts.
        if (freshDisk.disk === 'saved' || freshDisk.disk === 'conflict') {
          item.disk = freshDisk.disk;
          item.folderName = freshDisk.folderName;
          item.audit = freshDisk.audit;
          item.selected = false;
          item.runState = freshDisk.disk === 'saved' ? 'saved' : 'conflict';
          item.message = freshDisk.disk === 'saved'
            ? 'Đã có đủ trên máy (bỏ qua)'
            : 'Đã có tệp trùng tên (bỏ qua)';
          if (freshDisk.disk === 'saved' && !freshDisk.audit?.issues?.length) clearIssue(item.name);
          skipped++;
          completed++;
          updateItemRow(item);
          updateProgress(completed, item, 'Bỏ qua vì đã đủ, chuyển sang đề tiếp theo');
          continue;
        }

        item.runState = 'running';
        item.message = isRepair ? 'Đang tải lại để bổ sung tệp còn thiếu…' : 'Đang chuẩn bị…';
        updateItemRow(item);
        updateProgress(completed, item, item.message);

        const setStep = (msg) => {
          item.message = msg;
          updateItemRow(item);
          updateProgress(completed, item, msg);
        };

        try {
          let reviewUrl = item.reviewUrl;
          if (!reviewUrl) {
            const prepared = await prepareChromeToeicReview({
              examId: item.id,
              isPremium: item.isPremium,
              code,
              waitSeconds,
              reuseCompleted,
              existingCompletedSessionId: item.completedSessionId,
            }, setStep, signal);
            reviewUrl = prepared.reviewUrl;
            item.reviewUrl = reviewUrl;
            item.completedSessionId = prepared.sessionId;
            updateItemRow(item);
          }

          setStep('Đang mở trang giải thích chi tiết và đọc đề…');
          const page = await readChromeReview(reviewUrl, setStep, signal);
          const exam = normalizeExam({ ...page.exam, title: item.name });
          const media = new Map(page.media.map(({ path, type, data }) => [path, new Blob([
            Uint8Array.from(atob(data), (character) => character.charCodeAt(0)),
          ], { type })]));

          const listening = listeningAvailability(exam, media);
          if (listening.total > 0 && listening.missing === listening.total) {
            throw new Error(`Chưa lấy được tệp âm thanh nào (0/${listening.total}). Chưa lưu để giữ an toàn dữ liệu.`);
          }

          const missingAnswers = exam.questions.filter((q) => q.blanks.every((b) => !b.answer)).length;
          const notes = [];
          if (page.missingImages) notes.push(`thiếu ${page.missingImages} ảnh`);
          if (listening.missing) notes.push(`thiếu ${listening.missing}/${listening.total} audio`);
          if (missingAnswers) notes.push(`thiếu đáp án ${missingAnswers} câu`);

          const newAudit = auditSavedExam(exam, new Set(media.keys()));

          // Safety guard when repairing an existing incomplete folder: never replace with a worse copy.
          if (isRepair && freshDisk.audit?.valid) {
            const oldAudit = freshDisk.audit;
            if (listening.missing > oldAudit.listeningMissing) {
              throw new Error(`Bản tải mới thiếu nhiều audio hơn bản trên máy (${listening.missing}/${listening.total} so với ${oldAudit.listeningMissing}/${oldAudit.listeningTotal}). Đã giữ nguyên bản cũ.`);
            }
            const noImprovement = oldAudit.missingMediaCount === 0
              && oldAudit.questionCount >= exam.questions.length
              && listening.missing === oldAudit.listeningMissing
              && page.missingImages >= oldAudit.missingImageFiles
              && missingAnswers >= oldAudit.missingAnswers;
            if (noImprovement && notes.length) {
              item.disk = 'incomplete';
              item.audit = oldAudit;
              item.selected = false;
              item.runState = 'warning';
              item.message = `Trang nguồn cũng ${notes.join(', ')} (đã giữ nguyên bản trên máy)`;
              recordIssue(item.name, 'warning', item.message, item.reviewUrl);
              warningsCount++;
              completed++;
              updateItemRow(item);
              updateProgress(completed, item, item.message);
              continue;
            }
          }

          setStep(isRepair ? 'Đang cập nhật thay thế thư mục đề…' : 'Đang lưu đề vào thư mục…');
          await saveExamDirect(item.name, diskState.parent, { exam, media }, signal, {
            replace: isRepair,
            existingName: freshDisk.folderName,
          });

          const key = normalizeKey(item.name);
          const updatedFolder = {
            name: item.name,
            normalizedName: key,
            hasReviewJson: newAudit.valid,
            title: item.name,
            audit: newAudit,
          };
          diskState.byFolder.set(key, updatedFolder);
          diskState.byTitle.set(key, updatedFolder);
          diskState.occupiedNames.add(key);

          item.disk = newAudit.needsRepair ? 'incomplete' : 'saved';
          item.folderName = item.name;
          item.audit = newAudit;
          item.selected = false;

          if (notes.length) {
            item.runState = 'warning';
            item.message = `${isRepair ? 'Đã cập nhật' : 'Đã lưu'} (${exam.questions.length} câu · còn ${notes.join(', ')})`;
            recordIssue(item.name, 'warning', item.message, item.reviewUrl);
            warningsCount++;
          } else {
            item.runState = 'done';
            item.message = `${isRepair ? 'Đã cập nhật đủ' : 'Đã lưu'} (${exam.questions.length} câu · ${media.size} tệp media)`;
            clearIssue(item.name);
          }
          if (isRepair) repairedNow++;
          else savedNow++;
        } catch (error) {
          if (error.name === 'AbortError' || signal.aborted) {
            item.runState = isRepair ? 'incomplete' : 'idle';
            item.message = 'Đã dừng theo yêu cầu';
            updateItemRow(item);
            break;
          }
          if (!isRepair && isDuplicateSaveError(error)) {
            const key = normalizeKey(item.name);
            diskState?.occupiedNames.add(key);
            item.disk = 'saved';
            item.selected = false;
            item.runState = 'saved';
            item.message = 'Đã có tên trùng trong thư mục (bỏ qua)';
            skipped++;
            completed++;
            updateItemRow(item);
            updateProgress(completed, item, 'Bỏ qua do trùng tên, chuyển sang đề tiếp theo');
            continue;
          }
          item.runState = 'error';
          item.message = error.message || 'Không lấy được đề này.';
          recordIssue(item.name, 'error', item.message, item.reviewUrl);
          failedCount++;
          updateItemRow(item);
          if (error.fatal) {
            stoppedEarlyReason = error.message;
            completed++;
            updateProgress(completed, item, `Đã dừng toàn bộ: ${error.message}`);
            break;
          }
        }

        completed++;
        updateItemRow(item);
        updateProgress(completed, item, item.message);

        if (index + 1 < queue.length && !signal.aborted) {
          try {
            updateProgress(completed, null, 'Chờ 1,5 giây trước khi chuyển sang đề tiếp theo…');
            await sleepAbortable(1500, signal);
          } catch {
            break;
          }
        }
      }
    } finally {
      for (const item of queue) {
        if (item.runState === 'queued') {
          item.runState = item.disk === 'incomplete' ? 'incomplete' : item.disk === 'saved' ? 'saved' : 'idle';
          item.message = item.disk === 'incomplete'
            ? (item.audit?.issues?.length ? `Cần cập nhật (${item.audit.issues.join(', ')})` : 'Thiếu file')
            : item.disk === 'saved' ? 'Đã đủ trên máy' : 'Chưa tải';
        }
      }
      const wasAborted = signal.aborted;
      running = false;
      runController = null;
      renderCategories();
      renderList();

      const totalWritten = savedNow + repairedNow;
      progressBar.value = completed;
      progressText.textContent = `Hoàn tất lượt chạy: mới ${savedNow} · cập nhật ${repairedNow} · bỏ qua ${skipped} · lỗi ${failedCount}${warningsCount ? ` · lưu ý ${warningsCount}` : ''}`;

      let noticeHeading = 'Đã hoàn thành tải đề TOEIC';
      let noticeDetail = `Đã lưu mới ${savedNow} đề, cập nhật ${repairedNow} đề thiếu file, bỏ qua ${skipped} đề đã đủ trong "${parentLabel}".`;
      if (stoppedEarlyReason) {
        noticeHeading = 'Đã dừng tải đề TOEIC';
        noticeDetail = `Đã lưu/cập nhật ${totalWritten} đề trước khi dừng vì: ${stoppedEarlyReason}`;
        currentStep.textContent = `Đã dừng sớm: ${stoppedEarlyReason}`;
        setRunFeedback(`Đã dừng sớm vì lỗi quan trọng: ${stoppedEarlyReason}`, { error: true });
      } else if (wasAborted) {
        noticeHeading = 'Đã dừng theo yêu cầu';
        noticeDetail = `Đã lưu mới ${savedNow} đề, cập nhật ${repairedNow} đề. Dữ liệu đã lưu được giữ nguyên trong "${parentLabel}".`;
        currentStep.textContent = 'Đã dừng theo yêu cầu. Bạn có thể bấm "Bắt đầu tải" để tiếp tục phần còn lại.';
        setRunFeedback('Đã dừng tiến trình. Các đề đã lưu vẫn được giữ nguyên trong thư mục.');
      } else if (failedCount > 0) {
        noticeHeading = 'Hoàn tất lượt tải (có đề lỗi)';
        noticeDetail = `Đã lưu mới ${savedNow} · cập nhật ${repairedNow} · ${failedCount} đề lỗi. Xem bảng "Cần chú ý" bên dưới hoặc bấm "Thử lại đề lỗi".`;
        currentStep.textContent = `Xong! Có ${failedCount} đề lỗi — xem chi tiết lỗi trong mục Cần chú ý hoặc bấm "Thử lại đề lỗi".`;
        setRunFeedback(`Hoàn tất: lưu mới ${savedNow}, cập nhật ${repairedNow}, còn ${failedCount} đề lỗi.`, { error: true });
      } else if (warningsCount > 0) {
        noticeHeading = 'Hoàn tất (có đề cần lưu ý)';
        noticeDetail = `Đã lưu mới ${savedNow} · cập nhật ${repairedNow} · ${warningsCount} đề còn thiếu file/đáp án từ trang nguồn (xem mục Cần chú ý).`;
        currentStep.textContent = `Xong! Đã lưu/cập nhật ${totalWritten} đề, còn ${warningsCount} đề có lưu ý từ trang nguồn.`;
        setRunFeedback(`Hoàn tất: lưu mới ${savedNow}, cập nhật ${repairedNow}, có ${warningsCount} đề lưu ý.`);
      } else {
        currentStep.textContent = `Xong! Đã lưu mới ${savedNow} đề${repairedNow ? `, cập nhật đủ ${repairedNow} đề` : ''} vào "${parentLabel}".`;
        setRunFeedback(`Hoàn thành! Tất cả ${totalWritten} đề đã được lưu đầy đủ vào "${parentLabel}".`);
      }

      document.title = wasAborted
        ? baseDocumentTitle
        : `✓ ${noticeHeading} (${totalWritten} đề)`;

      if (!wasAborted) {
        const userPrefs = getLocalPreferences();
        if (userPrefs.playCompletionChime !== false) playCompletionChime(failedCount > 0 || Boolean(stoppedEarlyReason));
        if (userPrefs.desktopNotifications !== false) showDesktopNotification(noticeHeading, noticeDetail);
        if (doneDialog && doneTitle && doneSummary) {
          doneTitle.textContent = noticeHeading;
          doneSummary.textContent = noticeDetail;
          if (doneRetryBtn) doneRetryBtn.hidden = failedCount === 0;
          if (!doneDialog.open) doneDialog.showModal();
        }
      }
    }
  }

  chooseFolderBtn.addEventListener('click', async () => {
    if (running || scanning) return;
    if (hosted) {
      if (!canPickDirectory) {
        setScanFeedback('Hãy mở trang bằng Google Chrome hoặc Microsoft Edge trên máy tính để chọn thư mục.', { error: true });
        return;
      }
      chooseFolderBtn.disabled = true;
      setScanFeedback('Chọn thư mục lưu đề trong cửa sổ trình duyệt…', { loading: true });
      try {
        selectedDirHandle = await window.showDirectoryPicker({ mode: 'readwrite', id: 'english-exam-save' });
        parentInput.value = selectedDirHandle.name;
        await persistDirHandle(selectedDirHandle);
        await recheckFolder();
      } catch (error) {
        setScanFeedback(error.name === 'AbortError' ? 'Đã hủy chọn thư mục.' : error.message, { error: error.name !== 'AbortError' });
      } finally {
        chooseFolderBtn.disabled = false;
        syncControls();
      }
      return;
    }
    chooseFolderBtn.disabled = true;
    setScanFeedback('Đang mở cửa sổ chọn thư mục Windows…', { loading: true });
    try {
      const response = await fetch('/api/choose-folder', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Không mở được cửa sổ chọn thư mục.');
      if (data.cancelled || !data.path) {
        setScanFeedback('Đã hủy chọn thư mục.');
        return;
      }
      parentInput.value = data.path;
      persistPrefs();
      await recheckFolder();
    } catch (error) {
      setScanFeedback(error.message, { error: true });
    } finally {
      chooseFolderBtn.disabled = false;
      syncControls();
    }
  });

  if (hostedExtBtn && onDownloadExtension) {
    hostedExtBtn.addEventListener('click', async () => {
      hostedExtBtn.disabled = true;
      try {
        await onDownloadExtension();
        setScanFeedback('Đã tải tiện ích Chrome mới nhất. Hãy giải nén và nạp/cập nhật tại chrome://extensions rồi tải lại trang.');
      } catch (error) {
        setScanFeedback(error.message, { error: true });
      } finally {
        hostedExtBtn.disabled = false;
        syncControls();
      }
    });
  }

  setupForm.addEventListener('submit', (event) => {
    event.preventDefault();
    scanCatalog();
  });

  recheckBtn.addEventListener('click', recheckFolder);
  onlyMissingCheckbox.addEventListener('change', renderList);

  selectMissingBtn.addEventListener('click', () => {
    if (running || scanning) return;
    for (const item of items) {
      item.selected = !isCompleteItem(item) && item.disk !== 'conflict';
    }
    renderList();
  });

  selectVisibleBtn.addEventListener('click', () => {
    if (running || scanning) return;
    for (const item of visibleItems()) {
      if (!isCompleteItem(item) && item.disk !== 'conflict') item.selected = true;
    }
    renderList();
  });

  clearSelectionBtn.addEventListener('click', () => {
    if (running || scanning) return;
    for (const item of items) item.selected = false;
    renderList();
  });

  startBtn.addEventListener('click', () => {
    const queue = items.filter((item) => item.selected);
    runQueue(queue);
  });

  stopBtn.addEventListener('click', () => {
    if (!running || !runController) return;
    stopBtn.disabled = true;
    currentStep.textContent = 'Đang dừng và đóng tab tạm…';
    runController.abort();
  });

  retryFailedBtn.addEventListener('click', () => {
    const failed = items.filter((item) => item.runState === 'error');
    for (const item of failed) item.selected = true;
    runQueue(failed);
  });

  clearIssuesBtn?.addEventListener('click', () => {
    lastIssues = {};
    saveSavedIssues(lastIssues);
    if (items.length) {
      applyDiskState({ autoSelectMissing: false });
      renderList();
    } else {
      syncControls();
    }
  });

  doneCloseBtn?.addEventListener('click', () => {
    doneDialog?.close();
    document.title = baseDocumentTitle;
  });
  doneDialog?.addEventListener('close', () => {
    if (!running) document.title = baseDocumentTitle;
  });
  doneRetryBtn?.addEventListener('click', () => {
    doneDialog?.close();
    retryFailedBtn.click();
  });

  // Restore last selected folder handle on HTTPS if available.
  if (hosted && canPickDirectory) {
    loadSavedDirHandle().then(async (handle) => {
      if (!handle || selectedDirHandle) return;
      selectedDirHandle = handle;
      parentInput.value = handle.name;
      const alreadyGranted = await ensureDirectoryWritePermission(handle, { request: false });
      if (alreadyGranted) {
        await recheckFolder();
      } else {
        setScanFeedback(`Đã nhớ thư mục "${handle.name}". Bấm "Kiểm tra lại thư mục" (hoặc "Quét danh sách đề") để cấp quyền đọc và kiểm tra tệp thiếu.`);
        syncControls();
      }
    }).catch(() => {});
  }

  syncControls();
  return {
    isRunning: () => running,
    setAvailable(allowed) {
      if (allowed) {
        if (availability.signal.aborted) availability = new AbortController();
        return;
      }
      availability.abort();
      runController?.abort();
      if (doneDialog?.open) doneDialog.close();
    },
  };
}
