const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const html = (text) => String(text ?? '').replace(/[&<>"']/g, (character) => entities[character]);

function media(item, label) {
  const images = item.images.map((path, index) => {
    const alt = html(`${label}, hình ${index + 1}`);
    return `<a href="${html(path)}"><img loading="lazy" src="${html(path)}" alt="${alt}"></a>`;
  });
  const audio = item.audio.map((path) => `<audio controls preload="none" src="${html(path)}"></audio>`);
  return [...images, ...audio].join('\n');
}

function notes(text, label) {
  return text ? `<details><summary>${html(label)}</summary><p class="rich">${html(text)}</p></details>` : '';
}

function renderQuestion(question) {
  const label = `Câu ${question.displayNumber ?? question.number}`;
  const legacyChoices = question.choices?.map(({ letter, text }) => `(${letter})${text ? ` ${text}` : ''}`);
  const blanks = question.blanks ?? [{
    choices: legacyChoices, answer: legacyChoices[question.choices.findIndex(({ letter }) => letter === question.answer)],
  }];
  const answers = blanks.map((blank, index) => {
    const choices = blank.choices.map((choice) =>
      `<li class="${choice === blank.answer ? 'correct' : ''}">${html(choice)}</li>`).join('');
    return `${choices ? `<ul class="choices" lang="en">${choices}</ul>` : ''}
      <p class="key"><strong>${blanks.length > 1 ? `Ô [${index + 1}]` : 'Đáp án đúng'}</strong> · ${html(blank.answer || 'Chưa có đáp án')}</p>`;
  }).join('');

  return `<article id="cau-${question.number}">
    <h3>${label}</h3>
    ${question.prompt ? `<p class="rich" lang="en">${html(question.prompt)}</p>` : ''}
    ${media(question, label)}
    ${answers}
    ${notes(question.explanation, 'Lời giải hoặc lời thoại')}
  </article>`;
}

export function renderReview(data) {
  const questionByNumber = new Map(data.questions.map((question) => [question.number, question]));
  const nav = data.parts.map((part) => `<a href="#part-${part}">Part ${part}</a>`).join('');
  const parts = data.parts.map((part) => {
    const groups = data.groups.filter((group) => group.part === part).map((group) => {
      const first = questionByNumber.get(group.numbers[0]);
      const last = questionByNumber.get(group.numbers.at(-1));
      const title = group.numbers.length === 1 ? `Câu ${first.displayNumber ?? first.number}`
        : `Câu ${first.displayNumber ?? first.number}–${last.displayNumber ?? last.number}`;
      const hasContext = group.passage || group.images.length || group.audio.length || group.explanation;
      const context = hasContext ? `<div class="context"><h3>${html(title)}</h3>
        ${group.passage ? `<p class="rich">${html(group.passage)}</p>` : ''}
        ${media(group, title)}${notes(group.explanation, 'Lời giải hoặc lời thoại của nhóm')}</div>` : '';
      return `<div class="group">${context}${group.numbers.map((number) => renderQuestion(questionByNumber.get(number))).join('\n')}</div>`;
    });
    return `<section id="part-${part}"><h2>Part ${part}</h2>${groups.join('\n')}</section>`;
  });

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; media-src 'self' file:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${html(data.title)}</title>
<style>
  *{box-sizing:border-box} body{margin:0;background:#edf2f8;color:#172640;font:16px/1.6 'Segoe UI',system-ui,sans-serif}
  main{width:min(54rem,100% - 2rem);margin:2rem auto 4rem} header{background:#142844;color:#fff;border-radius:1rem;padding:1.5rem 2rem}
  h1,h2,h3,p{margin:0} h1{font-size:clamp(1.8rem,5vw,2.8rem);line-height:1.2} h2{font-size:1.5rem} h3{font-size:1.15rem}
  header p{margin:.4rem 0 1rem;color:#d8e4f7} nav{display:flex;flex-wrap:wrap;gap:.5rem} a{color:#154d93;text-underline-offset:.18em}
  header a{color:#e7f1ff;font-weight:600;border-radius:.4rem;padding:.2rem .5rem;background:#27446b}
  section{margin-top:1.6rem;scroll-margin-top:1rem} article,.context{margin:.55rem 0;background:#fff;padding:1rem 1.25rem;border:1px solid #d5e0ee;border-radius:.75rem}
  .context{background:#f2faf6} .group + .group{margin-top:1rem} .rich{white-space:pre-wrap;overflow-wrap:anywhere;margin:.35rem 0}
  .choices{list-style:none;margin:.65rem 0;padding:0;display:grid;gap:.25rem} .choices li{padding:.25rem .5rem} .correct{background:#e2f5eb;border-radius:.4rem}
  .key{color:#175037;margin-top:.5rem} details{margin-top:.65rem} summary{cursor:pointer;color:#164d8a;font-weight:600}
  img{display:block;max-width:100%;height:auto;margin:.6rem 0;border-radius:.3rem} audio{max-width:100%;margin:.5rem 0}
</style>
</head>
<body><main>
<header><h1>${html(data.title)}</h1><p>${data.questions.length} câu hỏi kèm đáp án</p>
<nav aria-label="Các phần của đề">${nav}<a href="review.csv">CSV</a><a href="review.json">JSON</a></nav></header>
${parts.join('\n')}
</main></body></html>`;
}
