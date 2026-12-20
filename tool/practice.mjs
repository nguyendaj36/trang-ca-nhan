import { answered, listeningAvailability, orderQuestions, parseMinutes, questionBlocks, remainingSeconds, scoreAttempt } from './exam.mjs';
import { readExamLibrary, readExamJson } from './exam-storage.mjs';

const find = (id) => document.getElementById(id);
const stateLabels = { correct: 'Đúng', wrong: 'Sai', blank: 'Bỏ trống', ungraded: 'Chưa có đáp án', answered: 'Đã trả lời' };
const toeicParts = ['Mô tả hình ảnh', 'Hỏi đáp', 'Hội thoại', 'Bài nói', 'Hoàn thành câu', 'Hoàn thành đoạn văn', 'Đọc hiểu'];

function element(tag, content = '', className = '') {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}

export function createPractice() {
  const setup = find('practice-setup');
  const board = find('practice-board');
  const feedback = find('setup-feedback');
  const libraryPanel = find('exam-library');
  const librarySelect = find('library-exam');
  const libraryStatus = find('library-status');
  const partNav = find('part-nav');
  const questionNav = find('question-nav');
  const context = find('group-context');
  const card = find('active-question');
  const unit = find('test-unit');
  const activePart = find('active-part');
  const activeUnit = find('active-unit');
  const startButton = find('start-button');
  const partPicker = find('part-picker');
  const allParts = find('all-parts');
  const partOptions = find('part-options');
  const selectionSummary = find('selection-summary');
  const openButtons = [find('open-exam'), find('open-json')];
  const finishButton = find('finish-test');
  const timerView = find('remaining');
  const grade = find('grade-feedback');
  const retry = find('retry-test');
  const previous = find('previous-question');
  const next = find('next-question');
  const mediaUrls = new Map();
  let selected;
  let library = [];
  let attempt;
  let ticker;
  let busy = false;
  let displayedUnit;

  function chosenParts() {
    return [...partOptions.querySelectorAll('input:checked')].map((input) => Number(input.value));
  }

  function updateSelection() {
    const parts = chosenParts();
    const total = partOptions.childElementCount;
    allParts.checked = total > 0 && parts.length === total;
    allParts.indeterminate = parts.length > 0 && parts.length < total;
    startButton.disabled = busy || !parts.length;
    if (parts.length) {
      const count = selected.exam.questions.filter(({ part }) => parts.includes(part)).length;
      selectionSummary.textContent = `Đã chọn ${parts.length}/${total} Part · ${count} câu.`;
    } else {
      selectionSummary.textContent = selected ? 'Chọn ít nhất một Part để bắt đầu.' : '';
    }
  }

  allParts.addEventListener('change', () => {
    for (const input of partOptions.querySelectorAll('input')) input.checked = allParts.checked;
    updateSelection();
  });
  partOptions.addEventListener('change', updateSelection);

  function select(bundle) {
    for (const url of mediaUrls.values()) URL.revokeObjectURL(url);
    mediaUrls.clear();
    selected = bundle;
    partOptions.replaceChildren();
    for (const part of bundle?.exam.parts ?? []) {
      const label = element('label', '', 'checkbox');
      const input = element('input');
      input.type = 'checkbox';
      input.value = String(part);
      input.checked = true;
      label.append(input, `Part ${part}`);
      partOptions.append(label);
    }
    partPicker.hidden = !bundle;
    updateSelection();
    if (!bundle) {
      feedback.textContent = '';
      feedback.classList.remove('error');
      return;
    }
    const { exam, media } = bundle;
    const { total, missing } = listeningAvailability(exam, media);
    const readyAudio = total ? ` · ${total - missing}/${total} mục Listening có âm thanh` : '';
    feedback.textContent = `${exam.title} · ${exam.questions.length} câu · ${exam.parts.length} Part${readyAudio}.`
      + (missing ? ' Hãy lấy lại đề từ link gốc để bổ sung âm thanh.' : '');
    feedback.classList.remove('error');
  }

  async function load(input, message, action) {
    const files = [...input.files];
    input.value = '';
    if (!files.length || busy) return;
    busy = true;
    startButton.disabled = true;
    partPicker.disabled = true;
    librarySelect.disabled = true;
    openButtons.forEach((button) => { button.disabled = true; });
    feedback.textContent = message;
    feedback.toggleAttribute('data-loading', true);
    startButton.setAttribute('aria-busy', 'true');
    feedback.classList.remove('error');
    try {
      await action(files);
    } catch (error) {
      librarySelect.value = '';
      select(null);
      feedback.textContent = error instanceof SyntaxError ? 'Tệp JSON không đọc được. Hãy chọn lại đề.' : error.message;
      feedback.classList.add('error');
    } finally {
      busy = false;
      feedback.removeAttribute('data-loading');
      startButton.removeAttribute('aria-busy');
      partPicker.disabled = false;
      librarySelect.disabled = false;
      openButtons.forEach((button) => { button.disabled = false; });
      updateSelection();
    }
  }

  async function loadLibrary(files) {
    const { name, entries, issues } = await readExamLibrary(files);
    library = entries;
    libraryPanel.hidden = !entries.length;
    librarySelect.replaceChildren(new Option('Chọn một đề', ''));
    const repeatedTitles = new Set();
    const titles = new Set();
    for (const { bundle: { exam } } of entries) {
      if (titles.has(exam.title)) repeatedTitles.add(exam.title);
      titles.add(exam.title);
    }
    for (const [index, { folder, bundle: { exam } }] of entries.entries()) {
      const location = repeatedTitles.has(exam.title) ? ` · ${folder || name}` : '';
      librarySelect.add(new Option(`${exam.title} · ${exam.questions.length} câu${location}`, String(index)));
    }
    const skipped = issues.length ? ` · ${issues.length} đề chưa mở được` : '';
    libraryStatus.textContent = `${entries.length} đề trong “${name}”${skipped}.`;
    select(null);
    if (entries.length === 1) {
      librarySelect.value = '0';
      select(entries[0].bundle);
    } else if (!entries.length) {
      feedback.textContent = issues[0] ?? 'Thư mục này chưa có đề chứa tệp review.json.';
      feedback.classList.add('error');
    }
  }

  function urlFor(path) {
    if (!mediaUrls.has(path)) mediaUrls.set(path, URL.createObjectURL(selected.media.get(path)));
    return mediaUrls.get(path);
  }

  function appendMedia(container, item, label) {
    for (const path of item.audio) {
      const player = element('div', '', 'test-player');
      const audio = element('audio');
      const status = element('p', '', 'inline-feedback');
      status.setAttribute('role', 'status');
      audio.controls = true;
      audio.preload = 'metadata';
      audio.src = urlFor(path);
      audio.setAttribute('aria-label', label);
      function setAudioStatus(message, loading = false) {
        status.textContent = message;
        status.hidden = !message;
        status.toggleAttribute('data-loading', loading);
      }
      audio.addEventListener('play', () => {
        for (const other of board.querySelectorAll('audio')) if (other !== audio) other.pause();
      });
      audio.addEventListener('waiting', () => { if (!audio.paused) setAudioStatus('Đang tải âm thanh…', true); });
      for (const event of ['playing', 'canplay', 'pause']) audio.addEventListener(event, () => setAudioStatus(''));
      audio.addEventListener('error', () => setAudioStatus('Chrome không phát được tệp âm thanh này.'));
      status.hidden = true;
      player.append(audio, status);
      container.append(player);
    }
    for (const [index, path] of item.images.entries()) {
      const image = element('img');
      image.src = urlFor(path);
      image.alt = `${label}, hình ${index + 1}`;
      container.append(image);
    }
  }

  function updateProgress() {
    const complete = attempt.questions.filter((question) => answered(question, attempt.answers.get(question.id))).length;
    find('progress').textContent = `Đã trả lời ${complete}/${attempt.questions.length} câu`;
    for (const button of questionNav.children) {
      const question = attempt.questions[Number(button.dataset.position)];
      const state = attempt.score?.states.get(question.id) ?? (answered(question, attempt.answers.get(question.id)) ? 'answered' : '');
      button.dataset.state = state;
      button.setAttribute('aria-label', `Câu ${question.number}${state ? `, ${stateLabels[state]}` : ''}`);
    }
  }

  function go(position) {
    if (!attempt || position < 0 || position >= attempt.questions.length) return;
    attempt.position = position;
    render();
    const heading = card.querySelector('[data-current] h4');
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'nearest' });
  }

  function partButtons(question) {
    partNav.replaceChildren();
    partNav.hidden = attempt.parts.length < 2;
    const sections = selected.exam.format === 'toeic'
      ? [['Listening', attempt.parts.filter((part) => part <= 4)], ['Reading', attempt.parts.filter((part) => part > 4)]]
      : [['', attempt.parts]];
    for (const [title, parts] of sections) {
      if (!parts.length) continue;
      const section = element('div', '', 'test-section');
      if (title) section.append(element('span', title, 'test-section-label'));
      const controls = element('div', '', 'test-part-buttons');
      for (const part of parts) {
        const button = element('button', `Part ${part}`);
        if (part === question.part) button.setAttribute('aria-current', 'true');
        button.addEventListener('click', () => go(attempt.questions.findIndex((item) => item.part === part)));
        controls.append(button);
      }
      section.append(controls);
      partNav.append(section);
    }
    questionNav.replaceChildren();
    for (const [position, item] of attempt.questions.entries()) {
      if (item.part !== question.part) continue;
      const button = element('button', String(item.number));
      button.dataset.position = position;
      if (position === attempt.position) button.setAttribute('aria-current', 'true');
      button.addEventListener('click', () => go(position));
      questionNav.append(button);
    }
  }

  function renderContext(group, part, range, finished) {
    context.querySelectorAll('audio').forEach((audio) => audio.pause());
    context.replaceChildren();
    const listening = selected.exam.format === 'toeic' && part <= 4;
    const sharedAudio = listening && part >= 3;
    if (group) {
      appendMedia(context, group, `${listening ? 'Nghe' : 'Nội dung'} ${range.toLowerCase()}`);
      if (group.passage && (!listening || finished)) context.append(element('p', group.passage, 'test-rich'));
      if (finished && group.explanation) context.append(element('p', group.explanation, 'test-rich solution'));
    }
    if (sharedAudio && !group?.audio.length) context.append(element('p', 'Đề này thiếu đoạn nghe của nhóm.', 'missing-audio'));
    if (context.childElementCount) context.prepend(element('h4', sharedAudio ? 'Đoạn nghe dùng chung' : listening ? 'Nội dung nghe' : 'Bài đọc'));
    context.hidden = !context.childElementCount;
    unit.toggleAttribute('data-split', !listening && !context.hidden);
  }

  function changeAnswer(question, index, value) {
    if (attempt.score || !tick()) return;
    const values = attempt.answers.get(question.id) ?? [];
    values[index] = value;
    attempt.answers.set(question.id, values);
    updateProgress();
  }

  function renderBlank(question, blank, index, value, finished, audioOnly) {
    const area = element('fieldset', '', 'test-blank');
    area.append(element('legend', question.type === 'multiple_choice' ? 'Lựa chọn' : `Ô [${index + 1}]`));
    if (blank.choices.length) {
      for (const choice of blank.choices) {
        const label = element('label', '', 'answer-choice');
        const input = element('input');
        input.type = 'radio';
        input.name = `q-${question.id}-${index}`;
        input.checked = choice === value;
        input.disabled = finished;
        input.addEventListener('change', () => changeAnswer(question, index, choice));
        if (finished && choice === blank.answer) label.classList.add('correct-choice');
        const choiceLabel = audioOnly ? choice.match(/^\(([A-D])\)/u)?.[0] ?? choice : choice;
        label.append(input, element('span', choiceLabel));
        area.append(label);
      }
    } else {
      const input = element('input');
      input.type = 'text';
      input.setAttribute('aria-label', `Trả lời ô [${index + 1}]`);
      input.autocomplete = 'off';
      input.value = value ?? '';
      input.readOnly = finished;
      input.addEventListener('input', () => changeAnswer(question, index, input.value));
      area.append(input);
    }
    if (finished) area.append(element('p', `Đáp án đúng · ${blank.answer ?? 'Nguồn chưa có đáp án'}`, 'solution'));
    return area;
  }

  function render() {
    const question = attempt.questions[attempt.position];
    const finished = Boolean(attempt.score);
    const members = attempt.blocks.get(question.id);
    const group = attempt.groups.get(question.group_id);
    const range = members.length > 1 ? `Câu ${members.map(({ number }) => number).join(', ')}` : `Câu ${question.number}`;
    partButtons(question);
    const toeic = selected.exam.format === 'toeic';
    activePart.textContent = `Part ${question.part}${toeic ? ` · ${toeicParts[question.part - 1]}` : ''}`;
    activeUnit.textContent = range;
    const token = `${members[0].id}:${finished}`;
    if (displayedUnit !== token) {
      displayedUnit = token;
      renderContext(group, question.part, range, finished);
      card.querySelectorAll('audio').forEach((audio) => audio.pause());
      card.replaceChildren();
      for (const member of members) card.append(renderQuestion(member, group, toeic, finished));
    }
    for (const item of card.children) item.toggleAttribute('data-current', Number(item.dataset.question) === question.id);
    previous.disabled = attempt.positions.get(members[0].id) === 0;
    next.disabled = attempt.positions.get(members.at(-1).id) === attempt.questions.length - 1;
    updateProgress();
  }

  function renderQuestion(question, group, toeic, finished) {
    const item = element('article', '', 'test-question');
    item.dataset.question = question.id;
    const label = `Câu ${question.number}`;
    const heading = element('h4', label + (finished ? ` · ${stateLabels[attempt.score.states.get(question.id)]}` : ''));
    heading.tabIndex = -1;
    item.append(heading);
    const audioOnly = toeic && question.part <= 2 && !finished;
    const expectsAudio = (toeic && question.part <= 2) || question.audio_player_present;
    appendMedia(item, question, audioOnly ? `Nghe câu ${question.number}` : label);
    if (expectsAudio && !question.audio.length && !group?.audio.length) {
      item.append(element('p', 'Đề này thiếu tệp âm thanh của câu.', 'missing-audio'));
    }
    if (question.prompt && !audioOnly) item.append(element('p', question.prompt, 'test-rich'));
    const values = attempt.answers.get(question.id);
    question.blanks.forEach((blank, index) => item.append(renderBlank(question, blank, index, values?.[index], finished, audioOnly)));
    if (finished && question.explanation) item.append(element('p', question.explanation, 'test-rich solution'));
    return item;
  }

  function finish(expired) {
    if (!attempt || attempt.score) return;
    clearInterval(ticker);
    attempt.score = scoreAttempt(attempt.questions, attempt.answers);
    const { correct, wrong, blank, ungraded } = attempt.score;
    finishButton.hidden = true;
    retry.hidden = false;
    timerView.hidden = true;
    grade.hidden = false;
    grade.textContent = `${expired ? 'Hết giờ · ' : ''}Đúng ${correct}/${correct + wrong + blank} câu có đáp án · ${wrong} sai · ${attempt.questions.length - attempt.score.answered} chưa trả lời${ungraded ? ` · ${ungraded} câu chưa có đáp án để chấm` : ''}.`;
    if (selected.exam.format === 'toeic') {
      const sections = [['Listening', ({ part }) => part <= 4], ['Reading', ({ part }) => part > 4]];
      for (const [label, belongs] of sections) {
        const questions = attempt.questions.filter(belongs);
        if (!questions.length) continue;
        const correctCount = questions.filter(({ id }) => attempt.score.states.get(id) === 'correct').length;
        grade.append(element('span', `${label} ${correctCount}/${questions.length}`, 'test-section-score'));
      }
    }
    render();
  }

  function tick() {
    if (!attempt || attempt.score) return false;
    const seconds = remainingSeconds(attempt.deadline);
    const display = (value) => String(value).padStart(2, '0');
    timerView.textContent = `${display(Math.floor(seconds / 60))}:${display(seconds % 60)}`;
    if (seconds === 0) finish(true);
    return seconds > 0;
  }

  find('open-exam').addEventListener('click', () => find('exam-files').click());
  find('open-json').addEventListener('click', () => find('exam-json').click());
  find('exam-files').addEventListener('change', (event) => load(event.target, 'Đang đọc danh sách đề…', loadLibrary));
  find('exam-json').addEventListener('change', (event) => load(event.target, 'Đang đọc đề…', async ([file]) => {
    const bundle = await readExamJson(file);
    librarySelect.value = '';
    select(bundle);
  }));
  librarySelect.addEventListener('change', () => {
    if (!busy) select(library[librarySelect.value]?.bundle ?? null);
  });
  find('start-test').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!selected || busy || attempt) return;
    const parts = chosenParts();
    if (!parts.length) return;
    const minutes = parseMinutes(find('minutes').value);
    const included = selected.exam.questions.filter(({ part }) => parts.includes(part));
    const questions = orderQuestions({ parts, questions: included }, find('shuffle').checked);
    const blocks = new Map(questionBlocks(questions).flatMap((block) => block.map(({ id }) => [id, block])));
    const positions = new Map(questions.map(({ id }, index) => [id, index]));
    attempt = { parts, questions, blocks, positions, answers: new Map(),
      groups: new Map(selected.exam.groups.map((group) => [group.id, group])), position: 0, deadline: Date.now() + minutes * 60_000 };
    displayedUnit = undefined;
    checkView();
    find('active-title').textContent = selected.exam.title;
    finishButton.hidden = false;
    timerView.hidden = false;
    grade.hidden = true;
    retry.hidden = true;
    render();
    tick();
    ticker = setInterval(tick, 500);
    card.querySelector('h4').focus({ preventScroll: true });
  });
  finishButton.addEventListener('click', () => { if (tick()) finish(false); });
  retry.addEventListener('click', () => {
    attempt = null;
    card.replaceChildren();
    context.replaceChildren();
    checkView();
    startButton.focus();
  });
  previous.addEventListener('click', () => {
    const members = attempt.blocks.get(attempt.questions[attempt.position].id);
    go(attempt.positions.get(members[0].id) - 1);
  });
  next.addEventListener('click', () => {
    const members = attempt.blocks.get(attempt.questions[attempt.position].id);
    go(attempt.positions.get(members.at(-1).id) + 1);
  });
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('beforeunload', (event) => {
    if (attempt && !attempt.score) event.preventDefault();
  });

  function checkView() {
    setup.hidden = Boolean(attempt);
    board.hidden = !attempt;
  }

  return {
    pauseMedia() {
      board.querySelectorAll('audio').forEach((audio) => audio.pause());
    },
  };
}
