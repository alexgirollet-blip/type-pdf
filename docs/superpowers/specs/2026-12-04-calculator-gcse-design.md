# Calculator, maths features and GCSE paper bank — design

## Why
TypePDF is used for A-level and (I)GCSE maths/physics papers. Students sit those papers with a Casio ClassWiz
(or a graphing calculator) on the desk, so the calculator they already know should be one tap away, behave like
the real one, and save time by talking to the page. One user is GCSE, so the paper finder needs GCSE/IGCSE papers.

## Goals
- A calculator panel: floating and draggable, can dock as a side panel, can minimise; mostly out of the way.
- Five models on one engine: **fx-991EX** (default), fx-991CW, fx-83GTX, fx-CG50, TI-84 Plus CE. Each with its own
  key layout, colours and menus, working like the real thing (SHIFT/ALPHA, Ans/PreAns, natural textbook input with
  fraction/root/power boxes, exact fraction and surd answers, S⇔D, STO/RCL with A–F, x, y, M, CALC, SOLVE, ∫, d/dx, Σ).
- Modes: Calculate, Complex, Equation (simultaneous 2–4 unknowns, polynomial degree 2–4), Inequality, Table,
  Statistics (1-var and regressions), Distribution (normal / binomial / Poisson, PD, CD, inverse normal),
  Vector, Matrix, Ratio. Graphing on the CG50 and TI-84 (Y=, window, zoom, trace, roots / min / max / intersect).
- Keyboard typing into the calculator.
- Linked to the page: insert the result into the answer box you were typing in; send selected text into the
  calculator; history of calculations, each one insertable.
- Maths working in typed answers understands variables: after `x = 3`, `2x + 1` suggests `= 7`.
- Paper finder: an A level / GCSE switch (A level by default, remembered); GCSE mode lists all PMT GCSE and IGCSE
  subjects with tier (Foundation / Higher) and IGCSE tags, plus a one-tap "Edexcel IGCSE Maths A" preset.
- Maths papers are detected (title, spec codes, words on the first pages) and switch on the calculator button,
  maths working and the calculator's auto-open.

## Non-goals
- Bit-exact emulation of Casio / TI firmware (we cannot use their ROMs); behaviour and look are modelled closely.
- Spreadsheet and Base-N modes, programs, CAS.

## Approaches considered
1. **Wrap real ROM emulators** — most faithful, but needs copyrighted ROMs: ruled out.
2. **One shared engine + per-model skins and menu flows** (chosen): one tested maths core, each model a layout
   + menu definition, so the five feel different while sharing correctness.
3. **One generic calculator with themes** — quick, but would not feel like any real model.

## Decisions (builder's calls)
- Code in `public/calc/`: `engine.js` (parser, evaluator, exact-form recognition, solvers, stats — pure, tested in
  Node), `ui.js` (input editor, screens, skins, page link), `calc.css`.
- Exact results: evaluated in floating point, then recognised as a fraction, surd (p + q√r)/s or π multiple with
  tight tolerances, as the ClassWiz shows them; S⇔D toggles.
- Priorities follow the ClassWiz manual: implicit multiplication has the same priority as × and ÷; −2² = −4.
- Model names identify what is modelled; no manufacturer logos.
