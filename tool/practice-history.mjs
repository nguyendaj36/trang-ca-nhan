import { getCurrentLanguage, onUiPreferencesChange, t } from './i18n.mjs?v=6fed8a8401';

const prefixFor = (owner) => `nguyendaj36:exam-history:v1:${owner}:`;

function readAttempts(storage, owner) {
  const prefix = prefixFor(owner);
  const rows = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const raw = storage.getItem(key);
    try {
      const row = JSON.parse(raw);
      if (row && typeof row.title === 'string' && Array.isArray(row.parts) && Array.isArray(row.sections)
          && Number.isFinite(new Date(row.finishedAt).getTime())) rows.push(row);
    } catch { /* A damaged entry should not hide other attempts. */ }
  }
  return rows.sort((a, b) => b.finishedAt - a.finishedAt);
}

function rowElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function formatDuration(seconds) {
  const pad = (value) => String(value).padStart(2, '0');
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  return (hours ? hours + ':' : '') + pad(minutes % 60) + ':' + pad(seconds % 60);
}

function renderAttempt(row, dateFormat, lang) {
  const translate = (key, values) => t('toeic.history.' + key, values, lang);
  const item = document.createElement('li');
  const header = document.createElement('div');
  header.className = 'results-header';
  const graded = row.correct + row.wrong + row.blank;
  const score = graded ? translate('score', { correct: row.correct, graded }) : translate('no_key');
  header.append(rowElement('h3', row.title), rowElement('span', score, 'history-score'));
  const mode = t(row.mock ? 'toeic.practice.mock' : 'toeic.practice.study', null, lang);
  const meta = [dateFormat.format(row.finishedAt), mode, 'Part ' + row.parts.join(', ')];
  const detail = [translate('details', row)];
  if (row.ungraded) detail.push(translate('ungraded', { count: row.ungraded }));
  const timing = [translate('duration', { time: formatDuration(row.seconds) })];
  if (row.reason === 'expired' || row.reason === 'interrupted') timing.push(translate(row.reason));
  item.append(header, rowElement('p', meta.join(' · '), 'history-meta'),
    rowElement('p', detail.join(' · '), 'history-detail'));
  if (row.sections.length) item.append(rowElement('p', row.sections.join(' · '), 'history-detail'));
  item.append(rowElement('p', timing.join(' · '), 'history-meta'));
  return item;
}

export function createPracticeHistory() {
  const dialog = document.getElementById('practice-history');
  const list = document.getElementById('history-list');
  const status = document.getElementById('history-status');
  let owner = 'guest';

  function render() {
    list.replaceChildren();
    try {
      const rows = readAttempts(localStorage, owner);
      const lang = getCurrentLanguage();
      const dateFormat = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' });
      const fragment = document.createDocumentFragment();
      for (const row of rows) fragment.append(renderAttempt(row, dateFormat, lang));
      list.append(fragment);
      status.textContent = rows.length ? '' : t('toeic.history.empty');
    } catch {
      status.textContent = t('toeic.history.read_error');
    }
  }

  for (const button of document.querySelectorAll('[data-open-history]')) {
    button.addEventListener('click', () => {
      render();
      dialog.showModal();
    });
  }
  document.getElementById('close-history').addEventListener('click', () => dialog.close());
  window.addEventListener('storage', ({ key }) => {
    if (dialog.open && (!key || key.startsWith(prefixFor(owner)))) render();
  });
  onUiPreferencesChange(() => { if (dialog.open) render(); });

  return {
    setOwner(nextOwner) {
      if (owner === nextOwner) return false;
      owner = nextOwner;
      if (dialog.open) dialog.close();
      list.replaceChildren();
      return true;
    },
    save(row) {
      // Independent keys keep simultaneous submissions from separate tabs.
      localStorage.setItem(prefixFor(owner) + crypto.randomUUID(), JSON.stringify(row));
    },
  };
}
