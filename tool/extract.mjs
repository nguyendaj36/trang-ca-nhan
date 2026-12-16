const ignored = 'nav, header, footer, aside, [role="navigation"], [hidden], [aria-hidden="true"], script, style, template, noscript, button';
const questionBlocks = '[data-question], p, li, td, th, label, fieldset, div';
const placeholderOption = /^(?:[-–—_]+|(?:please )?(?:select|choose)(?: an? (?:option|answer))?(?:[.…]+)?)$/i;

const clean = (value = '') => value.replace(/\s+/g, ' ').trim();

function questionText(element, blanks = new Map()) {
  const parts = [];
  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent);
    } else if (node.nodeType === Node.ELEMENT_NODE && !node.matches(ignored)) {
      if (blanks.has(node)) {
        parts.push(` [${blanks.get(node)}] `);
      } else if (node.matches('label, p, div, li, br')) {
        parts.push(' ');
        node.childNodes.forEach(visit);
        parts.push(' ');
      } else if (!node.matches('select, input, textarea')) {
        node.childNodes.forEach(visit);
      }
    }
  }
  visit(element);
  return clean(parts.join('')).replace(/\s+([.,!?;:])/g, '$1');
}

function selectBlank(select) {
  const options = Array.from(select.options).filter((option) =>
    option.value && !option.closest('[disabled], [hidden]') && !placeholderOption.test(clean(option.text)));
  const choices = [...new Set(options.map((option) => clean(option.text)).filter(Boolean))];
  if (choices.length < 2) return null;
  const marked = options.filter((option) => option.dataset.correct === 'true');
  const answer = marked.length === 1 ? clean(marked[0].text) : clean(select.dataset.answer);
  return { choices, answer: choices.includes(answer) ? answer : null };
}

function radioQuestion(fieldset) {
  const legend = Array.from(fieldset.children).find((child) => child.tagName === 'LEGEND');
  const prompt = legend && questionText(legend);
  if (!prompt) return null;
  const radios = [...fieldset.querySelectorAll('input[type="radio"]')].filter((radio) =>
    radio.closest('fieldset') === fieldset && !radio.closest(`${ignored}, [disabled]`));
  if (radios.length < 2 || new Set(radios.map((radio) => radio.name)).size !== 1 || !radios[0].name) return null;
  const labels = new Map(Array.from(fieldset.querySelectorAll('label[for]'), (label) => [label.htmlFor, label]));
  const choices = radios.map((radio) => {
    const label = radio.closest('label') ?? labels.get(radio.id);
    return label ? questionText(label) : '';
  });
  if (choices.some((choice) => !choice) || new Set(choices).size !== choices.length) return null;
  const marked = radios.filter((radio) => radio.dataset.correct === 'true');
  const answer = marked.length === 1 ? choices[radios.indexOf(marked[0])] : null;
  return { type: 'multiple_choice', prompt, blanks: [{ choices, answer }] };
}

