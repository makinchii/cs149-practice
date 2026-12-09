// CS 149 practice app: flashcards.
// The student grades each card themselves, so nothing here touches the saved stats.
(function () {
  'use strict';

  const C = window.CS149;
  const $ = C.$;
  const view = $('view-flashcards');
  const card = $('fc-card');

  // deck: every card in this session.
  // queue: the cards not yet marked Got It. queue[0] is the card on screen.
  // learning: ids marked Still Learning and not marked Got It since.
  let deck = [];
  let queue = [];
  let learning = new Set();

  // ---------- markup added to #view-flashcards ----------

  // A slot for the star toggle, on the same line as the front badges.
  const starSlot = document.createElement('span');
  (function () {
    const badges = $('fc-front-badges');
    const top = document.createElement('div');
    top.className = 'q-card-top';
    badges.parentNode.insertBefore(top, badges);
    top.appendChild(badges);
    top.appendChild(starSlot);
  })();

  // Shown in place of the card when every card is done (the view gets .fc-complete).
  const done = document.createElement('div');
  done.className = 'fc-done';
  done.innerHTML =
    '<h2>Deck complete</h2>' +
    '<p id="fc-done-line"></p>' +
    '<div class="fc-done-actions">' +
    '<button id="fc-again" class="btn-primary" type="button">Study again</button>' +
    '<button id="fc-done-setup" class="btn-secondary" type="button">Back to setup</button>' +
    '</div>';
  view.querySelector('.fc-stage').after(done);

  // ---------- rendering ----------

  function renderProgress() {
    const total = deck.length;
    const got = total - queue.length;
    $('fc-counter').textContent = 'Card ' + Math.min(got + 1, total) + ' / ' + total;
    $('fc-got').textContent = got + ' Got it';
    $('fc-learning').textContent = learning.size + ' Learning';
    $('fc-progress-fill').style.width = (got / total * 100) + '%';
  }

  // What goes under the stem on the front. A matching card always lists its terms,
  // because without them there is nothing to answer.
  function renderFrontChoices() {
    const q = queue[0];
    const all = $('fc-show-choices').checked;
    let html = '';
    if (q.format === 'match') {
      html = '<ul class="fc-terms">' + q.terms.map((t) => '<li>' + C.fmt(t) + '</li>').join('') + '</ul>';
      if (all) {
        html += '<ol class="match-descs" type="A">' +
          q.descs.map((d) => '<li>' + C.fmt(d) + '</li>').join('') + '</ol>';
      }
    } else if (all) {
      html = C.choicesOf(q).map((c, i) =>
        '<div class="fc-choice-item">' +
        (q.format === 'mc' ? '<strong>' + C.LETTERS[i] + '.</strong> ' : '') + C.fmt(c) + '</div>').join('');
    }
    $('fc-front-choices').innerHTML = html;
  }

  // Show queue[0] front side up, or the completion state when the queue is empty.
  function showCard() {
    const q = queue[0];
    renderProgress();
    view.classList.toggle('fc-complete', !q);
    if (!q) {
      const total = deck.length;
      $('fc-done-line').textContent = (total === 1 ? '1 card' : 'All ' + total + ' cards') + ' marked Got it.';
      $('fc-again').focus({ preventScroll: true });
      return;
    }

    // Turn back to the front with no animation, so the next answer never shows on the way.
    card.classList.add('fc-instant');
    card.classList.remove('flipped');
    void card.offsetWidth;
    card.classList.remove('fc-instant');

    const badges = C.badgesHtml(q);
    $('fc-front-badges').innerHTML = badges;
    $('fc-back-badges').innerHTML = badges;
    starSlot.innerHTML = C.starHtml ? C.starHtml(q.id) : '';
    $('fc-stem').innerHTML = C.fmt(q.stem);
    $('fc-code').classList.toggle('hidden', !q.code);
    $('fc-code').firstElementChild.textContent = q.code ? C.cleanCode(q.code) : '';
    renderFrontChoices();

    $('fc-answer').innerHTML = C.answerHtml(q, C.rightAnswer(q));
    $('fc-answer').classList.toggle('is-match', q.format === 'match');
    $('fc-explanation').innerHTML = C.fmt(q.why);
    $('fc-study-ref').innerHTML = 'Review: ' + C.fmt(q.ref);
    window.scrollTo(0, 0);
  }

  // ---------- actions ----------

  function begin(questions) {
    deck = questions.slice();
    queue = deck.slice();
    learning = new Set();
    C.show('flashcards');
    showCard();
  }

  function flip() {
    if (!queue.length) return;
    card.classList.toggle('flipped');
    // Both faces start at the top of the card. If that is scrolled out of view, go back up.
    if (card.getBoundingClientRect().top < document.querySelector('.topbar').getBoundingClientRect().bottom) {
      window.scrollTo(0, 0);
    }
  }

  // Got It: the card is done. Still Learning: it goes to the back of the queue.
  function mark(got) {
    const q = queue.shift();
    if (!q) return;
    if (got) {
      learning.delete(q.id);
    } else {
      learning.add(q.id);
      queue.push(q);
    }
    showCard();
  }

  // ---------- wiring ----------

  card.addEventListener('click', (e) => {
    // The star, or anything else pressable inside the card, does its own job.
    if (e.target.closest('button, a, input, select, textarea, label')) return;
    flip();
  });
  $('fc-btn-flip').addEventListener('click', flip);

  // After a button press the focus moves to the card, so Space flips the next card
  // and does not press the same button again.
  $('fc-btn-got').addEventListener('click', () => { mark(true); card.focus({ preventScroll: true }); });
  $('fc-btn-learning').addEventListener('click', () => { mark(false); card.focus({ preventScroll: true }); });

  $('fc-show-choices').addEventListener('change', () => { if (queue.length) renderFrontChoices(); });
  $('fc-shuffle-now').addEventListener('click', () => {
    if (queue.length < 2) return;
    queue = C.shuffle(queue);
    showCard();
  });

  $('fc-exit').addEventListener('click', () => C.show('home'));
  $('fc-done-setup').addEventListener('click', () => C.show('home'));
  $('fc-again').addEventListener('click', () => begin(C.shuffle(deck)));

  // Keys: Space flips, Left is Still Learning, Right is Got It. Enter flips when the card has focus.
  document.addEventListener('keydown', (e) => {
    if (view.classList.contains('hidden') || !queue.length || e.repeat) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('.modal:not(.hidden)')) return;
    const t = e.target;
    // A focused button or checkbox handles Space itself.
    const onControl = t !== card && t.closest && t.closest('button, a, input, select, textarea');
    if (e.key === ' ' ? !onControl : (e.key === 'Enter' && t === card)) {
      e.preventDefault();
      flip();
    } else if (e.key === 'ArrowLeft') {
      mark(false);
    } else if (e.key === 'ArrowRight') {
      mark(true);
    }
  });

  C.registerMode('flashcards', { start: begin });
})();
