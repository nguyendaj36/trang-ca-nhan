import { extractExercises, exercisesToCsv } from './extract.mjs?v=6fed8a8401';
import { examToCsv, listeningAvailability, normalizeExam } from './exam.mjs?v=6fed8a8401';
import { examFolderName, prepareExamFolder, saveExamFolder } from './exam-storage.mjs?v=6fed8a8401';
import { createPractice } from './practice.mjs?v=6fed8a8401';
import { createBatchToeic } from './batch-toeic.mjs?v=6fed8a8401';
import { createAuthUi } from './auth-ui.mjs?v=6fed8a8401';
import { getAuthService, resolveToolAccess, TOOL_SETTINGS_CHANGE_KEY } from './auth-core.mjs?v=6fed8a8401';
import { showToast } from './toast.mjs?v=6fed8a8401';
import { isToeicReview } from './source.mjs?v=6fed8a8401';
import { readChromeReview } from './chrome-review.mjs?v=6fed8a8401';

const sampleUrl = 'https://www.grammar-quizzes.com/presten5b.html';
const form = document.querySelector('#source-form');
const urlInput = document.querySelector('#source-url');
const fetchButton = document.querySelector('#fetch-button');
const sourceFeedback = document.querySelector('#source-feedback');
const webExample = document.querySelector('#web-example');
const offlineExample = document.querySelector('#offline-example');
const hostedExtensionButton = document.querySelector('#hosted-extension');
const csvButton = document.querySelector('#export-csv');
const jsonButton = document.querySelector('#export-json');
const status = document.querySelector('#status');
const source = document.querySelector('#result-source');
const questionList = document.querySelector('#questions');
const saveForm = document.querySelector('#save-form');
const saveButton = document.querySelector('#save-exam');
const zipButton = document.querySelector('#save-zip');
const nameInput = document.querySelector('#exam-name');
const saveFeedback = document.querySelector('#save-feedback');
const saveOptions = document.querySelector('#save-options');
const toggleSavePath = document.querySelector('#toggle-save-path');
const pathField = document.querySelector('#save-path-field');
const parentFolderPath = document.querySelector('#parent-folder-path');
const cancelSavePicker = document.querySelector('#cancel-save-picker');
const hosted = location.protocol === 'https:';
const windowsSave = !hosted && (navigator.userAgentData?.platform ?? navigator.platform).startsWith('Win');
const canPickDirectory = typeof window.showDirectoryPicker === 'function';
const collectView = document.querySelector('#collect-view');
const batchView = document.querySelector('#batch-view');
const practiceView = document.querySelector('#practice-view');
const collectTab = document.querySelector('#collect-tab');
const batchTab = document.querySelector('#batch-tab');
const practiceTab = document.querySelector('#practice-tab');
const viewPaths = practiceTab.hash ? null : { collect: collectTab.pathname, practice: practiceTab.pathname };
const practice = createPractice();
const tabs = { collect: collectTab, batch: batchTab, practice: practiceTab };
const toolIds = { collect: 'toeic', batch: 'toeic_batch', practice: 'toeic_practice' };
const unavailable = document.querySelector('#tool-unavailable');
let access;
let isAdmin = false;
let settingsVersion = 0;
let batch;
async function downloadHostedExtension() {
  const { hostedExtension } = await import('./hosted-extension.mjs?v=6fed8a8401');
  downloadFile('tien-ich-toeic-online.zip', hostedExtension(new URL('./', import.meta.url), viewPaths), 'application/zip');
}
const collectionButtons = [fetchButton, webExample, offlineExample];
const saveButtons = [saveButton, zipButton, csvButton, jsonButton];
const previewUrls = new Map();
let result;
let resultBundle;
let saveRequest;
zipButton.hidden = !hosted || !canPickDirectory;
toggleSavePath.hidden = !windowsSave;
saveOptions.hidden = !windowsSave && zipButton.hidden;
if (hosted) {
  if (!canPickDirectory) saveButton.textContent = 'Lưu đề ZIP';
  hostedExtensionButton.hidden = false;
  webExample.hidden = true;
}

