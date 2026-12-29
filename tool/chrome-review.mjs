function createAbortError() {
  const error = new Error('Đã dừng theo yêu cầu.');
  error.name = 'AbortError';
  return error;
}

function runExtensionAction(type, fields, handlers, { timeoutMs = 210_000, signal = null, requireCapability = null } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }
    const origin = window.location.origin;
    const id = crypto.randomUUID();
    let ready = false;
    let settled = false;
    let timer;
    const send = (action, extra = {}) => window.postMessage({ channel: 'english-tool-page-v2', type: action, id, ...extra }, origin);

    const onAbort = () => close(createAbortError());
    const close = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      clearInterval(probe);
      window.removeEventListener('message', receive);
      signal?.removeEventListener('abort', onAbort);
      if (error) {
        if (ready) send('cancel');
        reject(error instanceof Error ? error : new Error(error));
      } else {
        resolve(value);
      }
    };

    function receive(event) {
      const { data } = event;
      if (event.source !== window || event.origin !== origin || data?.channel !== 'english-tool-chrome-v2' || data.id !== id) return;
      if (data.type === 'ready' && !ready) {
        ready = true;
        clearTimeout(timer);
        clearInterval(probe);
        if (requireCapability && !(Array.isArray(data.capabilities) && data.capabilities.includes(requireCapability))) {
          close('Tiện ích Chrome đang ở bản cũ. Hãy mở chrome://extensions, bấm Tải lại trên tiện ích "Lấy bài tập TOEIC từ Chrome", rồi tải lại trang này.');
          return;
        }
        timer = setTimeout(() => close('Tiện ích phản hồi quá lâu. Hãy kiểm tra trang TOEIC trong Chrome rồi thử lại.'), timeoutMs);
        send(type, fields);
      } else if (data.type === 'error' || data.type === 'closed') {
        const err = new Error(data.message ?? 'Kết nối với tiện ích Chrome bị gián đoạn. Hãy thử lại.');
        err.code = data.code ?? null;
        err.fatal = Boolean(data.fatal);
        close(err);
      } else if (data.type === 'done') {
        const result = handlers.onDone?.();
        if (result?.error) close(result.error);
        else close(null, result?.value);
      } else {
        handlers.onEvent?.(data);
      }
    }

    signal?.addEventListener('abort', onAbort, { once: true });
    window.addEventListener('message', receive);
    const probe = setInterval(() => send('ping'), 400);
    const missingExtension = location.protocol === 'https:'
      ? 'Chưa kết nối tiện ích. Hãy tải bản mới bằng nút Tải tiện ích Chrome, giải nén ZIP rồi nạp lại tiện ích tại chrome://extensions.'
      : 'Tab này chưa kết nối với tiện ích phiên bản mới. Mở công cụ trong Chrome đang đăng nhập TOEIC, bấm Tải lại trên tiện ích tại chrome://extensions rồi thử lại.';
    timer = setTimeout(() => close(missingExtension), 5000);
    send('ping');
  });
}

function captureChromeTab(url, progress, signal) {
  const files = new Map();
  const missing = new Map();
  let frames;
  return runExtensionAction('capture', { url }, {
    onEvent(data) {
      if (data.type === 'status') progress?.(data.message);
      else if (data.type === 'pages') frames = { title: data.title, fragments: data.fragments };
      else if (data.type === 'media') files.set(data.reference, data);
      else if (data.type === 'missing-media') missing.set(data.reference, data);
    },
    onDone() {
      return frames ? { value: { ...frames, files, missing } } : { error: 'Tiện ích chưa gửi câu hỏi. Hãy thử lại.' };
    },
  }, { timeoutMs: 210_000, signal });
}

export function scanChromeToeicCatalog(progress, signal) {
  let catalog;
  return runExtensionAction('scan-catalog', { payload: {} }, {
    onEvent(data) {
      if (data.type === 'status') progress?.(data.message);
      else if (data.type === 'catalog') catalog = { user: data.user, categories: data.categories, exams: data.exams };
    },
    onDone() {
      return catalog ? { value: catalog } : { error: 'Tiện ích chưa trả về danh sách đề. Hãy thử lại.' };
    },
  }, { timeoutMs: 60_000, signal, requireCapability: 'scan-catalog' });
}

export function prepareChromeToeicReview(payload, progress, signal) {
  let prepared;
  const waitSeconds = Math.max(0, Math.min(60, Number(payload?.waitSeconds ?? 5) || 0));
  return runExtensionAction('prepare-review', { payload }, {
    onEvent(data) {
      if (data.type === 'status') progress?.(data.message);
      else if (data.type === 'prepared') prepared = { reviewUrl: data.reviewUrl, sessionId: data.sessionId, reused: Boolean(data.reused) };
    },
    onDone() {
      return prepared ? { value: prepared } : { error: 'Tiện ích chưa trả về link xem lại. Hãy thử lại.' };
    },
  }, { timeoutMs: (waitSeconds + 45) * 1000, signal, requireCapability: 'prepare-review' });
}

export async function readChromeReview(url, progress, signal) {
  const { title, fragments, files, missing } = await captureChromeTab(url, progress, signal);
  if (signal?.aborted) throw createAbortError();
  progress?.('Đang ghép câu hỏi, đáp án và hình ảnh…');
  const exam = await parseCapture({ title, fragments }, signal);
  return attachMedia(exam, files, missing);
}

async function parseCapture(capture, signal) {
  if (location.protocol === 'https:') {
    const { parseToeicCapture } = await import('./vendor/toeic-capture.mjs?v=3a5ab28039');
    return parseToeicCapture(capture);
  }
  const response = await fetch('/api/toeic-capture', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(capture), signal,
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error);
  return value.exam;
}

function attachMedia(exam, files, missing) {
  const missingImages = new Map();
  for (const entry of [...exam.groups, ...exam.questions]) {
    entry.images = entry.images.flatMap((reference) => {
      const image = files.get(reference);
      if (!image) {
        missingImages.set(reference, missing.get(reference));
        return [];
      }
      return image.path;
    });
    entry.audio = entry.audio.flatMap((reference) => files.get(reference)?.path ?? []);
  }
  const imageIssues = [...new Set([...missingImages.values()].filter(Boolean).map(({ host, issue }) => host ? `${host} · ${issue}` : issue))];
  return { kind: 'review', exam: { ...exam, format: 'toeic' }, missingImages: missingImages.size, imageIssues,
    media: [...files.values()].map(({ path, mime, data }) => ({ path, type: mime, data })) };
}
