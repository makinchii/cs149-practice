// CS 149 practice app: home screen, practice quiz, results and saved progress.
// Flashcards (flashcards.js) and the timed exam (exam.js) are separate files that
// register themselves through window.CS149, defined at the bottom of this file.
(function () {
  'use strict';

  const BANK = window.QUESTIONS || [];
  const LETTERS = 'ABCDEFGH';
  const $ = (id) => document.getElementById(id);

  // ---------- helpers ----------

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // Escape HTML first, then show `backtick` text in a code font.
  const fmt = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
  const cleanCode = (code) => code.replace(/^\n+|\s+$/g, '');

  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // localStorage can throw (private mode, blocked storage), so fail quietly.
  const store = {
    get(key) {
      try { return JSON.parse(localStorage.getItem('cs149.' + key)); } catch (e) { return null; }
    },
    set(key, value) {
      try { localStorage.setItem('cs149.' + key, JSON.stringify(value)); } catch (e) { /* ignore */ }
    },
  };

  // Switch screens. Other files can listen for 'cs149:view' to stop timers when they are left.
  function show(view) {
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('hidden', v.id !== 'view-' + view));
    window.scrollTo(0, 0);
    if (view === 'home') renderHome();
    document.dispatchEvent(new CustomEvent('cs149:view', { detail: view }));
  }

  // Segmented button groups: one active button, its data-value is the value.
  const segValue = (id) => $(id).querySelector('.seg-btn.active').dataset.value;
  function wireSeg(id, onChange) {
    $(id).addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      $(id).querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      onChange();
    });
  }

  // True/false questions are shown as a two-choice question.
  const choicesOf = (q) => (q.format === 'tf' ? ['True', 'False'] : q.choices);
  // The right answer: an index for mc and tf, an array of indexes for match.
  const rightAnswer = (q) => (q.format === 'tf' ? (q.answer ? 0 : 1) : q.answer);

  // An answer (given or right) as HTML. For matching, `only` limits it to some term indexes.
  // A blank answer (null) shows as "No answer".
  function answerHtml(q, a, only) {
    if (a == null) return 'No answer';
    if (q.format === 'match') {
      return q.terms.map((t, i) => (only && only.indexOf(i) < 0 ? '' :
        '<div><strong>' + fmt(t) + ':</strong> ' +
        (a[i] == null ? 'No answer' : fmt(q.descs[a[i]])) + '</div>')).join('');
    }
    if (q.format === 'tf') return choicesOf(q)[a];
    return LETTERS[a] + '. ' + fmt(q.choices[a]);
  }

  function badgesHtml(q) {
    let html = '<span class="badge badge-topic">' + esc(q.topic) + '</span>';
    if (q.kind === 'coding') html += '<span class="badge badge-coding">Coding</span>';
    if (q.era === 'post-m2') html += '<span class="badge badge-postm2">Paging onwards</span>';
    if (q.lowPriority) html += '<span class="badge">Low priority</span>';
    return html;
  }

  // ---------- saved progress ----------

  // Kept in localStorage: running totals, plus the ids of missed and starred questions.
  const progress = Object.assign({ answered: 0, correct: 0, missed: [], starred: [] }, store.get('progress'));

  function saveProgress() {
    store.set('progress', progress);
    renderStats();
  }

  // Count one answered question. A miss goes on the missed list, a right answer takes it off.
  function record(id, correct) {
    progress.answered++;
    if (correct) progress.correct++;
    const at = progress.missed.indexOf(id);
    if (correct && at >= 0) progress.missed.splice(at, 1);
    if (!correct && at < 0) progress.missed.push(id);
    saveProgress();
  }

  const isStarred = (id) => progress.starred.indexOf(id) >= 0;

  function toggleStar(id) {
    const at = progress.starred.indexOf(id);
    if (at >= 0) progress.starred.splice(at, 1);
    else progress.starred.push(id);
    saveProgress();
    return at < 0;
  }

  const missedQuestions = () => BANK.filter((q) => progress.missed.indexOf(q.id) >= 0);

  function renderStats() {
    $('stat-total').textContent = BANK.length;
    $('stat-answered').textContent = progress.answered;
    $('stat-accuracy').textContent = progress.answered ? Math.round(progress.correct / progress.answered * 100) + '%' : '0%';
    $('stat-accuracy').parentElement.classList.toggle('hidden', !progress.answered);
    const missed = missedQuestions().length;
    $('stat-missed').textContent = missed;
    $('btn-drill-missed').classList.toggle('hidden', !missed);
  }

  const STAR_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linejoin="round"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>';

  // A star toggle for one question. Clicks are handled once, in the wiring below, for every star on the page.
  function starHtml(id) {
    const on = isStarred(id);
    return '<button type="button" class="star-btn' + (on ? ' starred' : '') + '" data-star="' + esc(id) +
      '" aria-pressed="' + on + '" aria-label="Star this question" title="Star this question">' + STAR_SVG + '</button>';
  }

  // ---------- modes ----------

  // The practice quiz lives in this file. Other modes register themselves with
  // registerMode(name, { start(questions) }), which also shows their card on the home screen.
  const modes = {};
  let mode = 'quiz';

  function setMode(name) {
    mode = name;
    document.querySelectorAll('.mode-card').forEach((card) => {
      const on = card.dataset.mode === name;
      card.classList.toggle('active', on);
      card.setAttribute('aria-selected', on);
    });
    $('builder-custom').classList.toggle('hidden', name === 'exam');
    $('builder-exam').classList.toggle('hidden', name !== 'exam');
    $('builder-heading').textContent = name === 'flashcards' ? 'Build your Flashcard Deck' : 'Build your Practice Quiz';
    renderHome();
  }

  function registerMode(name, handlers) {
    modes[name] = handlers;
    document.querySelector('.mode-card[data-mode="' + name + '"]').classList.remove('hidden');
    document.querySelector('.mode-grid').classList.remove('hidden');
  }

  // ---------- home screen ----------

  const TOPICS = Array.from(new Set(BANK.map((q) => q.topic))).sort();
  const selectedTopics = new Set(TOPICS);

  // Topic chips are shown by course unit, in roughly the order the course covers them.
  // A topic that is in the bank but not listed here shows up under "Other".
  const TOPIC_GROUPS = [
    ['C and processes', ['C basics', 'Processes', 'System calls', 'Signals', 'Pipes', 'Scheduling']],
    ['Memory', ['Address spaces', 'Memory API', 'Free space', 'Paging', 'Swapping']],
    ['Concurrency', ['Threads', 'Locks', 'Condition variables', 'Semaphores', 'Concurrency bugs', 'Concurrent data structures']],
    ['Storage and booting', ['Hard disks', 'Files and directories', 'Booting']],
    ['Assignments', ['Assignment 4', 'Assignment 5', 'Assignment 6']],
  ];
  const grouped = TOPIC_GROUPS.reduce((all, g) => all.concat(g[1]), []);
  const CHIP_GROUPS = TOPIC_GROUPS
    .concat([['Other', TOPICS.filter((t) => grouped.indexOf(t) < 0)]])
    .map((g) => [g[0], g[1].filter((t) => TOPICS.indexOf(t) >= 0)])
    .filter((g) => g[1].length);

  // Every filter except the topic chips.
  function passesFilters(q) {
    const era = segValue('filter-era');
    const kind = segValue('filter-kind');
    const format = segValue('filter-format');
    const source = segValue('filter-source');
    if ($('opt-missed-only').checked && progress.missed.indexOf(q.id) < 0) return false;
    if ($('opt-starred-only').checked && !isStarred(q.id)) return false;
    return (era === 'all' || q.era === era) &&
      (kind === 'all' || q.kind === kind) &&
      (format === 'all' || q.format === format) &&
      (source === 'all' || q.source === source);
  }

  const matching = () => BANK.filter((q) => passesFilters(q) && selectedTopics.has(q.topic));

  function renderHome() {
    const base = BANK.filter(passesFilters);
    const chip = (t) => {
      const n = base.filter((q) => q.topic === t).length;
      return '<button type="button" class="topic-chip' + (selectedTopics.has(t) ? ' selected' : '') +
        '" data-topic="' + TOPICS.indexOf(t) + '">' + esc(t) + '<span class="chip-count">' + n + '</span></button>';
    };
    $('topic-chips').innerHTML = CHIP_GROUPS.map((g) =>
      '<div class="chip-group"><div class="chip-group-label">' + esc(g[0]) + '</div>' +
      '<div class="chip-grid">' + g[1].map(chip).join('') + '</div></div>').join('');

    const n = matching().length;
    const count = segValue('filter-count');
    const take = count === 'all' ? n : Math.min(n, Number(count));
    $('matching-badge').textContent = n + ' matching';
    const start = $('btn-start-custom');
    start.disabled = n === 0;
    start.textContent = n === 0
      ? 'No questions match these filters'
      : mode === 'flashcards'
        ? 'Study ' + take + (take === 1 ? ' card' : ' cards')
        : 'Start ' + take + (take === 1 ? ' question' : ' questions');
  }

  function setTopics(topics) {
    selectedTopics.clear();
    topics.forEach((t) => selectedTopics.add(t));
    renderHome();
  }

  function startFromHome() {
    let qs = matching();
    if ($('opt-shuffle').checked) qs = shuffle(qs);
    const count = segValue('filter-count');
    if (count !== 'all') qs = qs.slice(0, Number(count));
    if (!qs.length) return;
    if (mode === 'quiz') startQuiz(qs);
    else modes[mode].start(qs);
  }

  // ---------- practice quiz ----------

  // qs: the questions, i: current position, results[k]: { given, correct } for qs[k].
  let session = null;

  const current = () => session.qs[session.i];
  const isAnswered = () => session.results.length > session.i;

  function startQuiz(qs) {
    session = { qs: qs, i: 0, results: [] };
    show('quiz');
    renderQuestion();
  }

  function renderProgress() {
    const total = session.qs.length;
    const right = session.results.filter((r) => r.correct).length;
    $('quiz-counter').textContent = (session.i + 1) + ' / ' + total;
    $('quiz-score-live').textContent = right + ' correct';
    $('quiz-progress-fill').style.width = (session.results.length / total * 100) + '%';
  }

  function renderQuestion() {
    const q = current();
    renderProgress();
    $('quiz-badges').innerHTML = badgesHtml(q);
    $('quiz-star').innerHTML = starHtml(q.id);
    $('quiz-stem').innerHTML = fmt(q.stem);
    $('quiz-code').classList.toggle('hidden', !q.code);
    $('quiz-code').firstElementChild.textContent = q.code ? cleanCode(q.code) : '';
    $('quiz-feedback').classList.add('hidden');
    $('quiz-next').classList.add('hidden');
    $('quiz-match-actions').classList.toggle('hidden', q.format !== 'match');
    // The dock at the bottom: hidden, showing the check button, or showing the verdict.
    $('quiz-dock').dataset.state = q.format === 'match' ? 'check' : 'idle';

    if (q.format === 'match') {
      const options = '<option value="">Choose a letter</option>' + q.descs.map((d, i) =>
        '<option value="' + i + '">' + LETTERS[i] + '. ' + esc(d.replace(/`/g, '')) + '</option>').join('');
      $('quiz-choices').innerHTML =
        '<ol class="match-descs" type="A">' + q.descs.map((d) => '<li>' + fmt(d) + '</li>').join('') + '</ol>' +
        '<div class="match-list">' + q.terms.map((t) =>
          '<div class="match-row"><span class="match-term">' + fmt(t) + '</span>' +
          '<select class="match-select" aria-label="Match for ' + esc(t.replace(/[`"]/g, '')) + '">' + options + '</select></div>').join('') +
        '</div>';
      $('quiz-check-match').disabled = true;
    } else {
      $('quiz-choices').innerHTML = choicesOf(q).map((c, i) =>
        '<button type="button" class="choice-btn" data-choice="' + i + '">' +
        '<span class="choice-letter">' + LETTERS[i] + '</span><span>' + fmt(c) + '</span></button>').join('');
    }
    window.scrollTo(0, 0);
  }

  function answerChoice(given) {
    if (isAnswered()) return;
    const right = rightAnswer(current());
    $('quiz-choices').querySelectorAll('.choice-btn').forEach((btn, i) => {
      btn.disabled = true;
      if (i === right) btn.classList.add('correct');
      else if (i === given) btn.classList.add('wrong');
    });
    finishQuestion(given, given === right);
  }

  function checkMatch() {
    if (isAnswered()) return;
    const right = rightAnswer(current());
    const given = [];
    $('quiz-choices').querySelectorAll('.match-row').forEach((row, i) => {
      const select = row.querySelector('select');
      given.push(Number(select.value));
      select.disabled = true;
      row.classList.add(given[i] === right[i] ? 'correct' : 'wrong');
    });
    $('quiz-match-actions').classList.add('hidden');
    finishQuestion(given, given.every((g, i) => g === right[i]));
  }

  function finishQuestion(given, correct) {
    const q = current();
    session.results.push({ given: given, correct: correct });
    record(q.id, correct);
    const box = $('quiz-feedback');
    box.className = 'feedback-box ' + (correct ? 'is-correct' : 'is-wrong');
    box.innerHTML =
      '<div class="feedback-title">' + (correct ? 'Correct' : 'Not quite') + '</div>' +
      // The dock can cover the choices on a phone, so a miss names the right answer here.
      // For matching, only the terms that were missed, to keep the dock short.
      (correct ? '' : '<div class="review-ans"><strong>Right answer:</strong> ' +
        answerHtml(q, rightAnswer(q), q.format === 'match'
          ? q.terms.map((t, i) => i).filter((i) => given[i] !== q.answer[i]) : null) + '</div>') +
      '<div>' + fmt(q.why) + '</div>' +
      '<div class="study-ref">Review: ' + fmt(q.ref) + '</div>';
    const next = $('quiz-next');
    next.textContent = session.i + 1 < session.qs.length ? 'Continue' : 'See results';
    next.classList.remove('hidden');
    $('quiz-dock').dataset.state = correct ? 'correct' : 'wrong';
    renderProgress();
  }

  function nextQuestion() {
    if (!isAnswered()) return;
    session.i++;
    if (session.i < session.qs.length) renderQuestion();
    else showResults({ title: 'Quiz complete', qs: session.qs, results: session.results });
  }

  // ---------- results (shared by the quiz and the timed exam) ----------

  // What the results screen is showing: { title, qs, results, meta, retry }.
  // results[k] = { given, correct } for qs[k]; given is null for a question left blank.
  // meta (optional) replaces the line under the title.
  // retry(missedQuestions) (optional) runs "Retry Missed"; the default starts a practice quiz.
  let shown = null;

  function showResults(opts) {
    shown = opts;
    const total = opts.qs.length;
    const right = opts.results.filter((r) => r.correct).length;
    $('res-pct').textContent = Math.round(right / total * 100) + '%';
    $('res-frac').textContent = right + ' / ' + total;
    $('res-title').textContent = opts.title;
    $('res-meta').textContent = opts.meta || (right === total
      ? 'You got every question right.'
      : 'You missed ' + (total - right) + ' of ' + total + '. Each one is explained below.');
    $('res-retry-missed').classList.toggle('hidden', right === total);

    const topics = {};
    opts.qs.forEach((q, k) => {
      const t = topics[q.topic] || (topics[q.topic] = { total: 0, right: 0 });
      t.total++;
      if (opts.results[k].correct) t.right++;
    });
    $('res-topic-bars').innerHTML = Object.keys(topics).sort().map((name) => {
      const t = topics[name];
      const pct = Math.round(t.right / t.total * 100);
      const level = pct >= 80 ? 'good' : pct >= 60 ? 'warn' : 'bad';
      return '<div class="tbar-row"><span class="tbar-name">' + esc(name) + '</span>' +
        '<span class="tbar-score">' + t.right + ' / ' + t.total + '</span>' +
        '<div class="tbar-track"><div class="tbar-fill ' + level + '" style="width:' + pct + '%"></div></div></div>';
    }).join('');

    renderReview();
    show('results');
  }

  function renderReview() {
    const missedOnly = segValue('res-review-filter') === 'missed';
    const html = shown.qs.map((q, k) => {
      const r = shown.results[k];
      if (missedOnly && r.correct) return '';
      return '<div class="review-item ' + (r.correct ? 'ok' : 'miss') + '">' +
        '<div class="review-item-head"><span>Question ' + (k + 1) + ' &middot; ' + esc(q.topic) + '</span>' +
        '<span class="review-status">' + (r.correct ? 'Correct' : 'Missed') + '</span>' + starHtml(q.id) + '</div>' +
        '<div class="review-stem">' + fmt(q.stem) + '</div>' +
        (q.code ? '<pre class="code-block"><code>' + esc(cleanCode(q.code)) + '</code></pre>' : '') +
        (r.correct ? '' : '<div class="review-ans"><strong>Your answer:</strong> ' + answerHtml(q, r.given) + '</div>') +
        '<div class="review-ans"><strong>Right answer:</strong> ' + answerHtml(q, rightAnswer(q)) + '</div>' +
        '<div class="review-exp">' + fmt(q.why) + '</div>' +
        '<div class="study-ref">Review: ' + fmt(q.ref) + '</div></div>';
    }).join('');
    $('res-review-list').innerHTML = html || '<div class="review-exp">Nothing missed.</div>';
  }

  // ---------- wiring ----------

  // The mode picker and the other modes' cards stay hidden until a mode registers itself.
  document.querySelector('.mode-grid').classList.add('hidden');
  document.querySelectorAll('.mode-card:not([data-mode="quiz"])').forEach((card) => card.classList.add('hidden'));
  document.querySelector('.mode-grid').addEventListener('click', (e) => {
    const card = e.target.closest('.mode-card');
    if (card) setMode(card.dataset.mode);
  });

  // The source filter only makes sense once there are extra questions.
  if (!BANK.some((q) => q.source !== 'mock')) {
    $('filter-source').closest('.filter-group').classList.add('hidden');
  }

  ['filter-era', 'filter-kind', 'filter-format', 'filter-source', 'filter-count'].forEach((id) => wireSeg(id, renderHome));
  wireSeg('res-review-filter', renderReview);

  $('topic-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('.topic-chip');
    if (!chip) return;
    const topic = TOPICS[chip.dataset.topic];
    if (selectedTopics.has(topic)) selectedTopics.delete(topic);
    else selectedTopics.add(topic);
    renderHome();
  });
  $('btn-topics-all').addEventListener('click', () => setTopics(TOPICS));
  $('btn-topics-none').addEventListener('click', () => setTopics([]));
  $('btn-topics-postm2').addEventListener('click', () =>
    setTopics(TOPICS.filter((t) => BANK.some((q) => q.topic === t && q.era === 'post-m2'))));
  $('btn-start-custom').addEventListener('click', startFromHome);
  $('opt-missed-only').addEventListener('change', renderHome);
  $('opt-starred-only').addEventListener('change', renderHome);

  $('btn-drill-missed').addEventListener('click', () => startQuiz(shuffle(missedQuestions())));
  $('btn-reset-stats').addEventListener('click', () => {
    if (!window.confirm('Clear your saved answers, missed list and stars on this device?')) return;
    progress.answered = 0;
    progress.correct = 0;
    progress.missed = [];
    progress.starred = [];
    saveProgress();
    renderHome();
  });
  document.addEventListener('click', (e) => {
    const star = e.target.closest('[data-star]');
    if (!star) return;
    const on = toggleStar(star.dataset.star);
    document.querySelectorAll('[data-star="' + star.dataset.star + '"]').forEach((btn) => {
      btn.classList.toggle('starred', on);
      btn.setAttribute('aria-pressed', on);
    });
  });

  $('quiz-choices').addEventListener('click', (e) => {
    const btn = e.target.closest('.choice-btn');
    if (btn) answerChoice(Number(btn.dataset.choice));
  });
  $('quiz-choices').addEventListener('change', () => {
    const selects = Array.from($('quiz-choices').querySelectorAll('select'));
    $('quiz-check-match').disabled = selects.some((s) => s.value === '');
  });
  $('quiz-check-match').addEventListener('click', checkMatch);
  $('quiz-next').addEventListener('click', nextQuestion);
  $('quiz-exit').addEventListener('click', () => show('home'));

  $('res-new').addEventListener('click', () => show('home'));
  $('res-retry-missed').addEventListener('click', () =>
    (shown.retry || startQuiz)(shown.qs.filter((q, k) => !shown.results[k].correct)));

  // Keys in the quiz: 1 to 4 pick a choice, Enter goes to the next question.
  document.addEventListener('keydown', (e) => {
    if ($('view-quiz').classList.contains('hidden') || !session || e.target.tagName === 'SELECT') return;
    if (e.key === 'Enter') {
      if (isAnswered()) { e.preventDefault(); nextQuestion(); }
      return;
    }
    const btn = $('quiz-choices').querySelectorAll('.choice-btn')[Number(e.key) - 1];
    if (btn) btn.click();
  });

  $('btn-brand').addEventListener('click', () => show('home'));
  $('btn-dismiss-disclaimer').addEventListener('click', () => $('disclaimer-banner').classList.add('hidden'));
  $('btn-resources').addEventListener('click', () => $('modal-resources').classList.remove('hidden'));
  $('btn-footer-disclaimer').addEventListener('click', () => $('modal-resources').classList.remove('hidden'));
  document.addEventListener('click', (e) => {
    const closer = e.target.closest('[data-close]');
    if (closer) $(closer.dataset.close).classList.add('hidden');
  });

  const root = document.documentElement;
  root.dataset.theme = store.get('theme') ||
    (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  $('btn-theme').addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    store.set('theme', root.dataset.theme);
  });

  // What flashcards.js and exam.js build on.
  window.CS149 = {
    bank: BANK, LETTERS: LETTERS, $: $, esc: esc, fmt: fmt, cleanCode: cleanCode, shuffle: shuffle,
    store: store, show: show, segValue: segValue, wireSeg: wireSeg,
    choicesOf: choicesOf, rightAnswer: rightAnswer, answerHtml: answerHtml, badgesHtml: badgesHtml,
    registerMode: registerMode, startQuiz: startQuiz, showResults: showResults,
    record: record, isStarred: isStarred, toggleStar: toggleStar, starHtml: starHtml,
  };

  renderStats();
  renderHome();
})();