function switchView() {
  if (!access) return;
  const directory = location.pathname.replace(/\/(?:index\.html)?$/, '') + '/';
  let mode = batchView && location.hash === '#hang-loat'
    ? 'batch'
    : (location.hash === '#lam-test' || (location.hash !== '#lay-de' && directory === viewPaths?.practice))
      ? 'practice'
      : 'collect';
  if (!access[mode].allowed) {
    if (access.collect.allowed) {
      showToast(access[mode].message, 'error');
      mode = 'collect';
      history.replaceState(null, '', (viewPaths?.collect ?? location.pathname) + location.search + (viewPaths ? '' : '#lay-de'));
    } else {
      unavailable.textContent = access.collect.message;
      unavailable.hidden = false;
      collectView.hidden = true;
      practiceView.hidden = true;
      if (batchView) batchView.hidden = true;
      for (const tab of Object.values(tabs)) tab?.removeAttribute('aria-current');
      practice.pauseMedia();
      return;
    }
  }
  unavailable.hidden = true;
  if (mode === 'batch' && !batch) {
    batch = createBatchToeic({ onDownloadExtension: hosted ? downloadHostedExtension : null });
  }
  if (viewPaths) {
    const path = mode === 'practice' ? viewPaths.practice : viewPaths.collect;
    if (mode === 'batch') {
      if (location.pathname !== path || location.hash !== '#hang-loat') {
        history.replaceState(null, '', path + location.search + '#hang-loat');
      }
    } else if (location.pathname !== path || location.hash === '#lay-de' || location.hash === '#lam-test' || location.hash === '#hang-loat') {
      history.replaceState(null, '', path + location.search);
    }
    document.title = tabs[mode].textContent;
  }
  collectView.hidden = mode !== 'collect';
  if (batchView) batchView.hidden = mode !== 'batch';
  practiceView.hidden = mode !== 'practice';
  collectTab.removeAttribute('aria-current');
  batchTab?.removeAttribute('aria-current');
  practiceTab.removeAttribute('aria-current');
  tabs[mode].setAttribute('aria-current', 'page');
  if (mode !== 'practice') practice.pauseMedia();
}

function applyToolSettings(tools) {
  access = {};
  for (const [mode, toolId] of Object.entries(toolIds)) {
    const rule = resolveToolAccess({ toolId, tools, isAdmin });
    access[mode] = rule;
    const tab = tabs[mode];
    if (!tab) continue;
    tab.hidden = !rule.visibleInCatalog;
    tab.classList.toggle('is-tool-suspended', rule.status === 'suspended' && !rule.allowed);
    if (rule.allowed) tab.removeAttribute('aria-disabled');
    else tab.setAttribute('aria-disabled', 'true');
  }
  batch?.setAvailable(access.batch.allowed);
  switchView();
}

async function refreshToolSettings() {
  if (!access || document.body.dataset.authState !== 'unlocked') return;
  const version = ++settingsVersion;
  const tools = await getAuthService().getTools();
  if (version === settingsVersion) applyToolSettings(tools);
}

function onNavigation() {
  if (location.hash === '#hang-loat') void refreshToolSettings();
  else switchView();
}

// Keep timed attempts in this document while checking the destination's current status.
for (const [mode, tab] of Object.entries(tabs)) {
  if (!tab) continue;
  tab.addEventListener('click', (event) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (!access?.[mode].allowed) {
      event.preventDefault();
      if (access) showToast(access[mode].message, 'error');
      return;
    }
    if (!viewPaths) return;
    event.preventDefault();
    const target = tab === batchTab
      ? viewPaths.collect + location.search + '#hang-loat'
      : tab.pathname + location.search;
    if (location.pathname + location.search + location.hash !== target) history.pushState(null, '', target);
    onNavigation();
  });
}
window.addEventListener('popstate', onNavigation);
window.addEventListener('hashchange', onNavigation);
let refreshTimer;
function queueSettingsRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refreshToolSettings, 0);
}
window.addEventListener('focus', queueSettingsRefresh);
document.addEventListener('visibilitychange', () => { if (!document.hidden) queueSettingsRefresh(); });
window.addEventListener('pageshow', (event) => { if (event.persisted) queueSettingsRefresh(); });
window.addEventListener('storage', (event) => { if (event.key === TOOL_SETTINGS_CHANGE_KEY) queueSettingsRefresh(); });

