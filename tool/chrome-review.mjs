const origin = window.location.origin;

function captureChromeTab(url, progress) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const files = new Map();
    const missing = new Map();
    let frames;
    let ready = false;
    let timer;
    const send = (type) => window.postMessage({ channel: 'english-tool-page-v2', type, id, ...(type === 'capture' ? { url } : {}) }, origin);
    const close = (error) => {
      clearTimeout(timer);
      clearInterval(probe);
      window.removeEventListener('message', receive);
      if (error) {
        if (ready) send('cancel');
        reject(new Error(error));
      }
      else resolve({ ...frames, files, missing });
    };
    function receive(event) {
      const { data } = event;
      if (event.source !== window || event.origin !== origin || data?.channel !== 'english-tool-chrome-v2' || data.id !== id) return;
      if (data.type === 'ready' && !ready) {
        ready = true;
        clearTimeout(timer);
        clearInterval(probe);
        timer = setTimeout(() => close('Tiện ích chưa đọc xong tab. Hãy kiểm tra trang TOEIC và thử lại.'), 210_000);
        send('capture');
      } else if (data.type === 'status') progress(data.message);
      else if (data.type === 'pages') frames = { title: data.title, fragments: data.fragments };
      else if (data.type === 'media') files.set(data.reference, data);
      else if (data.type === 'missing-media') missing.set(data.reference, data);
      else if (data.type === 'error' || data.type === 'closed') close(data.message ?? 'Kết nối với tab Chrome bị gián đoạn. Hãy thử lại.');
      else if (data.type === 'done') close(frames ? null : 'Tiện ích chưa gửi câu hỏi. Hãy thử lại.');
    }
    window.addEventListener('message', receive);
    const probe = setInterval(() => send('ping'), 400);
    const missingExtension = location.protocol === 'https:'
      ? 'Chưa kết nối tiện ích. Hãy tải bản mới bằng nút Tải tiện ích Chrome, giải nén ZIP rồi nạp lại tiện ích tại chrome://extensions.'
      : 'Tab này chưa kết nối với tiện ích phiên bản mới. Mở công cụ trong Chrome đang có đề TOEIC, bấm Tải lại trên tiện ích tại chrome://extensions rồi thử lại.';
    timer = setTimeout(() => close(missingExtension), 5000);
    send('ping');
  });
}

export async function readChromeReview(url, progress) {
  const { title, fragments, files, missing } = await captureChromeTab(url, progress);
  progress('Đang ghép câu hỏi, đáp án và hình ảnh…');
  const exam = await parseCapture({ title, fragments });
  return attachMedia(exam, files, missing);
}

async function parseCapture(capture) {
  if (location.protocol === 'https:') {
    const { parseToeicCapture } = await import('./vendor/toeic-capture.mjs');
    return parseToeicCapture(capture);
  }
  const response = await fetch('/api/toeic-capture', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(capture),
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
