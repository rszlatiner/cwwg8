// Module scores, course standing, levels. Works in browser and node.
(function () {
  const R = (typeof require !== 'undefined' && typeof module !== 'undefined') ? require('./rubric.js') : window.Rubric;
  const stem = w => w.toLowerCase().replace(/(ing|ed|es|s|ly)$/, '');

  function vocabScore(mod, sentences) {
    let ok = 0;
    for (const v of mod.vocab) {
      const s = (sentences?.[v[0]] || '').trim(); if (!s) continue;
      const hasWord = v[0].includes(' ') ? s.toLowerCase().includes(v[0].toLowerCase()) : R.words(s).some(x => stem(x) === stem(v[0]) || (stem(v[0]).length > 3 && x.startsWith(stem(v[0]))));
      const copied = [v[3], v[4], v[2]].some(e => e && s.toLowerCase().replace(/\W/g, '') === e.toLowerCase().replace(/\W/g, ''));
      if (hasWord && R.wc(s) >= 6 && !copied) ok++;
    }
    return ok / mod.vocab.length;
  }
  function quizScore(mod, answers) { let c = 0; mod.quiz.forEach((q, i) => { if (answers?.[i] === q.a) c++; }); return c / mod.quiz.length; }
  function stepsScore(mod, steps) {
    if (!mod.steps.length) return 1; let t = 0;
    for (const s of mod.steps) { const n = R.wc(steps?.[s.id] || ''); t += Math.min(1, n / s.min); }
    return t / mod.steps.length;
  }
  function moduleTotal(mod, d) {
    d = d || {}; const f = d.final?.score ?? 0; const q = quizScore(mod, d.quiz), v = vocabScore(mod, d.vocab), s = stepsScore(mod, d.steps);
    const parts = { final: f, quiz: Math.round(q * 100), vocab: Math.round(v * 100), steps: Math.round(s * 100) };
    const total = Math.round(f * 0.6 + parts.quiz * 0.15 + parts.vocab * 0.15 + parts.steps * 0.1);
    return { parts, total };
  }
  function effective(mod, d, review) { const t = moduleTotal(mod, d); return review && typeof review.score === 'number' ? { ...t, total: review.score, tutor: true } : t; }

  const LEVELS = [[0, 'Apprentice', '🌱'], [300, 'Wordsmith', '✏️'], [800, 'Storyteller', '📖'], [1400, 'Plot Weaver', '🧵'], [2000, 'Author', '🖋️'], [2600, 'Master Writer', '👑']];
  function level(xp) { let i = 0; LEVELS.forEach((l, k) => { if (xp >= l[0]) i = k; }); const cur = LEVELS[i], nx = LEVELS[i + 1] || null; return { name: cur[1], icon: cur[2], at: cur[0], next: nx ? { name: nx[1], icon: nx[2], at: nx[0] } : null, all: LEVELS.map(l => ({ at: l[0], name: l[1], icon: l[2] })) }; }

  const UNIT_BADGES = { 1: ['Voice Finder', '🎙️'], 2: ['Character Crafter', '🎭'], 3: ['Secret Keeper', '🗝️'], 4: ['World Builder', '🌍'], 5: ['Plot Weaver', '🧵'], 6: ['Big Thinker', '💡'] };
  // Achievements are worked out from saved data, so nothing extra needs storing.
  function badges(mods, progress, reviews, free) {
    reviews = reviews || {}; free = free || [];
    const rows = mods.map(m => ({ m, d: progress[m.week] })).filter(x => x.d?.final).map(x => ({ ...x, e: effective(x.m, x.d, reviews[x.m.week]) }));
    const core = rows.filter(r => !r.m.bonus); const scores = core.map(r => r.e.total);
    const weeksDone = new Set(core.map(r => r.m.week)); const coreMods = mods.filter(m => !m.bonus);
    let streak = 0, best = 0; coreMods.slice().sort((a, b) => a.week - b.week).forEach(m => { if (weeksDone.has(m.week)) { streak++; best = Math.max(best, streak); } else streak = 0; });
    const chk = id => rows.some(r => (r.d.final.rubric?.checks || []).some(c => c.id === id && c.pct >= 90));
    const count = (f) => rows.filter(f).length;
    const B = [];
    const add = (id, name, icon, desc, earned, tier, prog) => B.push({ id, name, icon, desc, earned: !!earned, tier: tier || 1, prog: prog ? [Math.min(prog[0], prog[1]), prog[1]] : null });
    const n80 = scores.filter(x => x >= 80).length, nQuiz = count(r => quizScore(r.m, r.d.quiz) === 1), nVocab = count(r => vocabScore(r.m, r.d.vocab) === 1), nClear = count(r => r.d.final.integrity?.level === 'Clear');
    add('first', 'First Words', '🌟', 'Finish your first weekly piece.', rows.length >= 1);
    add('streak3', 'Three in a Row', '🔥', 'Finish 3 weeks in a row.', best >= 3, 1, [best, 3]);
    add('streak8', 'Unstoppable', '⚡', 'Finish 8 weeks in a row.', best >= 8, 2, [best, 8]);
    add('score80', 'Rising Star', '⭐', 'Score 80 or more on a weekly piece.', scores.some(x => x >= 80));
    add('score90', 'Sharp Pen', '🏅', 'Score 90 or more on a weekly piece.', scores.some(x => x >= 90), 2);
    add('hat', 'Hat Trick', '🎩', 'Score 80 or more three times.', n80 >= 3, 2, [n80, 3]);
    add('quiz', 'Quiz Whiz', '🧠', 'Get a perfect quiz in 5 different weeks.', nQuiz >= 5, 1, [nQuiz, 5]);
    add('words', 'Word Collector', '📚', 'Use all 6 vocabulary words well in 3 different weeks.', nVocab >= 3, 1, [nVocab, 3]);
    add('words2', 'Walking Dictionary', '📕', 'Use all 6 vocabulary words well in 10 different weeks.', nVocab >= 10, 2, [nVocab, 10]);
    add('sense', 'Five Senses', '👃', 'Score 90% or more for sensory detail in a piece.', chk('sensory'));
    add('show', 'Show, Don’t Tell', '🎬', 'Score 90% or more for showing instead of telling.', chk('telling'));
    add('verbs', 'Verb Power', '💪', 'Score 90% or more for strong verbs.', chk('strongverbs'));
    add('talk', 'Dialogue Ace', '💬', 'Score 90% or more for dialogue.', chk('dialogue'));
    add('hook', 'Hook Master', '🪝', 'Score 90% or more for a strong opening.', chk('hook'));
    add('revise', 'Reviser', '♻️', 'Revise and resubmit a piece.', rows.some(r => (r.d.final.attempts || 0) >= 2));
    add('own', 'Own Words', '✍️', 'Have 5 pieces marked Clear (typed by you).', nClear >= 5, 1, [nClear, 5]);
    add('pick', 'Tutor’s Pick', '🏆', 'Your tutor gives a piece 90 or more.', rows.some(r => reviews[r.m.week] && reviews[r.m.week].score >= 90), 2);
    add('free1', 'Free Spirit', '🦋', 'Finish a free-write piece.', free.length >= 1);
    add('free5', 'Storyteller at Heart', '🔖', 'Finish 5 free-write pieces.', free.length >= 5, 2, [free.length, 5]);
    add('long', 'Marathon Writer', '📜', 'Write a free piece of 400 words or more.', free.some(x => (x.words || 0) >= 400), 2);
    add('bonus', 'Explorer', '🧭', 'Finish a bonus lesson.', rows.some(r => r.m.bonus));
    Object.entries(UNIT_BADGES).forEach(([u, [n, ic]]) => { const ms = coreMods.filter(m => String(m.unit) === u); add('unit' + u, n, ic, 'Finish every week in Unit ' + u + '.', ms.length > 0 && ms.every(m => weeksDone.has(m.week)), 2, [ms.filter(m => weeksDone.has(m.week)).length, ms.length]); });
    add('all', 'Course Complete', '🎓', 'Finish all 32 weeks.', coreMods.length > 0 && coreMods.every(m => weeksDone.has(m.week)), 3, [weeksDone.size, coreMods.length]);
    return B;
  }
  // progress: {modId: doc}, reviews: {modId: {score}}, mods: MODULES, currentWeek (tutor setting)
  function standing(mods, progress, reviews, free, currentWeek, totalWeeks) {
    const core = mods.filter(m => !m.bonus); let done = 0, sum = 0, xp = 0; const skill = {}; let flagged = 0;
    for (const m of mods) {
      const d = progress[m.week]; if (!d?.final) continue; const e = effective(m, d, reviews?.[m.week]);
      xp += e.total; if (!m.bonus) { done++; sum += e.total; }
      (d.final.rubric?.checks || []).forEach(c => { (skill[c.id] ||= { label: c.label, n: 0, t: 0 }); skill[c.id].n++; skill[c.id].t += c.pct; });
      if (d.final.integrity?.level === 'Review') flagged++;
    }
    const freePts = (free || []).reduce((a, b) => a + Math.round((b.score || 0) / 5), 0); xp += freePts;
    const avg = done ? Math.round(sum / done) : null;
    const expected = Math.min(currentWeek || 1, totalWeeks); const gap = done - expected;
    const status = done === 0 && expected <= 1 ? 'Just starting' : gap >= 1 ? 'Ahead' : gap >= -1 ? 'On track' : 'Behind';
    const sk = Object.values(skill).map(s => ({ label: s.label, pct: Math.round(s.t / s.n) })).sort((a, b) => b.pct - a.pct);
    return { skills: sk, done, expected, avg, status, xp, level: level(xp), strengths: sk.slice(0, 3), focus: sk.filter(s => s.pct < 70).slice(-3).reverse(), flagged, freePts, total: core.length };
  }
  const api = { badges, LEVELS, vocabScore, quizScore, stepsScore, moduleTotal, effective, standing, level };
  if (typeof module !== 'undefined') module.exports = api; else window.Scoring = api;
})();
