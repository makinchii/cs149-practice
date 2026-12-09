// CS 149 practice app: the timed exam. Presets, the countdown, the question
// navigator and grading. Builds on window.CS149 from app.js.
(function () {
  'use strict';

  const C = window.CS149;
  const $ = C.$;
  const MIN_PER_Q = 2;
  const MINUTE = 60000;
  const FOCUS_TOPICS = ['Paging', 'Swapping', 'Concurrency bugs', 'Locks'];

  // ---------- presets ----------

  // A random exam of up to `want` questions: `share` of them from the questions that pass
  // `inFirst`, the rest from the others. A pool that runs short is topped up from the other one.
  function sample(want, share, inFirst) {
    const first = C.bank.filter(inFirst);
    const rest = C.bank.filter((q) => !inFirst(q));
    const total = Math.min(want, C.bank.length);
    const nRest = Math.min(rest.length, total - Math.min(first.length, Math.round(total * share)));
    return C.shuffle(C.shuffle(first).slice(0, total - nRest).concat(C.shuffle(rest).slice(0, nRest)));
  }

  // Each preset builds its question list. The time is always 2 minutes per question.
  const PRESETS = {
    official: () => C.bank.filter((q) => q.source === 'mock'),
    weighted: () => sample(60, 0.65, (q) => q.era === 'post-m2'),
    mini: () => sample(20, 0.7, (q) => FOCUS_TOPICS.indexOf(q.topic) >= 0),
    coding: () => C.shuffle(C.bank.filter((q) => q.kind === 'coding')).slice(0, 20),
  };

  // ---------- the exam in progress ----------

  // qs: the questions, i: current position, answers[k]: null, a choice index, or for
  // matching an array with one description index (or null) per term. flags[k]: true or false.
  // leftMs: time left when the clock was last stopped. endsAt: when a running clock hits
  // zero (Date.now() time), or null while paused. tick: the interval id.
  let exam = null;

  const timeLeft = () => (exam.endsAt == null ? exam.leftMs : Math.max(0, exam.endsAt - Date.now()));

  // Seconds as H:MM:SS.
  function clock(sec) {
    const two = (n) => String(n).padStart(2, '0');
    return Math.floor(sec / 3600) + ':' + two(Math.floor(sec / 60) % 60) + ':' + two(sec % 60);
  }

  // A matching question is answered only when every term has a pick.
  function isAnswered(k) {
    const a = exam.answers[k];
    return Array.isArray(a) ? a.every((v) => v != null) : a != null;
  }

  function start() {
    stop();
    let qs = PRESETS[document.querySelector('#exam-presets .preset-card.active').dataset.preset]();
    if (!qs.length) return;
    if ($('opt-exam-shuffle').checked) qs = C.shuffle(qs);
    const totalMs = qs.length * MIN_PER_Q * MINUTE;
    exam = {
      qs: qs, i: 0, answers: qs.map(() => null), flags: qs.map(() => false),
      totalMs: totalMs, leftMs: totalMs, endsAt: Date.now() + totalMs,
      tick: setInterval(tick, 250),
    };
    C.show('exam');
    renderTimer();
    renderQuestion();
  }

  // Stop the clock and forget the exam. Safe to call when there is no exam.
  function stop() {
    if (!exam) return;
    clearInterval(exam.tick);
    exam = null;
    $('view-exam').classList.remove('paused');
    $('modal-grid').classList.add('hidden');
  }

  // ---------- timer ----------

  function renderTimer() {
    const left = timeLeft();
    const pill = $('exam-timer-btn');
    $('exam-timer').textContent = clock(Math.ceil(left / 1000));
    pill.classList.toggle('warn', left <= 10 * MINUTE && left > 2 * MINUTE);
    pill.classList.toggle('danger', left <= 2 * MINUTE);
  }

  function tick() {
    renderTimer();
    if (timeLeft() <= 0) grade(true);
  }

  // While paused the question is hidden, so nothing can be read or answered off the clock.
  function setPaused(on) {
    if (on) {
      exam.leftMs = timeLeft();
      exam.endsAt = null;
    } else {
      exam.endsAt = Date.now() + exam.leftMs;
    }
    $('view-exam').classList.toggle('paused', on);
    $('exam-timer-btn').setAttribute('aria-label', on ? 'Timer paused. Resume' : 'Pause timer');
  }

  // ---------- rendering ----------

  function renderQuestion() {
    const q = exam.qs[exam.i];
    const a = exam.answers[exam.i];
    const last = exam.i === exam.qs.length - 1;
    $('exam-counter').textContent = 'Q ' + (exam.i + 1) + ' / ' + exam.qs.length;
    $('exam-badges').innerHTML = C.badgesHtml(q);
    $('exam-stem').innerHTML = C.fmt(q.stem);
    $('exam-code').classList.toggle('hidden', !q.code);
    $('exam-code').firstElementChild.textContent = q.code ? C.cleanCode(q.code) : '';

    // Same markup as the practice quiz, so the two look alike.
    if (q.format === 'match') {
      const options = '<option value="">Choose a letter</option>' + q.descs.map((d, i) =>
        '<option value="' + i + '">' + C.LETTERS[i] + '. ' + C.esc(d.replace(/`/g, '')) + '</option>').join('');
      $('exam-choices').innerHTML =
        '<ol class="match-descs" type="A">' + q.descs.map((d) => '<li>' + C.fmt(d) + '</li>').join('') + '</ol>' +
        '<div class="match-list">' + q.terms.map((t) =>
          '<div class="match-row"><span class="match-term">' + C.fmt(t) + '</span>' +
          '<select class="match-select" aria-label="Match for ' + C.esc(t.replace(/[`"]/g, '')) + '">' + options + '</select></div>').join('') +
        '</div>';
      if (a) $('exam-choices').querySelectorAll('select').forEach((s, t) => { s.value = a[t] == null ? '' : a[t]; });
    } else {
      $('exam-choices').innerHTML = C.choicesOf(q).map((c, i) =>
        '<button type="button" class="choice-btn' + (i === a ? ' selected' : '') + '" data-choice="' + i +
        '" aria-pressed="' + (i === a) + '">' +
        '<span class="choice-letter">' + C.LETTERS[i] + '</span><span>' + C.fmt(c) + '</span></button>').join('');
    }

    $('exam-prev').disabled = exam.i === 0;
    // On the last question, Next opens the navigator so blanks and flags are easy to find.
    $('exam-next').textContent = last ? 'Review' : 'Next →';
    renderStatus();
    window.scrollTo(0, 0);
  }

  // Everything that depends on answers and flags: the counts, the flag button and the navigator.
  function renderStatus() {
    const flagged = exam.flags[exam.i];
    $('exam-answered-count').textContent = exam.qs.filter((q, k) => isAnswered(k)).length;
    $('exam-total-count').textContent = exam.qs.length;
    $('exam-flag').classList.toggle('flagged', flagged);
    $('exam-flag').setAttribute('aria-pressed', flagged);
    $('exam-flag').lastElementChild.textContent = flagged ? 'Flagged' : 'Flag';
    $('exam-nav-grid').innerHTML = exam.qs.map((q, k) =>
      '<button type="button" class="nav-cell' + (isAnswered(k) ? ' answered' : '') +
      (k === exam.i ? ' current' : '') + (exam.flags[k] ? ' flagged' : '') + '" data-q="' + k +
      '" aria-label="Question ' + (k + 1) + (isAnswered(k) ? ', answered' : ', not answered') +
      (exam.flags[k] ? ', flagged' : '') + '">' + (k + 1) + '</button>').join('');
  }

  function go(k) {
    exam.i = k;
    renderQuestion();
  }

  // ---------- grading ----------

  function submit() {
    if (!exam) return;
    const blank = exam.qs.filter((q, k) => !isAnswered(k)).length;
    if (blank && !window.confirm(blank + (blank === 1 ? ' question is' : ' questions are') +
      ' still blank and will be marked wrong. Submit anyway?')) return;
    grade(false);
  }

  function grade(timedOut) {
    const qs = exam.qs;
    const totalSec = exam.totalMs / 1000;
    const usedSec = totalSec - Math.ceil(timeLeft() / 1000);
    let blank = 0;
    const results = qs.map((q, k) => {
      const given = exam.answers[k];
      const right = C.rightAnswer(q);
      const correct = isAnswered(k) &&
        (q.format === 'match' ? given.every((g, t) => g === right[t]) : given === right);
      // Blank questions (and half-filled matching) are marked wrong but not saved to progress.
      if (isAnswered(k)) C.record(q.id, correct);
      else blank++;
      return { given: given, correct: correct };
    });
    stop();
    C.showResults({
      title: 'Exam complete',
      qs: qs,
      results: results,
      meta: (timedOut ? 'Time ran out. ' : '') +
        'Time used: ' + clock(usedSec) + ' of ' + clock(totalSec) + '.' +
        (blank ? ' ' + blank + (blank === 1 ? ' question was' : ' questions were') + ' left blank and marked wrong.' : ''),
    });
  }

  // ---------- wiring ----------

  // The real size of each preset, which depends on what the bank holds.
  document.querySelectorAll('#exam-presets .preset-card').forEach((card) => {
    const n = PRESETS[card.dataset.preset]().length;
    card.querySelector('.preset-tag').textContent = n
      ? n + (n === 1 ? ' Q' : ' Qs') + ' · ' + n * MIN_PER_Q + ' min'
      : 'No questions yet';
    card.disabled = !n;
  });

  $('exam-presets').addEventListener('click', (e) => {
    const card = e.target.closest('.preset-card');
    if (!card) return;
    document.querySelectorAll('#exam-presets .preset-card').forEach((c) => c.classList.toggle('active', c === card));
  });
  $('btn-start-exam').addEventListener('click', start);

  // Shown in place of the question while the clock is paused.
  document.querySelector('#view-exam .exam-bar').insertAdjacentHTML('afterend',
    '<div class="exam-paused-note"><h3>Exam paused</h3>' +
    '<p>The clock is stopped. The question is hidden until you resume.</p>' +
    '<button id="exam-resume" class="btn-primary" type="button">Resume</button></div>');
  $('exam-resume').addEventListener('click', () => setPaused(false));
  $('exam-timer-btn').setAttribute('aria-label', 'Pause timer');
  $('exam-timer-btn').addEventListener('click', () => setPaused(exam.endsAt != null));

  $('exam-choices').addEventListener('click', (e) => {
    const btn = e.target.closest('.choice-btn');
    if (!btn) return;
    exam.answers[exam.i] = Number(btn.dataset.choice);
    $('exam-choices').querySelectorAll('.choice-btn').forEach((b) => {
      b.classList.toggle('selected', b === btn);
      b.setAttribute('aria-pressed', b === btn);
    });
    renderStatus();
  });
  $('exam-choices').addEventListener('change', () => {
    const picks = Array.from($('exam-choices').querySelectorAll('select'), (s) => (s.value === '' ? null : Number(s.value)));
    exam.answers[exam.i] = picks.some((v) => v != null) ? picks : null;
    renderStatus();
  });

  $('exam-prev').addEventListener('click', () => go(exam.i - 1));
  $('exam-next').addEventListener('click', () => {
    if (exam.i === exam.qs.length - 1) $('modal-grid').classList.remove('hidden');
    else go(exam.i + 1);
  });
  $('exam-flag').addEventListener('click', () => {
    exam.flags[exam.i] = !exam.flags[exam.i];
    renderStatus();
  });

  $('exam-grid-toggle').addEventListener('click', () => $('modal-grid').classList.remove('hidden'));
  $('exam-nav-grid').addEventListener('click', (e) => {
    const cell = e.target.closest('.nav-cell');
    if (!cell) return;
    $('modal-grid').classList.add('hidden');
    go(Number(cell.dataset.q));
  });

  $('exam-submit-top').addEventListener('click', submit);
  $('exam-submit-modal').addEventListener('click', submit);
  $('exam-abandon').addEventListener('click', () => {
    if (!window.confirm('Exit without grading? Your answers will be lost.')) return;
    stop();
    C.show('home');
  });

  // Leaving the exam any other way (the brand button, for example) drops it.
  document.addEventListener('cs149:view', (e) => {
    if (e.detail !== 'exam') stop();
  });

  C.registerMode('exam', { start: start });
})();
