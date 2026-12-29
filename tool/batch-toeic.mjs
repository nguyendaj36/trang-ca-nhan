import { listeningAvailability, normalizeExam } from './exam.mjs';
import { examFolderName, saveExamFolder } from './exam-storage.mjs';
import { prepareChromeToeicReview, readChromeReview, scanChromeToeicCatalog } from './chrome-review.mjs';

const STORAGE_KEYS = {
  parent: 'toeic-batch-parent-path',
  code: 'toeic-batch-student-code',
  wait: 'toeic-batch-wait-seconds',
  reuse: 'toeic-batch-reuse-completed',
};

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

export async function inspectDirectoryHandle(dirHandle) {
  const byFolder = new Map();
  const byTitle = new Map();
  const occupiedNames = new Set();
  let savedCount = 0;

  for await (const [name, handle] of dirHandle.entries()) {
    if (name.startsWith('.')) continue;
    const normalizedName = normalizeKey(name);
    occupiedNames.add(normalizedName);
    if (handle.kind !== 'directory') continue;
    let hasReviewJson = false;
    let title = null;
    try {
      const fileHandle = await handle.getFileHandle('review.json');
      const file = await fileHandle.getFile();
      const parsed = JSON.parse(await file.text());
      hasReviewJson = Boolean(parsed && Array.isArray(parsed.questions) && parsed.questions.length > 0);
      if (typeof parsed?.title === 'string') title = parsed.title.normalize('NFC').replace(/\s+/gu, ' ').trim();
    } catch {
      hasReviewJson = false;
    }
    const entry = { name, normalizedName, hasReviewJson, title };
    byFolder.set(normalizedName, entry);
    if (hasReviewJson) {
      savedCount++;
      if (title) {
        const titleKey = normalizeKey(title);
        if (!byTitle.has(titleKey)) byTitle.set(titleKey, entry);
      }
    }
  }

  return { parent: dirHandle.name, byFolder, byTitle, occupiedNames, savedCount };
}

