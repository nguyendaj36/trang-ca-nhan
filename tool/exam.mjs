import { csvFromRows } from './extract.mjs?v=3a5ab28039';

const text = (value) => typeof value === 'string' ? value.trim() : '';
const number = (value, fallback) => Number.isSafeInteger(value) && value > 0 ? value : fallback;

export function mediaPaths(value, kind) {
  const extension = kind === 'images' ? /\.(?:webp|png|jpe?g|gif|avif)$/i : /\.(?:aac|mp3|m4a|ogg|opus|wav|webm)$/i;
  if (value == null) return [];
  if (!Array.isArray(value) || value.some((path) => typeof path !== 'string' || !/^media\/[\p{L}\p{N}._ -]+$/u.test(path) || !extension.test(path))) {
    throw new Error('Đề chứa đường dẫn tệp đính kèm không hợp lệ.');
  }
  return [...new Set(value)];
}

function attachmentFields(item) {
  return {
    images: mediaPaths(item.images, 'images'), audio: mediaPaths(item.audio, 'audio'),
    audio_player_present: item.audio_player_present === true,
    explanation: text(item.explanation) || null,
  };
}

export function normalizeExam(input) {
  if (!Array.isArray(input?.questions) || !input.questions.length) throw new Error('Đề chưa có câu hỏi.');
  const groups = (input.groups ?? []).map((item) => ({
    id: text(item.id), part: number(item.part, 1), passage: text(item.passage) || null, ...attachmentFields(item),
  }));
  const groupMap = new Map(groups.map((item) => [item.id, item]));
  if (groups.some((item) => !item.id) || groupMap.size !== groups.length) throw new Error('Đề có nhóm câu hỏi trùng hoặc thiếu mã.');

  const questions = input.questions.map((item, index) => {
    const questionNumber = number(item.number ?? item.source_number ?? item.id, index + 1);
    const groupId = text(item.group_id) || null;
    const part = number(item.part, 1);
    if (groupId && groupMap.get(groupId)?.part !== part) throw new Error(`Câu ${questionNumber} thiếu nhóm câu tương ứng.`);
    let blanks = item.blanks;
    if (!Array.isArray(blanks) && Array.isArray(item.choices)) {
      const choices = item.choices.map(({ letter, text: option }) => `(${letter})${option ? ` ${option}` : ''}`);
      const answerIndex = item.choices.findIndex(({ letter }) => letter === item.answer);
      blanks = [{ choices, answer: choices[answerIndex] }];
    }
    if (!Array.isArray(blanks) || !blanks.length) throw new Error(`Câu ${questionNumber} thiếu ô trả lời.`);
    return {
      id: index + 1, number: questionNumber, group_id: groupId, part,
      type: item.type === 'fill_in_the_blank' || blanks.length > 1 ? 'fill_in_the_blank' : 'multiple_choice',
      prompt: text(item.prompt) || null, ...attachmentFields(item),
      blanks: blanks.map((blank) => {
        if (!Array.isArray(blank?.choices)) throw new Error(`Câu ${questionNumber} có lựa chọn không hợp lệ.`);
        const choices = [...new Set(blank.choices.map(text).filter(Boolean))];
        const key = text(blank.answer);
        return { choices, answer: key && (!choices.length || choices.includes(key)) ? key : null };
      }),
    };
  });

  return {
    version: 1, title: text(input.title) || text(input.source_title) || 'Đề tiếng Anh',
    format: input.format === 'toeic' || groups.some(({ id }) => /^p[1-7]-\d+(?:-\d+)?$/.test(id)) ? 'toeic' : null,
    source_title: text(input.source_title) || null, source_url: text(input.source_url) || null,
    source_author: text(input.source_author) || null, license_url: text(input.license_url) || null,
    parts: [...new Set(questions.map((item) => item.part))], groups, questions,
  };
}

export function questionBlocks(questions) {
  const blocks = new Map();
  for (const question of questions) {
    const key = question.group_id ?? question.id;
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(question);
  }
  return [...blocks.values()];
}