export function extractExercises(html, sourceUrl = null) {
  // Template content stays inert. Only extracted text is used by the interface.
  const template = document.createElement('template');
  template.innerHTML = html;
  const page = template.content;
  const groups = new Map();

  for (const fieldset of page.querySelectorAll('fieldset')) {
    if (fieldset.closest(ignored)) continue;
    const question = radioQuestion(fieldset);
    if (question) groups.set(fieldset, question);
  }

  const controlSelector = 'select:not([multiple]), input[data-answer]:is(:not([type]), [type="text"]), [data-question] input[type="text"]';
  for (const control of page.querySelectorAll(controlSelector)) {
    if (control.closest(`${ignored}, [disabled]`)) continue;
    const blank = control.tagName === 'SELECT'
      ? selectBlank(control)
      : { choices: [], answer: clean(control.dataset.answer) || null };
    if (!blank) continue;

    let group = control.parentElement?.closest(questionBlocks);
    while (group && !questionText(group)) group = group.parentElement?.closest(questionBlocks);
    if (!group || groups.get(group)?.type === 'multiple_choice') continue;
    if (!groups.has(group)) groups.set(group, new Map());
    groups.get(group).set(control, blank);
  }

  const questions = [...groups].sort(([left], [right]) =>
    left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)
    .map(([group, question], index) => {
      if (question.type === 'multiple_choice') return { id: index + 1, ...question };
      const markers = new Map([...question.keys()].map((control, index) => [control, index + 1]));
      return {
        id: index + 1,
        type: 'fill_in_the_blank',
        prompt: questionText(group, markers),
        blanks: [...question.values()],
      };
    });

  const title = clean(page.querySelector('title')?.textContent) || clean(page.querySelector('h1')?.textContent) || 'Bài tập tiếng Anh';
  const hostname = sourceUrl && new URL(sourceUrl).hostname;
  const grammarQuizzes = hostname === 'grammar-quizzes.com' || hostname === 'www.grammar-quizzes.com';
  return {
    source_url: sourceUrl,
    source_title: title,
    source_author: grammarQuizzes ? 'Julie Sevastopoulos' : null,
    license_url: grammarQuizzes ? 'https://creativecommons.org/licenses/by-nc-sa/4.0/' : null,
    questions,
  };
}

const reviewAnswer = /^(?:đáp án (?:chính xác|đúng)|correct answer)\s*[:：]\s*\(?([A-D])\)?(?:\s|[.!:]|$)/iu;
const reviewNumber = /^(?:câu(?: hỏi)?|question)\s+(\d+)(?:\s*[:.)]\s*|\s*$)(.*)$/iu;
const transcriptNumber = /^number\s+(\d+)\s*[:.)]?$/i;
const reviewOption = /^(?:\(([A-D])\)|([A-D])[.)])\s*(.*)$/i;
const correctBadge = /\s*đáp án đúng\s*$/iu;
const selectedBadge = /\s*(?:bạn đã chọn|câu trả lời của bạn)\s*$/iu;
const answerLetters = 'ABCD';

function readReviewChoices(lines, start) {
  const choices = [];
  const marked = [];
  let end = start;
  for (const letter of answerLetters) {
    const match = lines[end]?.match(reviewOption);
    if (!match || (match[1] ?? match[2]).toUpperCase() !== letter) break;
    const option = match[3].replace(selectedBadge, '');
    const inlineCorrect = correctBadge.test(option);
    choices.push(option.replace(correctBadge, '').trim());
    end++;
    let markedCorrect = inlineCorrect;
    while (/^(?:đáp án đúng|bạn đã chọn|câu trả lời của bạn)$/iu.test(lines[end] ?? '')) {
      markedCorrect ||= correctBadge.test(lines[end]);
      end++;
    }
    if (markedCorrect) marked.push(letter);
  }
  return { choices, marked, end };
}

function completeReviewChoices(choices, letter) {
  return choices.length >= 3 && Boolean(choices[answerLetters.indexOf(letter)]) && choices.every(Boolean);
}

function reviewPrompt(lines) {
  return lines.filter((line) => !/^(?:🚩|Phát|Tốc độ phát|[\uFFFC\uFE0F]+)$/iu.test(line)).join(' ');
}

function reviewKey(lines, index) {
  const line = lines[index];
  return (line.match(reviewAnswer) ?? `${line} ${lines[index + 1] ?? ''}`.match(reviewAnswer))?.[1].toUpperCase();
}

function findReviewOptions(lines, start, end = lines.length) {
  for (let index = start; index < end; index++) {
    const option = lines[index].match(reviewOption);
    if ((option?.[1] ?? option?.[2])?.toUpperCase() === 'A') return index;
  }
  return -1;
}

function formatReviewQuestion(number, prompt, options, letter) {
  if (!completeReviewChoices(options, letter)) return null;
  const choices = options.map((option, position) => `(${answerLetters[position]}) ${option}`);
  return {
    type: 'multiple_choice',
    prompt: prompt || null,
    source_number: number ? Number(number) : null,
    blanks: [{ choices, answer: choices[answerLetters.indexOf(letter)] }],
  };
}