export function matchExamDiskState(examName, diskState) {
  if (!diskState) return { disk: 'unknown', detail: '' };
  const key = normalizeKey(examName);
  const byFolder = diskState.byFolder.get(key);
  if (byFolder) {
    return byFolder.hasReviewJson
      ? { disk: 'saved', detail: `Đã có trong thư mục "${byFolder.name}"` }
      : { disk: 'conflict', detail: `Đã có thư mục "${byFolder.name}" nhưng thiếu review.json` };
  }
  const byTitle = diskState.byTitle.get(key);
  if (byTitle) {
    return { disk: 'saved', detail: `Đã có trong thư mục "${byTitle.name}"` };
  }
  if (diskState.occupiedNames.has(key)) {
    return { disk: 'conflict', detail: 'Đã có tệp trùng tên trong thư mục đích' };
  }
  return { disk: 'missing', detail: '' };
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
  let scanning = false;
  let running = false;
  let runController = null;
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
    scanFeedback.textContent = message;
    scanFeedback.hidden = !message;
    scanFeedback.classList.toggle('error', error);
    scanFeedback.toggleAttribute('data-loading', loading);
  }

  function setRunFeedback(message, { error = false } = {}) {
    runFeedback.textContent = message;
    runFeedback.hidden = !message;
    runFeedback.classList.toggle('error', error);
  }

  async function ensureDirectoryWritePermission(handle) {
    if (typeof handle.queryPermission === 'function') {
      let permission = await handle.queryPermission({ mode: 'readwrite' });
      if (permission !== 'granted' && typeof handle.requestPermission === 'function') {
        permission = await handle.requestPermission({ mode: 'readwrite' });
      }
      if (permission !== 'granted') {
        throw new Error('Trình duyệt chưa được cấp quyền ghi vào thư mục đã chọn. Hãy bấm "Chọn thư mục…" và cho phép chỉnh sửa.');
      }
    }
  }

  async function inspectDestination() {
    if (hosted) {
      if (!selectedDirHandle) {
        diskState = null;
        return null;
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

    const byFolder = new Map();
    const byTitle = new Map();
    for (const folder of data.folders ?? []) {
      byFolder.set(folder.normalizedName, folder);
      if (folder.hasReviewJson && folder.title) {
        const titleKey = normalizeKey(folder.title);
        if (!byTitle.has(titleKey)) byTitle.set(titleKey, folder);
      }
    }
    diskState = {
      parent: data.parent,
      byFolder,
      byTitle,
      occupiedNames: new Set(data.occupiedNames ?? []),
      savedCount: (data.folders ?? []).filter((f) => f.hasReviewJson).length,
    };
    return diskState;
  }

  function applyDiskState({ autoSelectMissing = false } = {}) {
    for (const item of items) {
      const matched = matchExamDiskState(item.name, diskState);
      item.disk = matched.disk;
      if (item.runState === 'idle' || item.runState === 'saved') {
        if (matched.disk === 'saved') {
          item.runState = 'saved';
          item.message = matched.detail || 'Đã có trên máy';
          if (autoSelectMissing) item.selected = false;
        } else if (matched.disk === 'conflict') {
          item.runState = 'conflict';
          item.message = matched.detail;
          if (autoSelectMissing) item.selected = false;
        } else {
          item.runState = 'idle';
          item.message = item.completedSessionId ? 'Chưa tải · có thể dùng lại lượt thi cũ' : 'Chưa tải';
          if (autoSelectMissing) item.selected = true;
        }
      } else if (item.runState === 'conflict' && matched.disk === 'missing') {
        item.runState = 'idle';
        item.message = 'Chưa tải';
        if (autoSelectMissing) item.selected = true;
      }
    }
  }

  function visibleItems() {
    return items.filter((item) => {
      if (activeCategory !== 'ALL' && item.categoryName !== activeCategory) return false;
      if (onlyMissingCheckbox.checked && (item.disk === 'saved' || item.runState === 'done' || item.runState === 'warning')) return false;
      return true;
    });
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
    const saved = items.filter((item) => item.disk === 'saved' || item.runState === 'done' || item.runState === 'warning');
    const missing = items.length - saved.length;

    startBtn.disabled = busy || !selected.length || (hosted && !canPickDirectory);
    startBtn.textContent = selected.length ? `Bắt đầu tải (${selected.length} đề)` : 'Bắt đầu tải';
    stopBtn.disabled = !running;
    retryFailedBtn.hidden = failed.length === 0;
    retryFailedBtn.disabled = busy;
    retryFailedBtn.textContent = `Thử lại đề lỗi (${failed.length})`;
    selectMissingBtn.disabled = busy || !items.length;
    selectVisibleBtn.disabled = busy || !items.length;
    clearSelectionBtn.disabled = busy || !items.length;

    if (!items.length) {
      summary.textContent = 'Bấm "Quét danh sách đề" để lấy toàn bộ đề từ study.thaylongtoeic.com.';
    } else {
      const userSuffix = activeUser ? ` · Tài khoản: ${activeUser}` : '';
      summary.textContent = `Tổng ${items.length} đề · Đã có ${saved.length} · Chưa tải ${missing} · Đã chọn ${selected.length}${userSuffix}`;
    }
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
      const missingCount = subset.filter((i) => i.disk !== 'saved' && i.runState !== 'done' && i.runState !== 'warning').length;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'batch-chip';
      button.setAttribute('aria-pressed', String(activeCategory === name));
      button.textContent = name === 'ALL'
        ? `Tất cả (${subset.length})`
        : missingCount < subset.length ? `${name} (${missingCount}/${subset.length})` : `${name} (${subset.length})`;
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
      case 'saved': return { label: 'Đã có', state: 'saved' };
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
        ? 'Không còn đề chưa tải nào trong mục đang lọc.'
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

  async function saveExamDirect(name, parent, bundle, signal) {
    if (hosted) {
      if (!selectedDirHandle) throw new Error('Chưa chọn thư mục lưu đề.');
      const folder = await saveExamFolder(selectedDirHandle, name, bundle);
      return `${selectedDirHandle.name} / ${folder}`;
    }
    const folderName = examFolderName(name);
    const data = new FormData();
    data.set('name', folderName);
    data.set('parent', parent);
    data.set('exam', JSON.stringify(bundle.exam));
    for (const [path, file] of bundle.media) data.append(path, file);
    const response = await fetch('/api/save-exam', { method: 'POST', body: data, signal });
    const saved = await readNdjsonResult(response, null, 'Kết nối khi lưu đề bị gián đoạn.');
    if (saved.cancelled) throw new Error('Đã hủy lưu đề.');
    return saved.path;
  }

  async function scanCatalog() {
    if (scanning || running) return;
    scanning = true;
    setRunFeedback('');
    setScanFeedback('Đang quét danh sách đề từ study.thaylongtoeic.com…', { loading: true });
    syncControls();
    try {
      let diskWarning = '';
      try {
        await inspectDestination();
      } catch (error) {
        diskState = null;
        diskWarning = ` (${error.message})`;
      }

      const catalog = await scanChromeToeicCatalog((msg) => setScanFeedback(msg, { loading: true }));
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

      const missingCount = items.filter((item) => item.disk !== 'saved').length;
      const savedCount = items.length - missingCount;
      const folderNote = diskState
        ? ` Đã đối chiếu thư mục: ${savedCount} đề đã có, còn ${missingCount} đề chưa tải.`
        : ` Hãy chọn thư mục lưu đề để tự động bỏ qua các đề đã có.${diskWarning}`;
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
    setScanFeedback('Đang kiểm tra thư mục lưu đề…', { loading: true });
    try {
      await inspectDestination();
      if (items.length) {
        applyDiskState({ autoSelectMissing: true });
        renderCategories();
        renderList();
        const savedCount = items.filter((item) => item.disk === 'saved').length;
        setScanFeedback(`Đã cập nhật theo thư mục "${diskState.parent}": ${savedCount} đề đã có, ${items.length - savedCount} đề chưa tải.`);
      } else {
        setScanFeedback(`Thư mục "${diskState.parent}" hợp lệ (tìm thấy ${diskState.savedCount} đề đã lưu). Bấm "Quét danh sách đề" để tiếp tục.`);
      }
    } catch (error) {
      diskState = null;
      setScanFeedback(error.message, { error: true });
    }
  }

  async function runQueue(queue) {
    if (running || scanning || !queue.length) return;
    if (hosted) {
      if (!canPickDirectory) {
        setRunFeedback('Hãy mở trang bằng Google Chrome hoặc Microsoft Edge trên máy tính để lưu hàng loạt vào thư mục.', { error: true });
        return;
      }
      if (!selectedDirHandle) {
        try {
          selectedDirHandle = await window.showDirectoryPicker({ mode: 'readwrite', id: 'english-exam-save' });
          parentInput.value = selectedDirHandle.name;
        } catch (error) {
          setRunFeedback(error.name === 'AbortError' ? 'Đã hủy chọn thư mục lưu đề.' : error.message, { error: error.name !== 'AbortError' });
          return;
        }
      }
      try {
        await ensureDirectoryWritePermission(selectedDirHandle);
        await inspectDestination();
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
      setRunFeedback('Có đề "Cho học viên" cần tạo lượt thi mới. Hãy nhập mã học viên (ví dụ THUHUONG_A96) trước khi chạy.', { error: true });
      codeInput.focus();
      return;
    }

    // Request browser notification permission on user gesture so completion alerts can pop up.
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
    let skipped = 0;
    let warningsCount = 0;
    let failedCount = 0;
    let stoppedEarlyReason = '';

    const updateProgress = (index, item, stepText) => {
      progressBar.value = index;
      progressText.textContent = `Tiến độ: ${index}/${queue.length} đề (Đã lưu: ${savedNow} · Bỏ qua: ${skipped} · Lỗi: ${failedCount})`;
      currentStep.textContent = item ? `[${Math.min(index + 1, queue.length)}/${queue.length}] ${item.name} — ${stepText}` : stepText;
      document.title = `(${index}/${queue.length}) Đang tải đề TOEIC…`;
    };

    try {
      for (let index = 0; index < queue.length; index++) {
        if (signal.aborted) break;
        const item = queue[index];

        // Re-check disk before downloading: skip any existing/duplicate name and move to the next exam.
        const freshDisk = matchExamDiskState(item.name, diskState);
        if (freshDisk.disk === 'saved' || freshDisk.disk === 'conflict') {
          item.disk = freshDisk.disk;
          item.selected = false;
          item.runState = freshDisk.disk === 'saved' ? 'saved' : 'conflict';
          item.message = freshDisk.disk === 'saved'
            ? 'Đã có trên máy (bỏ qua)'
            : 'Đã có thư mục/tệp trùng tên (bỏ qua)';
          skipped++;
          completed++;
          updateItemRow(item);
          updateProgress(completed, item, 'Bỏ qua do trùng tên, chuyển sang đề tiếp theo');
          continue;
        }

        item.runState = 'running';
        item.message = 'Đang chuẩn bị…';
        updateItemRow(item);
        updateProgress(completed, item, item.message);

        const setStep = (msg) => {
          item.message = msg;
          updateItemRow(item);
          updateProgress(completed, item, msg);
        };

        try {
          // 1. Create / submit session (or reuse existing completed session) to obtain the review URL.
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

          // 2. Capture all Parts, images, and audio using the existing review reader.
          setStep('Đang mở trang giải thích chi tiết và đọc đề…');
          const page = await readChromeReview(reviewUrl, setStep, signal);
          const exam = normalizeExam({ ...page.exam, title: item.name });
          const media = new Map(page.media.map(({ path, type, data }) => [path, new Blob([
            Uint8Array.from(atob(data), (character) => character.charCodeAt(0)),
          ], { type })]));

          const listening = listeningAvailability(exam, media);
          if (listening.total > 0 && listening.missing === listening.total) {
            throw new Error(`Chưa lấy được tệp âm thanh nào (0/${listening.total}). Chưa lưu để bạn thử lại.`);
          }

          // 3. Save directly into the destination folder on disk.
          setStep('Đang lưu đề vào thư mục…');
          await saveExamDirect(item.name, diskState.parent, { exam, media }, signal);

          // Update in-memory disk state so duplicate runs know it's saved.
          const key = normalizeKey(item.name);
          diskState.byFolder.set(key, { name: item.name, normalizedName: key, hasReviewJson: true, title: item.name });
          diskState.occupiedNames.add(key);

          const missingAnswers = exam.questions.filter((q) => q.blanks.every((b) => !b.answer)).length;
          const notes = [];
          if (page.missingImages) notes.push(`thiếu ${page.missingImages} ảnh`);
          if (listening.missing) notes.push(`thiếu ${listening.missing}/${listening.total} audio`);
          if (missingAnswers) notes.push(`thiếu đáp án ${missingAnswers} câu`);

          item.disk = 'saved';
          item.selected = false;
          if (notes.length) {
            item.runState = 'warning';
            item.message = `Đã lưu (${exam.questions.length} câu · ${notes.join(', ')})`;
            warningsCount++;
          } else {
            item.runState = 'done';
            item.message = `Đã lưu (${exam.questions.length} câu · ${media.size} tệp media)`;
          }
          savedNow++;
        } catch (error) {
          if (error.name === 'AbortError' || signal.aborted) {
            item.runState = 'idle';
            item.message = 'Đã dừng theo yêu cầu';
            updateItemRow(item);
            break;
          }
          if (isDuplicateSaveError(error)) {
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

        // Polite short delay between exams.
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
      // Reset any untouched queued items back to idle if stopped early.
      for (const item of queue) {
        if (item.runState === 'queued') {
          item.runState = 'idle';
          item.message = item.disk === 'saved' ? 'Đã có trên máy' : 'Chưa tải';
        }
      }
      const wasAborted = signal.aborted;
      running = false;
      runController = null;
      renderCategories();
      renderList();

      progressBar.value = completed;
      progressText.textContent = `Hoàn tất lượt chạy: đã lưu ${savedNow} đề · bỏ qua ${skipped} · lỗi ${failedCount}${warningsCount ? ` · lưu ý ${warningsCount}` : ''}`;
      let noticeHeading = 'Đã hoàn thành tải đề TOEIC';
      let noticeDetail = `Đã lưu ${savedNow} đề mới · bỏ qua ${skipped} đề trùng tên vào thư mục "${parentLabel}".`;
      if (stoppedEarlyReason) {
        noticeHeading = 'Đã dừng tải đề TOEIC';
        noticeDetail = `Đã lưu ${savedNow} đề, bỏ qua ${skipped} đề trước khi dừng vì: ${stoppedEarlyReason}`;
        currentStep.textContent = `Đã dừng sớm: ${stoppedEarlyReason}`;
        setRunFeedback(`Đã dừng sớm vì lỗi quan trọng: ${stoppedEarlyReason}`, { error: true });
      } else if (wasAborted) {
        noticeHeading = 'Đã dừng theo yêu cầu';
        noticeDetail = `Đã lưu ${savedNow} đề, bỏ qua ${skipped} đề. Các đề đã lưu vẫn được giữ nguyên trong "${parentLabel}".`;
        currentStep.textContent = 'Đã dừng theo yêu cầu. Bạn có thể bấm "Bắt đầu tải" để tiếp tục phần còn lại.';
        setRunFeedback('Đã dừng tiến trình. Các đề đã lưu vẫn được giữ nguyên trong thư mục.');
      } else if (failedCount > 0) {
        noticeHeading = 'Hoàn tất lượt tải (có đề lỗi)';
        noticeDetail = `Đã lưu ${savedNow} đề mới · bỏ qua ${skipped} đề trùng tên · ${failedCount} đề lỗi. Bấm "Thử lại đề lỗi" để tải bổ sung.`;
        currentStep.textContent = `Xong! Có ${failedCount} đề lỗi — bấm "Thử lại đề lỗi" để tải lại riêng các đề đó.`;
        setRunFeedback(`Đã lưu ${savedNow} đề, còn ${failedCount} đề gặp lỗi.`, { error: true });
      } else {
        currentStep.textContent = `Xong! Đã lưu ${savedNow} đề mới${skipped ? `, bỏ qua ${skipped} đề trùng tên` : ''} vào thư mục "${parentLabel}".`;
        setRunFeedback(`Hoàn thành! Đã lưu ${savedNow} đề vào thư mục "${parentLabel}".`);
      }

      document.title = wasAborted
        ? baseDocumentTitle
        : `✓ ${noticeHeading} (${savedNow} đề)`;

      if (!wasAborted) {
        playCompletionChime(failedCount > 0 || Boolean(stoppedEarlyReason));
        showDesktopNotification(noticeHeading, noticeDetail);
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
        setScanFeedback('Đã tải tiện ích Chrome mới nhất (bản 1.5.0). Hãy giải nén và nạp/cập nhật tại chrome://extensions rồi tải lại trang.');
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
      item.selected = item.disk !== 'saved' && item.disk !== 'conflict' && item.runState !== 'done' && item.runState !== 'warning';
    }
    renderList();
  });

  selectVisibleBtn.addEventListener('click', () => {
    if (running || scanning) return;
    for (const item of visibleItems()) {
      if (item.disk !== 'saved' && item.disk !== 'conflict') item.selected = true;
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

  syncControls();
  return { isRunning: () => running };
}
