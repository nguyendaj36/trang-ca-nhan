import { attachedPaths, examToCsv, normalizeExam } from './exam.mjs';
import { renderReview } from './exam-viewer.mjs';

const manifest = 'review.json';

export function examFolderName(input) {
  const name = input.trim().normalize('NFC');
  const reserved = /^(?:CON|PRN|AUX|NUL|COM[0-9¹²³]|LPT[0-9¹²³])(?:\s*\.|$)/iu;
  if (!name || name.length > 100 || /[<>:"/\\|?*\u0000-\u001f]|[. ]$/u.test(name) || reserved.test(name)) {
    throw new Error('Chọn tên từ 1 đến 100 ký tự, dùng được làm tên thư mục trên Windows.');
  }
  return name;
}

function selectedFiles(files) {
  return new Map([...files].map((file) => [file.webkitRelativePath.split('/').slice(1).join('/') || file.name, file]));
}

function bundleExam(input, getFile = () => undefined) {
  const exam = normalizeExam(input);
  const media = new Map();
  for (const path of attachedPaths(exam)) {
    const file = getFile(path);
    if (!file?.size) throw new Error(`Thiếu tệp ${path}. Hãy chọn cả thư mục của đề.`);
    media.set(path, file);
  }
  return { exam, media };
}

export async function readExamFolder(files) {
  const contents = selectedFiles(files);
  const file = contents.get(manifest);
  if (!file) throw new Error('Chọn thư mục đề có tệp review.json ở ngay bên trong.');
  return bundleExam(JSON.parse(await file.text()), (path) => contents.get(path));
}

export async function readExamLibrary(files) {
  const contents = selectedFiles(files);
  const entries = [];
  const issues = [];
  for (const [path, file] of contents) {
    const prefix = path === manifest ? '' : path.endsWith(`/${manifest}`) ? path.slice(0, -manifest.length) : null;
    if (prefix === null) continue;
    const folder = prefix.slice(0, -1);
    try {
      const bundle = bundleExam(JSON.parse(await file.text()), (asset) => contents.get(prefix + asset));
      entries.push({ folder, bundle });
    } catch (error) {
      const detail = error instanceof SyntaxError ? 'Tệp review.json không đọc được.' : error.message;
      issues.push(folder ? `${folder} · ${detail}` : detail);
    }
  }
  entries.sort((a, b) => a.bundle.exam.title.localeCompare(b.bundle.exam.title, 'vi', { numeric: true })
    || a.folder.localeCompare(b.folder, 'vi', { numeric: true }));
  return { name: files[0]?.webkitRelativePath?.split('/')[0] || '', entries, issues };
}

export async function readExamJson(file) {
  return bundleExam(JSON.parse(await file.text()));
}

function offlineViewer(exam) {
  const groups = new Map(exam.groups.map((group) => [group.id, { ...group, numbers: [] }]));
  const ordered = new Set();
  const questions = exam.questions.map((question) => {
    const groupId = question.group_id ?? ({});
    if (!groups.has(groupId)) groups.set(groupId, { part: question.part, images: [], audio: [], numbers: [] });
    const group = groups.get(groupId);
    group.numbers.push(question.id);
    ordered.add(group);
    return { ...question, displayNumber: question.number, number: question.id };
  });
  return renderReview({ ...exam, questions, groups: [...ordered] });
}

async function write(directory, name, data, created) {
  const handle = await directory.getFileHandle(name, { create: true });
  created.push([directory, name]);
  const writer = await handle.createWritable();
  try {
    await writer.write(data);
    await writer.close();
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}

async function writeNewFolder(parent, { name, media, documents }) {
  for await (const key of parent.keys()) {
    if (key.normalize('NFC').toLowerCase() === name.toLowerCase()) throw new Error('Nơi lưu đã có tệp hoặc thư mục mang tên này. Hãy chọn tên khác.');
  }
  const folder = await parent.getDirectoryHandle(name, { create: true });
  for await (const _ of folder.keys()) throw new Error('Thư mục tên này đã có dữ liệu. Hãy chọn tên khác.');

  const created = [[parent, name]];
  try {
    if (media.size) {
      const attachments = await folder.getDirectoryHandle('media', { create: true });
      created.push([folder, 'media']);
      for (const [path, file] of media) await write(attachments, path.slice('media/'.length), file, created);
    }
    for (const [path, content] of documents) await write(folder, path, content, created);
  } catch (error) {
    for (const [directory, entry] of created.reverse()) await directory.removeEntry(entry).catch(() => {});
    throw error;
  }
}

export function prepareExamFolder(input, bundle) {
  if (typeof input !== 'string') throw new Error('Hãy nhập tên đề khi lưu.');
  const name = examFolderName(input);
  const exam = normalizeExam({ ...bundle.exam, title: name });
  const media = new Map([...attachedPaths(exam)].map((path) => {
    const file = bundle.media.get(path);
    if (!file?.size) throw new Error(`Không lưu được đề vì thiếu ${path}.`);
    return [path, file];
  }));
  const documents = [
    ['review.csv', examToCsv(exam)],
    ['index.html', offlineViewer(exam)],
    [manifest, `${JSON.stringify(exam, null, 2)}\n`],
  ];
  return { name, media, documents };
}

export async function saveExamFolder(parent, input, bundle, locks = globalThis.navigator?.locks) {
  const folder = prepareExamFolder(input, bundle);
  const save = () => writeNewFolder(parent, folder);
  if (locks) await locks.request('english-exam-folder-write', save);
  else await save();
  return folder.name;
}