createAuthUi().guardProtectedToolPage({ toolId: 'toeic', onAccessChange(state) {
  settingsVersion++;
  if (state.access.status !== 'unlocked' && state.access.status !== 'bypass') {
    access = null;
    batch?.setAvailable(false);
    return;
  }
  isAdmin = state.profile?.role === 'admin' && state.emailOtpVerified;
  applyToolSettings(state.toolsById);
} }).catch((error) => console.error(error));

function setStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle('error', isError);
}

function showResult(data, bundle = null) {
  for (const url of previewUrls.values()) URL.revokeObjectURL(url);
  previewUrls.clear();
  result = data;
  resultBundle = data ? bundle ?? { exam: normalizeExam(data), media: new Map() } : null;
  csvButton.disabled = !data;
  jsonButton.disabled = !data;
  questionList.hidden = !data;
  source.hidden = !data;
  saveForm.hidden = !data;
  saveFeedback.textContent = '';
  source.replaceChildren();
  questionList.replaceChildren();
  if (!data) return;
  nameInput.value = resultBundle.exam.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 100);

  if (data.source_url) {
    const link = document.createElement('a');
    link.href = data.source_url;
    link.textContent = data.source_title;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    source.append(link);
  } else {
    source.textContent = data.source_title || data.title;
  }
  if (data.source_author) source.append(` · ${data.source_author}`);
  if (data.license_url) {
    const license = document.createElement('a');
    license.href = data.license_url;
    license.textContent = 'CC BY-NC-SA 4.0';
    license.target = '_blank';
    license.rel = 'noopener noreferrer';
    source.append(' · ', license);
  }

  const groups = new Map(data.groups?.map((group) => [group.id, group]));
  const shownGroups = new Set();
  for (const question of data.questions) {
    const item = document.createElement('li');
    item.className = 'question';
    const prompt = document.createElement('h3');
    const number = question.number ?? question.source_number ?? question.id;
    if (question.prompt) prompt.lang = 'en';
    prompt.textContent = question.prompt ? `${number}. ${question.prompt}` : `Câu ${number}`;
    item.append(prompt);
    const group = groups.get(question.group_id);
    const images = [];
    if (group && !shownGroups.has(group.id)) {
      shownGroups.add(group.id);
      images.push(...group.images);
    }
    images.push(...(question.images ?? []));
    for (const path of images) {
      if (!previewUrls.has(path)) previewUrls.set(path, URL.createObjectURL(bundle.media.get(path)));
      const image = document.createElement('img');
      image.src = previewUrls.get(path);
      image.alt = `Hình của câu hoặc nhóm câu ${number}`;
      image.loading = 'lazy';
      item.append(image);
    }
    const details = document.createElement('ul');
    details.className = 'question-details';
    for (const [index, blank] of question.blanks.entries()) {
      const line = document.createElement('li');
      const label = question.type === 'multiple_choice' ? 'Lựa chọn' : `Ô [${index + 1}]`;
      const choices = blank.choices.length ? blank.choices.join(' · ') : 'Điền văn bản';
      const answer = blank.answer ? `Đáp án là ${blank.answer}` : 'Chưa có đáp án';
      line.textContent = `${label} · ${choices} · ${answer}`;
      details.append(line);
    }
    item.append(details);
    questionList.append(item);
  }

  const assets = resultBundle.media.size;
  const recordings = [...resultBundle.media.keys()].filter((path) => path.startsWith('media/audio-')).length;
  const attachments = recordings ? `, ${assets - recordings} ảnh và ${recordings} tệp âm thanh` : assets ? ` và ${assets} tệp đính kèm` : '';
  const summaryMsg = `Đã lấy ${data.questions.length} câu hỏi${attachments}.`;
  setStatus(summaryMsg);
  showToast(summaryMsg, 'success');
}

