import { answered, listeningAvailability, listeningUnits, mockQuestions, orderQuestions, parseMinutes, questionBlocks, remainingSeconds, scoreAttempt } from './exam.mjs?v=6fed8a8401';
import { readExamLibrary, readExamJson } from './exam-storage.mjs?v=6fed8a8401';
import { playListening } from './mock-listening.mjs?v=6fed8a8401';
import { showToast } from './toast.mjs?v=6fed8a8401';
import { getAuthService } from './auth-core.mjs?v=6fed8a8401';
import { createPracticeHistory } from './practice-history.mjs?v=6fed8a8401';

const find = (id) => document.getElementById(id);
const stateLabels = { correct: 'Đúng', wrong: 'Sai', blank: 'Bỏ trống', ungraded: 'Chưa có đáp án', answered: 'Đã trả lời' };
const toeicParts = ['Mô tả hình ảnh', 'Hỏi đáp', 'Hội thoại', 'Bài nói', 'Hoàn thành câu', 'Hoàn thành đoạn văn', 'Đọc hiểu'];
const toeicPartSizes = [6, 25, 39, 30, 30, 16, 54];
const readingMinutes = 75;

function mockDetails(bundle) {
  if (!bundle) return { message: 'Chọn đề để thi thử.', ready: false };
  const { exam, media } = bundle;
  const units = listeningUnits(exam, mockQuestions(exam), media);
  const missing = units.find(({ ready }) => !ready);
  if (missing) {
    const numbers = missing.members.map(({ number }) => number).join(', ');
    return { message: `Thiếu âm thanh cho câu ${numbers}. Hãy mở đề có đủ tệp nghe để thi thử.`, ready: false };
  }
  const owners = new Map();
  for (const { members, paths } of units) {
    for (const path of paths) {
      if (owners.has(path)) {
        return { ready: false, message: `Câu ${owners.get(path)} và câu ${members[0].number} thuộc hai mục riêng nhưng dùng chung tệp ${path}. Để đảo đề và chỉ phát một lần, hãy gộp các câu dùng chung đoạn nghe thành một nhóm hoặc tách tệp theo từng mục.` };
      }
      owners.set(path, members[0].number);
    }
  }
  const count = exam.questions.length;
  const listening = units.reduce((sum, { members }) => sum + members.length, 0);
  const details = [];
  if (exam.format === 'toeic') {
    const standard = exam.parts.length === 7 && toeicPartSizes.every((size, i) =>
      exam.questions.filter(({ part }) => part === i + 1).length === size);
    details.push(standard ? 'Đủ 7 Part và 200 câu' : `Đề tùy chỉnh · ${exam.parts.length} Part · ${count} câu`);
  }
  if (listening) details.push(`Listening ${listening} câu · theo thời lượng bản thu`);
  if (count > listening) details.push(`Reading ${count - listening} câu · ${readingMinutes} phút`);
  return { message: details.join(' / ') + '.', ready: true };
}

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
  const modePicker = find('mode-picker');
  const mockSummary = find('mock-summary');
  const listeningStatus = find('listening-status');
  const minutesInput = find('minutes');
  const openButtons = [find('open-exam'), find('open-json')];
  const finishButton = find('finish-test');
  const timerView = find('remaining');
  const grade = find('grade-feedback');
  const retry = find('retry-test');
  const resultHistory = find('result-history');
  const saveError = find('history-save-error');
  const history = createPracticeHistory();
  const previous = find('previous-question');
  const next = find('next-question');
  const mediaUrls = new Map();
  let selected;
  let library = [];
  let attempt;
  let ticker;
  let busy = false;
  let displayedUnit;

  getAuthService().onAuthChange((_event, session) => {
    const changed = history.setOwner(session?.user?.id ?? 'guest');
    if (changed && attempt) resetAttempt();
  });

  function chosenParts() {
    return [...partOptions.querySelectorAll('input:checked')].map((input) => Number(input.value));
  }

  function updateSelection() {
    const mock = modePicker.querySelector(':checked').value === 'mock';
    partPicker.hidden = !selected || mock;
    find('study-options').hidden = mock;
    minutesInput.disabled = mock;
    mockSummary.hidden = !mock;
    startButton.textContent = mock ? 'Bắt đầu thi thử' : 'Bắt đầu ôn tập';
    const parts = chosenParts();
    const total = partOptions.childElementCount;
    allParts.checked = total > 0 && parts.length === total;
    allParts.indeterminate = parts.length > 0 && parts.length < total;
    startButton.disabled = busy || !parts.length;
    if (mock) {
      const { message, ready } = mockDetails(selected);
      mockSummary.textContent = message;
      mockSummary.classList.toggle('error', Boolean(selected) && !ready);
      startButton.disabled = busy || !ready;
    }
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
  modePicker.addEventListener('change', updateSelection);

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
    updateSelection();
    if (!bundle) {
      feedback.textContent = '';
      feedback.classList.remove('error');
      return;
    }
    const { exam, media } = bundle;
    const { total, missing } = listeningAvailability(exam, media);
    const readyAudio = total ? ` · ${total - missing}/${total} mục Listening có âm thanh` : '';
    const infoMsg = `${exam.title} · ${exam.questions.length} câu · ${exam.parts.length} Part${readyAudio}.`
      + (missing ? ' Hãy lấy lại đề từ link gốc để bổ sung âm thanh.' : '');
    feedback.textContent = infoMsg;
    feedback.classList.remove('error');
    if (missing) showToast(infoMsg, 'error');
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
      const errMsg = error instanceof SyntaxError ? 'Tệp JSON không đọc được. Hãy chọn lại đề.' : error.message;
      feedback.textContent = '';
      showToast(errMsg, 'error');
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
      showToast(`Đã mở ${entries[0].bundle.exam.title}.`, 'success');
    } else if (!entries.length) {
      feedback.textContent = '';
      showToast(issues[0] ?? 'Thư mục này chưa có đề chứa tệp review.json.', 'error');
    } else {
      showToast(`Đã tìm thấy ${entries.length} đề trong "${name}"${skipped}.`, issues.length ? 'error' : 'success');
    }
  }

  function urlFor(path) {
    if (!mediaUrls.has(path)) mediaUrls.set(path, URL.createObjectURL(selected.media.get(path)));
    return mediaUrls.get(path);
  }

  function appendMedia(container, item, label) {
    for (const path of attempt.mock ? [] : item.audio) {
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
      audio.addEventListener('error', () => {
        setAudioStatus('');
        showToast('Chrome không phát được tệp âm thanh này.', 'error');
      });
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

  function accessible(position) {
    const question = attempt?.questions[position];
    if (!question) return false;
    return !attempt.mock || Boolean(attempt.score)
      || (attempt.phase === 'listening') === attempt.listeningIds.has(question.id);
  }

  function go(position) {
    if (!accessible(position)) return;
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
        const first = attempt.questions.findIndex((item, position) => item.part === part && accessible(position));
        button.disabled = first < 0;
        button.addEventListener('click', () => go(first));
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
      button.disabled = !accessible(position);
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
    if (sharedAudio && !group?.audio.length && !attempt.questions[attempt.position].audio.length) {
      context.append(element('p', 'Đề này thiếu đoạn nghe của nhóm.', 'missing-audio'));
    }
    if (context.childElementCount) context.prepend(element('h4', sharedAudio ? 'Đoạn nghe dùng chung' : listening ? 'Nội dung nghe' : 'Bài đọc'));
    context.hidden = !context.childElementCount;
    unit.toggleAttribute('data-split', !listening && !context.hidden);
  }

  function changeAnswer(question, index, value) {
    if (attempt.score || !tick() || !accessible(attempt.positions.get(question.id))) return;
    const values = attempt.answers.get(question.id) ?? [];
    values[index] = value;
    attempt.answers.set(question.id, values);
    updateProgress();
  }

  function renderBlank(question, blank, index, value, finished, audioOnly) {
    const area = element('fieldset', '', 'test-blank');
    area.append(element('legend', question.type === 'multiple_choice' ? 'Lựa chọn' : `Ô [${index + 1}]`));
    if (blank.choices.length) {
      for (const [option, choice] of blank.choices.entries()) {
        const label = element('label', '', 'answer-choice');
        const input = element('input');
        input.type = 'radio';
        input.name = `q-${question.id}-${index}`;
        input.checked = choice === value;
        input.disabled = finished;
        input.addEventListener('change', () => changeAnswer(question, index, choice));
        if (finished && choice === blank.answer) label.classList.add('correct-choice');
        const choiceLabel = audioOnly ? choice.match(/^\(([A-D])\)/u)?.[0] ?? `(${String.fromCharCode(65 + option)})` : choice;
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
    previous.disabled = !accessible(attempt.positions.get(members[0].id) - 1);
    next.disabled = !accessible(attempt.positions.get(members.at(-1).id) + 1);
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

  function finish(reason = 'submitted', finishedAt = Date.now()) {
    if (!attempt || attempt.score) return;
    clearInterval(ticker);
    attempt.playback?.stop();
    listeningStatus.hidden = true;
    attempt.score = scoreAttempt(attempt.questions, attempt.answers);
    const { correct, wrong, blank, ungraded, answered } = attempt.score;
    const unanswered = attempt.questions.length - answered;
    const sections = [];
    finishButton.hidden = true;
    retry.hidden = false;
    resultHistory.hidden = false;
    timerView.hidden = true;
    grade.hidden = false;
    grade.textContent = `${reason === 'expired' ? 'Hết giờ · ' : ''}Đúng ${correct}/${correct + wrong + blank} câu có đáp án · ${wrong} sai · ${unanswered} chưa trả lời${ungraded ? ` · ${ungraded} câu chưa có đáp án để chấm` : ''}.`;
    if (selected.exam.format === 'toeic') {
      for (const [label, belongs] of [['Listening', ({ part }) => part <= 4], ['Reading', ({ part }) => part > 4]]) {
        const questions = attempt.questions.filter(belongs);
        if (!questions.length) continue;
        const correctCount = questions.filter(({ id }) => attempt.score.states.get(id) === 'correct').length;
        sections.push(`${label} ${correctCount}/${questions.length}`);
      }
    }
    for (const section of sections) grade.append(element('span', section, 'test-section-score'));
    try {
      history.save({ title: selected.exam.title, mock: attempt.mock, parts: attempt.parts, finishedAt,
        seconds: Math.max(0, Math.round((finishedAt - attempt.startedAt) / 1000)), reason,
        correct, wrong, blank, ungraded, unanswered, sections });
    } catch {
      saveError.hidden = false;
    }
    render();
  }

  function startReading(endedAt) {
    const position = attempt.questions.findIndex(({ id }) => !attempt.listeningIds.has(id));
    if (position < 0) {
      finish('submitted', endedAt);
      return;
    }
    attempt.phase = 'reading';
    attempt.deadline = endedAt + readingMinutes * 60_000;
    const readingMsg = `Đã kết thúc Listening. Bạn có ${readingMinutes} phút làm phần Reading.`;
    listeningStatus.textContent = readingMsg;
    showToast(readingMsg, 'success');
    timerView.hidden = false;
    finishButton.hidden = false;
    go(position);
    tick();
  }

  function tick() {
    if (!attempt || attempt.score) return false;
    if (attempt.phase === 'listening') {
      attempt.playback?.sync();
      return true;
    }
    const seconds = remainingSeconds(attempt.deadline);
    const display = (value) => String(value).padStart(2, '0');
    timerView.textContent = `${display(Math.floor(seconds / 60))}:${display(seconds % 60)}`;
    if (seconds === 0) finish('expired', attempt.deadline);
    return seconds > 0;
  }

  function startListening(units) {
    const tracks = units.flatMap((unit) => unit.paths.map((path) => ({ path, unit })));
    listeningStatus.textContent = 'Đang chuẩn bị phần Listening…';
    function playbackError(track) {
      finish('interrupted');
      listeningStatus.hidden = false;
      const number = track?.unit.members[0].number ?? units[0].members[0].number;
      const errMsg = `Lượt thi bị gián đoạn tại câu ${number} vì trình duyệt không phát được âm thanh. Hãy kiểm tra tệp nghe trước khi bắt đầu lượt mới.`;
      listeningStatus.textContent = errMsg;
      showToast(errMsg, 'error');
    }
    let playingUnit;
    try {
      attempt.playback = playListening(tracks, selected.media, {
        onTrack({ unit }) {
          if (playingUnit === unit) return;
          playingUnit = unit;
          const first = unit.members[0];
          const numbers = unit.members.map(({ number }) => number).join(', ');
          listeningStatus.textContent = `Đang nghe · Part ${first.part} · Câu ${numbers}`;
          go(attempt.positions.get(first.id));
        },
        onEnd: startReading,
        onError: playbackError,
      });
    } catch {
      playbackError(tracks[0]);
    }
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
    if (!selected || startButton.disabled || busy || attempt) return;
    const mock = modePicker.querySelector(':checked').value === 'mock';
    const parts = mock ? [...selected.exam.parts].sort((a, b) => a - b) : chosenParts();
    if (!parts.length) return;
    const minutes = mock ? readingMinutes : parseMinutes(minutesInput.value);
    const included = mock ? mockQuestions(selected.exam) : selected.exam.questions.filter(({ part }) => parts.includes(part));
    const questions = orderQuestions({ parts, questions: included }, mock || find('shuffle').checked);
    const units = mock ? listeningUnits(selected.exam, questions, selected.media) : [];
    if (units.some(({ ready }) => !ready)) return;
    const listeningIds = new Set(units.flatMap(({ members }) => members.map(({ id }) => id)));
    const phase = mock ? (units.length ? 'listening' : 'reading') : 'study';
    const blocks = new Map(questionBlocks(questions).flatMap((block) => block.map(({ id }) => [id, block])));
    const positions = new Map(questions.map(({ id }, index) => [id, index]));
    const startedAt = Date.now();
    attempt = { mock, phase, startedAt, parts, questions, blocks, positions, listeningIds, answers: new Map(),
      groups: new Map(selected.exam.groups.map((group) => [group.id, group])),
      position: units.length ? positions.get(units[0].members[0].id) : 0, deadline: startedAt + minutes * 60_000 };
    displayedUnit = undefined;
    checkView();
    find('active-title').textContent = `${mock ? 'Thi thử' : 'Ôn tập'} · ${selected.exam.title}`;
    finishButton.hidden = phase === 'listening';
    timerView.hidden = phase === 'listening';
    listeningStatus.hidden = phase !== 'listening';
    grade.hidden = true;
    retry.hidden = true;
    resultHistory.hidden = true;
    saveError.hidden = true;
    render();
    tick();
    ticker = setInterval(tick, 500);
    card.querySelector('h4').focus({ preventScroll: true });
    if (units.length) startListening(units);
  });
  finishButton.addEventListener('click', () => { if (tick() && attempt.phase !== 'listening') finish(); });
  function resetAttempt() {
    clearInterval(ticker);
    attempt?.playback?.stop();
    attempt = null;
    board.querySelectorAll('audio').forEach((audio) => audio.pause());
    card.replaceChildren();
    context.replaceChildren();
    checkView();
  }
  retry.addEventListener('click', () => {
    resetAttempt();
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