// Some imports wrap an entire standalone Part in an empty layout group.
// Shared recordings, texts and graphics must still travel with their questions.
export function mockQuestions(exam) {
  if (exam.format !== 'toeic') return exam.questions;
  const wrappers = new Set(exam.groups.filter((group) => [1, 2, 5].includes(group.part)
    && !group.audio.length && !group.images.length && !group.passage && !group.explanation && !group.audio_player_present)
    .map(({ id }) => id));
  for (const members of questionBlocks(exam.questions)) {
    const paths = members.flatMap(({ audio }) => audio);
    if (new Set(paths).size < paths.length) wrappers.delete(members[0].group_id);
  }
  return exam.questions.map((item) => wrappers.has(item.group_id) ? { ...item, group_id: null } : item);
}

export function listeningAvailability(exam, media) {
  if (exam.format !== 'toeic') return { total: 0, missing: 0 };
  const units = listeningUnits(exam, exam.questions, media);
  return { total: units.length, missing: units.filter(({ ready }) => !ready).length };
}

export function listeningUnits(exam, questions, media) {
  const groups = new Map(exam.groups.map((group) => [group.id, group]));
  const units = [];
  for (const members of questionBlocks(questions)) {
    const first = members[0];
    const group = groups.get(first.group_id);
    const shared = group?.audio ?? [];
    const paths = [...new Set([...shared, ...members.flatMap(({ audio }) => audio)])];
    const expectsAudio = exam.format === 'toeic' ? first.part <= 4
      : paths.length || group?.audio_player_present || members.some((item) => item.audio_player_present);
    if (!expectsAudio) continue;
    const ready = (shared.length > 0 || (!group?.audio_player_present && members.every(({ audio }) => audio.length > 0)))
      && paths.every((path) => media.has(path));
    units.push({ members, paths, ready });
  }
  return units;
}

export function attachedPaths(exam) {
  return new Set([...exam.groups, ...exam.questions].flatMap((item) => [...item.images, ...item.audio]));
}

export function examToCsv(exam) {
  const groups = new Map(exam.groups.map((group) => [group.id, group]));
  const asJson = JSON.stringify;
  return csvFromRows([
    ['number', 'part', 'group_id', 'prompt', 'choices', 'answers', 'explanation', 'images', 'audio', 'group_passage', 'group_explanation', 'group_images', 'group_audio', 'source_title', 'source_url', 'source_author', 'license_url'],
    ...exam.questions.map((question) => {
      const group = groups.get(question.group_id);
      return [question.number, question.part, question.group_id, question.prompt,
        asJson(question.blanks.map((blank) => blank.choices)), asJson(question.blanks.map((blank) => blank.answer)),
        question.explanation, asJson(question.images), asJson(question.audio), group?.passage, group?.explanation,
        asJson(group?.images ?? []), asJson(group?.audio ?? []), exam.source_title, exam.source_url, exam.source_author, exam.license_url];
    }),
  ]);
}

export function orderQuestions(exam, shuffle, random = Math.random) {
  if (!shuffle) return exam.questions.slice();
  return exam.parts.flatMap((part) => {
    const units = questionBlocks(exam.questions.filter((question) => question.part === part));
    const original = units.slice();
    for (let index = units.length - 1; index > 0; index--) {
      const position = Math.floor(random() * (index + 1));
      [units[index], units[position]] = [units[position], units[index]];
    }
    if (units.length > 1 && units.every((unit, index) => unit === original[index])) {
      [units[0], units[1]] = [units[1], units[0]];
    }
    return units.flat();
  });
}

export function parseMinutes(value) {
  const minutes = Number(value);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 600) throw new Error('Hãy nhập thời gian từ 1 đến 600 phút.');
  return minutes;
}

export function answered(question, values) {
  return question.blanks.every((_, index) => Boolean(text(values?.[index])));
}

function normalizedAnswer(value) {
  return text(value).normalize('NFKC').replace(/\s+/g, ' ').toLowerCase();
}

export function scoreAttempt(questions, answers) {
  const counts = { correct: 0, wrong: 0, blank: 0, ungraded: 0, answered: 0 };
  const states = new Map();
  for (const question of questions) {
    const values = answers.get(question.id);
    const complete = answered(question, values);
    if (complete) counts.answered++;
    let state = 'ungraded';
    if (question.blanks.every((blank) => blank.answer !== null)) {
      if (!complete) state = 'blank';
      else state = question.blanks.every((blank, index) => blank.choices.length
        ? values[index] === blank.answer
        : normalizedAnswer(values[index]) === normalizedAnswer(blank.answer)) ? 'correct' : 'wrong';
    }
    counts[state]++;
    states.set(question.id, state);
  }
  return { ...counts, states };
}

export function remainingSeconds(deadline, now = Date.now()) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