function showFetchStatus(message, error = false, { loading = false } = {}) {
  if (loading) {
    sourceFeedback.textContent = message;
    sourceFeedback.hidden = !message;
    sourceFeedback.classList.toggle('error', error);
    sourceFeedback.toggleAttribute('data-loading', true);
    return;
  }
  sourceFeedback.textContent = '';
  sourceFeedback.hidden = true;
  sourceFeedback.removeAttribute('data-loading');
  if (message) showToast(message, error ? 'error' : 'success');
}

function requestPage(mode, url) {
  return fetch(`/api/${mode}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }),
  });
}

async function readProgress(response, progress, interrupted) {
  if (!response.ok) throw new Error((await response.json()).error);
  let pending = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    let newline;
    while ((newline = pending.indexOf('\n')) >= 0) {
      const event = JSON.parse(pending.slice(0, newline));
      pending = pending.slice(newline + 1);
      if (event.error) throw new Error(event.error);
      if (event.result) return event.result;
      if (event.status) progress(event.status);
    }
  }
  throw new Error(interrupted);
}

async function renderedPage(url) {
  return readProgress(await requestPage('browser', url), (msg) => showFetchStatus(msg, false, { loading: true }), 'Quá trình tải trang bị gián đoạn. Hãy thử lại.');
}

async function loadExercises(url) {
  const toeic = url && isToeicReview(url);
  if (hosted && url && !toeic) {
    showFetchStatus('Bản online hỗ trợ link xem lại TOEIC Thầy Long. Bạn cũng có thể mở mẫu ngoại tuyến.', true);
    return;
  }
  showFetchStatus(toeic ? 'Đang kết nối với tiện ích Chrome…' : url ? 'Đang tải trang bài tập…' : 'Đang mở mẫu ngoại tuyến…', false, { loading: true });
  questionList.setAttribute('aria-busy', 'true');
  collectionButtons.forEach((button) => { button.disabled = true; });
  showResult(null);
  setStatus(url ? 'Đang tải trang bài tập…' : 'Đang mở mẫu ngoại tuyến…');
  try {
    let data;
    if (!url) {
      const response = await fetch(new URL('./example.html', import.meta.url));
      if (!response.ok) throw new Error('Không mở được mẫu ngoại tuyến.');
      data = extractExercises(await response.text());
    } else if (!toeic) {
      const response = await requestPage('page', url);
      const page = await response.json();
      if (response.ok) data = extractExercises(page.html, page.url);
      else if (response.status < 500) throw new Error(page.error);
    }

    if (url && !data?.questions.length) {
      const page = toeic ? await readChromeReview(url, (msg) => showFetchStatus(msg, false, { loading: true })) : await renderedPage(url);
      if (page.kind === 'review') {
        const exam = normalizeExam(page.exam);
        const media = new Map(page.media.map(({ path, type, data }) => [path, new Blob([
          Uint8Array.from(atob(data), (character) => character.charCodeAt(0)),
        ], { type })]));
        showResult(exam, { exam, media });
        const details = page.imageIssues.length ? ` (${page.imageIssues.slice(0, 2).join(', ')})` : '';
        const { missing, total } = listeningAvailability(exam, media);
        const missingAnswers = exam.questions.filter((q) => q.blanks.every((b) => !b.answer)).length;
        const warnings = [];
        if (page.missingImages) warnings.push(`Còn ${page.missingImages} ảnh chưa tải được${details}.`);
        if (missing) warnings.push(`Còn ${missing}/${total} mục Listening chưa có âm thanh.`);
        if (missingAnswers) warnings.push(`Còn ${missingAnswers} câu chưa có đáp án gốc.`);
        showFetchStatus(warnings.join(' '), warnings.length > 0);
        return;
      }
      data = extractExercises(page.html, page.url);
    }
    if (!data?.questions.length) throw new Error('Trang đã mở nhưng chưa tìm thấy dạng câu hỏi mà công cụ hỗ trợ.');
    showResult(data);
    showFetchStatus('');
  } catch (error) {
    showFetchStatus(error instanceof TypeError ? 'Không kết nối được với công cụ. Hãy kiểm tra cửa sổ dòng lệnh.' : error.message, true);
    setStatus('Chưa lấy được câu hỏi.', true);
  } finally {
    sourceFeedback.removeAttribute('data-loading');
    questionList.removeAttribute('aria-busy');
    collectionButtons.forEach((button) => { button.disabled = false; });
  }
}

function downloadFile(name, content, type) {
  const objectUrl = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

async function examZip(name, bundle) {
  const { strToU8, zipSync } = await import('./vendor/fflate.mjs?v=6fed8a8401');
  const { media, documents } = prepareExamFolder(name, bundle);
  const files = Object.fromEntries(documents.map(([path, data]) => [path, strToU8(data)]));
  for (const [path, blob] of media) files[path] = new Uint8Array(await blob.arrayBuffer());
  return zipSync({ [name]: files }, { level: 0 });
}

async function saveExport(name, extension, type, createContent, progress = 'Đang lưu tệp…') {
  const filename = `${name}.${extension}`;
  if (hosted && typeof window.showSaveFilePicker === 'function') {
    saveFeedback.textContent = 'Chọn vị trí và tên tệp…';
    const file = await window.showSaveFilePicker({
      id: 'english-exam-export',
      suggestedName: filename,
      types: [{ description: `Tệp ${extension.toUpperCase()}`, accept: { [type]: [`.${extension}`] } }],
      excludeAcceptAllOption: true,
    });
    saveFeedback.textContent = progress;
    saveFeedback.toggleAttribute('data-loading', true);
    const content = await createContent();
    const writer = await file.createWritable();
    try {
      await writer.write(content);
      await writer.close();
    } catch (error) {
      await writer.abort().catch(() => {});
      throw error;
    }
    return `Đã lưu tệp ${file.name}.`;
  }

  saveFeedback.textContent = progress;
  saveFeedback.toggleAttribute('data-loading', true);
  downloadFile(filename, await createContent(), type);
  return `Đã gửi tệp ${filename} đến trình tải xuống của trình duyệt.`;
}

async function runSave(button, save) {
  if (!resultBundle || saveButton.disabled) return;
  saveFeedback.classList.remove('error');
  saveFeedback.textContent = '';
  saveButtons.forEach((control) => { control.disabled = true; });
  collectionButtons.forEach((control) => { control.disabled = true; });
  button.setAttribute('aria-busy', 'true');
  try {
    await save();
  } catch (error) {
    saveFeedback.textContent = '';
    const isCancel = error.name === 'AbortError';
    showToast(isCancel ? 'Đã hủy chọn nơi lưu.' : error.message, isCancel ? 'success' : 'error');
  } finally {
    saveFeedback.removeAttribute('data-loading');
    button.removeAttribute('aria-busy');
    saveButtons.forEach((control) => { control.disabled = false; });
    collectionButtons.forEach((control) => { control.disabled = false; });
  }
}

async function saveExamZip(name, bundle) {
  const message = await saveExport(name, 'zip', 'application/zip', () => examZip(name, bundle), 'Đang đóng gói và lưu đề…');
  saveFeedback.textContent = '';
  showToast(`${message} Giải nén để mở trong mục Luyện đề.`, 'success');
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!fetchButton.disabled) loadExercises(urlInput.value.trim());
});
webExample.addEventListener('click', () => {
  urlInput.value = sampleUrl;
  form.requestSubmit();
});
offlineExample.addEventListener('click', () => {
  urlInput.value = '';
  loadExercises(null);
});
hostedExtensionButton.addEventListener('click', async () => {
  hostedExtensionButton.disabled = true;
  try {
    await downloadHostedExtension();
  } catch (error) {
    showFetchStatus(error.message, true);
  } finally {
    hostedExtensionButton.disabled = false;
  }
});
csvButton.addEventListener('click', () => runSave(csvButton, async () => {
  const msg = await saveExport('bai-tap-tieng-anh', 'csv', 'text/csv',
    () => result.version ? examToCsv(result) : exercisesToCsv(result));
  saveFeedback.textContent = '';
  showToast(msg, 'success');
}));
jsonButton.addEventListener('click', () => runSave(jsonButton, async () => {
  const msg = await saveExport('bai-tap-tieng-anh', 'json', 'application/json',
    () => `${JSON.stringify(result, null, 2)}\n`);
  saveFeedback.textContent = '';
  showToast(msg, 'success');
}));
zipButton.addEventListener('click', () => runSave(zipButton, () => saveExamZip(examFolderName(nameInput.value), resultBundle)));

toggleSavePath.addEventListener('click', () => {
  pathField.hidden = !pathField.hidden;
  parentFolderPath.required = !pathField.hidden;
  toggleSavePath.setAttribute('aria-expanded', String(!pathField.hidden));
  toggleSavePath.textContent = pathField.hidden ? 'Nhập đường dẫn thư mục' : 'Dùng cửa sổ chọn thư mục';
  saveButton.textContent = pathField.hidden ? 'Chọn nơi lưu và lưu đề' : 'Lưu đề';
  if (!pathField.hidden) parentFolderPath.focus();
});
cancelSavePicker.addEventListener('click', () => saveRequest?.abort());

saveForm.addEventListener('submit', (event) => {
  event.preventDefault();
  return runSave(saveButton, () => saveExam(resultBundle));
});

async function saveExam(bundle) {
  const name = examFolderName(nameInput.value);
  if (hosted && !canPickDirectory) return saveExamZip(name, bundle);
  try {
    if (windowsSave) {
      const usePicker = pathField.hidden;
      const parent = parentFolderPath.value.trim();
      if (!usePicker && !parent) throw new Error('Hãy nhập đường dẫn đầy đủ của thư mục cha.');
      saveRequest = new AbortController();
      toggleSavePath.disabled = true;
      cancelSavePicker.hidden = !usePicker;
      saveFeedback.textContent = usePicker ? 'Đang mở cửa sổ chọn nơi lưu…' : 'Đang lưu đề…';
      saveFeedback.toggleAttribute('data-loading', true);
      const data = new FormData();
      data.set('name', name);
      data.set('exam', JSON.stringify(bundle.exam));
      if (!usePicker) data.set('parent', parent);
      for (const [path, file] of bundle.media) data.append(path, file);
      const response = await fetch('/api/save-exam', { method: 'POST', body: data, signal: saveRequest.signal });
      if (response.status === 404) throw new Error('Hãy khởi động lại chương trình để dùng trình chọn thư mục mới.');
      const saved = await readProgress(response, (message) => {
        saveFeedback.textContent = message;
        if (message === 'Đang lưu đề…') cancelSavePicker.hidden = true;
      }, 'Kết nối khi lưu đề bị gián đoạn. Hãy kiểm tra thư mục đã chọn.');
      if (saved.cancelled) {
        saveFeedback.textContent = '';
        showToast('Đã hủy chọn nơi lưu.', 'success');
      } else {
        saveFeedback.textContent = '';
        showToast(`Đã lưu vào ${saved.path}`, 'success');
      }
      return;
    }

    if (!canPickDirectory) throw new Error('Mở công cụ bằng Chrome hoặc Edge trên máy để chọn nơi lưu.');
    saveFeedback.textContent = 'Chọn thư mục cha để lưu đề…';
    const directory = await window.showDirectoryPicker({ mode: 'readwrite', id: 'english-exam-save' });
    saveFeedback.textContent = 'Đang lưu đề…';
    saveFeedback.toggleAttribute('data-loading', true);
    const folder = await saveExamFolder(directory, name, bundle);
    saveFeedback.textContent = '';
    showToast(`Đã lưu vào ${directory.name} / ${folder}. Bạn có thể mở thư mục này trong mục Luyện đề.`, 'success');
  } finally {
    saveRequest = undefined;
    toggleSavePath.disabled = false;
    cancelSavePicker.hidden = true;
  }
}
