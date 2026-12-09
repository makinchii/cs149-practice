# CS 149 Practice

A study app for the CS 149 (Operating Systems) final: practice quiz, flashcards and a timed exam, with filters by topic and question type. It runs in the browser on a phone or a laptop. Nothing to install and no sign-in.

Missed and starred questions are saved in the browser, so they stay on the device you used.

This is an unofficial study aid. The questions are not from the real exam.

## Run it locally

```
python -m http.server 8149
```

Then open `http://localhost:8149`.

## Files

- `index.html`, `styles.css`: the page and its look
- `app.js`: home screen, practice quiz, results, saved progress
- `flashcards.js`, `exam.js`: the other two modes
- `questions.js`: the question bank