function readNumberedReview(lines, heading) {
  const keyIndex = lines.findIndex((line, index) => reviewKey(lines, index));
  const optionStart = findReviewOptions(lines, 0, keyIndex < 0 ? lines.length : keyIndex);
  const original = readReviewChoices(lines, optionStart);
  const key = keyIndex >= 0 ? reviewKey(lines, keyIndex) : null;
  const letter = key ?? (original.marked.length === 1 ? original.marked[0] : null);
  if (!letter) return null;

  let options = original.choices;
  let prompt = reviewPrompt([heading[2], ...lines.slice(0, Math.max(0, optionStart))].filter(Boolean));
  const transcript = lines.findIndex((line, index) => index > keyIndex && transcriptNumber.test(line));
  if (transcript >= 0) {
    const optionIndex = findReviewOptions(lines, transcript + 1);
    if (optionIndex >= 0) {
      const detailed = readReviewChoices(lines, optionIndex).choices;
      if (completeReviewChoices(detailed, letter)) {
        options = detailed;
        prompt ||= reviewPrompt(lines.slice(transcript + 1, optionIndex));
      }
    }
  }
  return formatReviewQuestion(heading[1], prompt, options, letter);
}

function readLabeledReview(lines) {
  const questions = [];
  let nextUnread = 0;

  for (const [index, line] of lines.entries()) {
    const letter = reviewKey(lines, index);
    if (!letter) continue;
    const before = lines.slice(nextUnread, index);
    let start = before.length;
    while (start > 0 && (reviewOption.test(before[start - 1]) || /^(?:đáp án đúng|bạn đã chọn)$/iu.test(before[start - 1]))) start--;
    const previous = readReviewChoices(before, start);

    let after = index + (reviewAnswer.test(line) ? 1 : 2);
    if (/^(?:giải thích|transcript|lời thoại)\s*:?$/iu.test(lines[after] ?? '')) after++;
    const transcriptHeading = lines[after]?.match(transcriptNumber);
    if (transcriptHeading) after++;
    const following = readReviewChoices(lines, after);
    const hasTranscript = completeReviewChoices(following.choices, letter);
    nextUnread = hasTranscript ? following.end : index + 1;
    const options = hasTranscript ? following.choices : previous.end === before.length ? previous.choices : [];
    const question = formatReviewQuestion(transcriptHeading?.[1], '', options, letter);
    if (question) questions.push(question);
  }
  return questions;
}

export function extractReviewText(text) {
  const lines = text.normalize('NFC').split(/\r\n?|\n|\u2028|\u2029/).map(clean).filter(Boolean);
  const headings = [];
  for (const [index, line] of lines.entries()) {
    const heading = line.match(reviewNumber);
    if (heading) headings.push({ index, heading });
  }
  const questions = headings.length
    ? [...readLabeledReview(lines.slice(0, headings[0].index)), ...headings.map(({ index, heading }, position) =>
      readNumberedReview(lines.slice(index + 1, headings[position + 1]?.index), heading)).filter(Boolean)]
    : readLabeledReview(lines);

  return {
    source_url: null,
    source_title: 'Nội dung xem lại đã dán',
    source_author: null,
    license_url: null,
    questions: questions.map((question, index) => ({ id: index + 1, ...question })),
  };
}

export function exercisesToCsv(data) {
  const header = ['id', 'type', 'prompt', 'choices', 'answers', 'source_title', 'source_url', 'source_author', 'license_url', 'source_number'];
  const rows = data.questions.map((question) => [
    question.id,
    question.type,
    question.prompt,
    JSON.stringify(question.blanks.map((blank) => blank.choices)),
    JSON.stringify(question.blanks.map((blank) => blank.answer)),
    data.source_title,
    data.source_url,
    data.source_author,
    data.license_url,
    question.source_number,
  ]);
  return csvFromRows([header, ...rows]);
}

export function csvFromRows(rows) {
  function csvCell(value) {
    const text = String(value ?? '');
    const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
