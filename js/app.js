(function () {
  const $ = s => document.querySelector(s), app = $('#app'), nav = $('#nav');
  const cfg = window.CW_CONFIG, MODS = window.MODULES.slice().sort((a, b) => (a.bonus ? 1 : 0) - (b.bonus ? 1 : 0) || a.week - b.week);
  const modId = m => m.bonus ? m.week : m.week; // week key (bonus use 'B1'/'B2' in week)
  const byId = id => MODS.find(m => String(m.week) === String(id));
  const UNIT_TITLES = { 1: 'Finding Your Voice', 2: 'Character, Dialogue & Empathy', 3: 'Character Development: Secrets, Cast & Backstory', 4: 'World Building', 5: 'Story Craft: Plot, Foreshadowing & Twists', 6: 'Big Ideas: Dystopia & Persuasive Writing', Bonus: 'Bonus' };
  const R = window.Rubric, S = window.Scoring, St = window.Store;
  let me = null, st = { progress: {}, reviews: {}, free: [], drafts: {}, settings: { currentWeek: 1 } }, guards = [], timer = null;
  document.getElementById('cname').textContent = cfg.courseName;

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
  const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3200); };
  const cleanup = () => { guards.forEach(g => g.destroy()); guards = []; clearInterval(timer); };
  const html = h => { cleanup(); app.innerHTML = h; window.scrollTo(0, 0); };
  const earnedIds = () => S.badges(MODS, st.progress, st.reviews, st.free).filter(b => b.earned).map(b => b.id);
  const xpNow = () => S.standing(MODS, st.progress, st.reviews, st.free, st.settings.currentWeek, cfg.totalWeeks).xp;
  function badgeWall(bs) { return '<div class="badges">' + bs.map(b => `<div class="badge ${b.earned ? 'on t' + b.tier : ''}" title="${esc(b.desc)}"><div class="bi">${b.earned ? b.icon : '🔒'}</div><div class="bn">${esc(b.name)}</div><div class="bd">${esc(b.desc)}</div></div>`).join('') + '</div>'; }
  function rankLadder(lv, xp) { return '<div class="ranks">' + lv.all.map(r => `<div class="rank ${xp >= r.at ? 'on' : ''} ${r.name === lv.name ? 'cur' : ''}"><div class="ri">${r.icon}</div><div class="rn">${esc(r.name)}</div><div class="rp">${r.at}+</div></div>`).join('') + '</div>'; }
  const pillFor = s => s === 'Ahead' || s === 'On track' ? 'ok' : s === 'Behind' ? 'bad' : '';
  const isOpen = (m, prog, cw) => !!(m.bonus || m.week <= (cw || 1) || prog[m.week - 1]?.final);
  const intPill = l => l === 'Clear' ? 'ok' : l === 'Review' ? 'bad' : l === 'Check' ? 'warn' : '';

  function setNav() {
    nav.innerHTML = me ? `<span class="muted small">${esc(me.display)}${me.role === 'tutor' ? ' (tutor)' : ''}</span> ` +
      (me.role === 'student' ? '<button class="ghost sm" data-go="home">Course</button><button class="ghost sm" data-go="progress">My progress</button><button class="ghost sm" data-go="free">Free write</button><button class="ghost sm" data-go="portfolio">Portfolio</button>' : '<button class="ghost sm" data-go="tutor">Students</button><button class="ghost sm" data-go="week">Week view</button>') +
      '<button class="ghost sm" data-go="out">Sign out</button>' : '';
    nav.querySelectorAll('[data-go]').forEach(b => b.onclick = async () => { const g = b.dataset.go; if (g === 'out') { await St.signOut(); me = null; setNav(); login(); } else go(g); });
  }
  function go(g, a) { ({ home, progress: progressView, free: freeWrite, portfolio, tutor: tutorHome, week: weekView, mod: moduleView, student: studentView })[g](a); }

  async function load() {
    st.settings = await St.settings();
    if (me.role === 'student') [st.progress, st.reviews, st.free, st.drafts] = await Promise.all([St.progress(me.uid), St.reviews(me.uid), St.free(me.uid), St.drafts(me.uid)]);
  }

  // ---------- LOGIN ----------
  function login(msg) {
    html(`<div class="card" style="max-width:420px;margin:30px auto"><h1>Welcome</h1><p class="muted">Sign in to continue your writing course.</p>
      ${St.live ? '' : '<div class="warn-box">Demo mode: progress is saved only in this browser. Tutor login: <b>tutor</b> / <b>' + esc(cfg.localTutorPassword) + '</b>. Class code: <b>' + esc(cfg.localClassCode) + '</b>.</div>'}
      <div id="msg" class="warn-box" style="display:${msg ? 'block' : 'none'}">${esc(msg || '')}</div>
      <label>Username</label><input id="u" autocomplete="username"><label>Password</label><input id="p" type="password" autocomplete="current-password">
      <div id="reg" style="display:none"><label>Your name (shown to your tutor)</label><input id="d"></div>
      <div id="codeBox" ${cfg.enableGoogle && St.live ? '' : 'style="display:none"'}><label>Class code <span class="muted small">(first time only)</span></label><input id="c"></div>
      <div class="row" style="margin-top:14px"><button id="in">Sign in</button><button class="ghost" id="mk">Create account</button></div>
      ${cfg.enableGoogle ? '<div class="row" style="margin-top:10px"><button class="ghost" id="g">Sign in with Google</button></div>' : ''}</div>`);
    let reg = false; const say = m => { const e = $('#msg'); e.style.display = 'block'; e.textContent = m; };
    const done = async u => { if (u.role === 'student' && u.archived) { await St.signOut(); me = null; return say('This account has been archived. Please ask your tutor.'); } me = u; setNav(); await load(); me.role === 'tutor' ? tutorHome() : home(); };
    $('#in').onclick = async () => { if (reg) { reg = false; $('#reg').style.display = 'none'; $('#codeBox').style.display = cfg.enableGoogle && St.live ? '' : 'none'; $('#mk').textContent = 'Create account'; return; } try { await done(await St.signIn($('#u').value, $('#p').value)); } catch (e) { say(e.message); } };
    $('#mk').onclick = async () => { if (!reg) { reg = true; $('#reg').style.display = ''; $('#codeBox').style.display = ''; $('#mk').textContent = 'Create my account'; $('#in').textContent = 'Back'; return; } try { await done(await St.signUp($('#u').value, $('#p').value, $('#d').value, $('#c').value || '')); } catch (e) { say(e.message); } };
    if ($('#g')) $('#g').onclick = async () => { try { await done(await St.google($('#c').value)); } catch (e) { say(e.message); } };
  }

  // ---------- HOME ----------
  function home() {
    const stn = S.standing(MODS, st.progress, st.reviews, st.free, st.settings.currentWeek, cfg.totalWeeks);
    const lv = stn.level, nextPct = lv.next ? Math.min(100, Math.round(100 * (stn.xp - lv.at) / (lv.next.at - lv.at))) : 100; const bs = S.badges(MODS, st.progress, st.reviews, st.free);
    let units = {}; MODS.forEach(m => (units[m.bonus ? 'Bonus' : 'Unit ' + m.unit] ||= []).push(m));
    html(`<h1>Hello, ${esc(me.display)}</h1>${st.settings.className ? '<p class="muted small" style="margin-top:-8px">' + esc(st.settings.className) + ' • <a href="#" id="gp">See my progress →</a></p>' : '<p class="small" style="margin-top:-8px"><a href="#" id="gp">See my progress →</a></p>'}
    <div class="card"><div class="row"><div class="grow"><div class="muted small">Course standing</div><div class="row"><span class="pill ${pillFor(stn.status)}">${stn.status}</span><span>${stn.done} of ${stn.total} weeks written • class is at week ${st.settings.currentWeek}</span></div>
      <div style="margin-top:8px"><b>${lv.icon} ${esc(lv.name)}</b> <span class="muted small">• ${stn.xp} points${lv.next ? ' • next rank: ' + lv.next.icon + ' ' + esc(lv.next.name) + ' at ' + lv.next.at + ' points (' + (lv.next.at - stn.xp) + ' to go)' : ' • top rank!'}</span></div><div class="bar"><i style="width:${nextPct}%"></i></div></div>
      <div style="text-align:center"><div class="score">${stn.avg ?? '–'}</div><div class="muted small">average score</div></div></div>
      ${stn.strengths.length ? '<p class="small"><b>Strong at:</b> ' + stn.strengths.map(s => esc(s.label)).join('; ') + '</p>' : ''}
      ${stn.focus.length ? '<p class="small"><b>Keep practising:</b> ' + stn.focus.map(s => esc(s.label)).join('; ') + '</p>' : ''}</div>
    <div class="card"><h3 style="margin-top:0">Ranks</h3>${rankLadder(lv, stn.xp)}<h3>Badges <span class="muted small">${bs.filter(b => b.earned).length} of ${bs.length} earned</span></h3>${badgeWall(bs)}</div>
    ${Object.entries(units).map(([u, ms]) => `<h2>${u === 'Bonus' ? 'Bonus' : u + ': ' + esc(UNIT_TITLES[ms[0].unit] || '')}</h2><div class="grid">${ms.map(m => {
      const d = st.progress[m.week], locked = !isOpen(m, st.progress, st.settings.currentWeek), e = d?.final ? S.effective(m, d, st.reviews[m.week]) : null;
      return `<div class="mod ${locked ? 'locked' : ''}" data-m="${m.week}"><div class="wk">${m.bonus ? 'Bonus' : 'Week ' + m.week}</div><div class="t">${esc(m.title)}</div>
        <div style="margin-top:6px">${locked ? '<span class="pill">🔒 Finish week ' + (m.week - 1) + ' to unlock</span>' : e ? '<span class="pill ok">Score ' + e.total + (e.tutor ? ' • tutor' : '') + '</span>' : d ? '<span class="pill warn">In progress</span>' : '<span class="pill">Not started</span>'}</div></div>`;
    }).join('')}</div>`).join('')}`);
    $('#gp').onclick = e => { e.preventDefault(); progressView(); };
    app.querySelectorAll('.mod:not(.locked)').forEach(el => el.onclick = () => moduleView(el.dataset.m));
    app.querySelectorAll('.mod.locked').forEach(el => el.onclick = () => toast('Finish week ' + (el.dataset.m - 1) + ' first and this week opens straight away.'));
  }

  // ---------- MODULE ----------
  function moduleView(id, stage) {
    const m = byId(id), d = st.progress[m.week] || {}; window.__cur = m.week;
    const stages = ['Learn', 'Words', 'Quiz', 'Warm-ups', 'Write', 'Results'];
    stage = stage ?? (d.final ? 5 : 0);
    const tabs = `<div class="steps">${stages.map((s, i) => `<button class="${i === stage ? 'on' : ''}" data-st="${i}">${i + 1}. ${s}</button>`).join('')}</div>`;
    const head = `<button class="ghost sm" id="back">← Course</button><h1>${m.bonus ? 'Bonus' : 'Week ' + m.week}: ${esc(m.title)}</h1><p class="muted">${esc(m.goal)}</p>${tabs}`;
    const stepsDone = m.steps.every(s => R.wc((d.steps || {})[s.id] || '') >= s.min);
    let body = '';
    if (stage === 0) body = `<div class="card">${m.lesson.map(p => `<p>${md(p)}</p>`).join('')}<div class="weak"><b>Weaker:</b><br>${md(m.weak)}</div><div class="strong"><b>Stronger:</b><br>${md(m.strong)}</div></div><button data-next>Next: Words →</button>`;
    if (stage === 1) body = `<p class="muted">Write your own sentence (6+ words) for each word. Don't copy the examples.</p>${m.vocab.map(v => `<div class="card"><b>${esc(v[0])}</b> <i class="muted">(${esc(v[1])})</i> — ${esc(v[2])}${v[5] ? `<div class="small"><i>Clue:</i> ${esc(v[5])}</div>` : ''}<div class="small muted">e.g. ${esc(v[3])}<br>e.g. ${esc(v[4])}</div><input class="gv" data-w="${esc(v[0])}" value="${esc((d.vocab || {})[v[0]] || '')}" placeholder="Your sentence using “${esc(v[0])}”"></div>`).join('')}<button id="sv">Save words</button> <button class="ghost" data-next>Next: Quiz →</button>`;
    if (stage === 2) { const a = d.quiz || {}; body = m.quiz.map((q, i) => `<div class="card"><b>${i + 1}. ${md(q.q)}</b>${q.o.map((o, j) => `<label class="opt ${a[i] === j ? (d.quizDone ? (j === q.a ? 'right' : 'wrong') : 'sel') : (d.quizDone && j === q.a ? 'right' : '')}"><input type="radio" name="q${i}" value="${j}" ${a[i] === j ? 'checked' : ''} ${d.quizDone ? 'disabled' : ''} style="width:auto"> ${esc(o)}</label>`).join('')}${d.quizDone ? `<p class="small muted">${md(q.why)}</p>` : ''}</div>`).join('') + (d.quizDone ? '<button data-next>Next: Warm-ups →</button>' : '<button id="qs">Check answers</button>'); }
    if (stage === 3) body = `<p class="muted">Short writing steps that build your final piece. Type your own words.</p>${m.steps.map(s => `<div class="card"><b>${esc(s.title)}</b><p>${md(s.prompt)}</p><textarea class="gs" data-id="${s.id}">${esc((d.steps || {})[s.id] || '')}</textarea><div class="wc"><span class="swc"></span> / ${s.min}+ words</div></div>`).join('')}<button id="ss">Save</button> <button class="ghost" data-next>${stepsDone ? 'Next: Write →' : 'Next →'}</button>`;
    if (stage === 4) { const f = m.final, dr = st.drafts[m.week]?.text || ''; body = `<div class="card"><h2 style="margin-top:0">${esc(f.title)}</h2><p>${md(f.prompt)}</p><p class="small muted">${f.min}–${f.max} words • about ${f.minutes} minutes. Pasting is turned off, and the editor records how your piece was typed. Write it yourself. ${stepsDone ? '' : '<b>Finish the warm-ups first for the best score.</b>'}</p>
      <div id="gw" class="warn-box" style="display:none"></div><textarea id="fin" class="big">${esc(dr)}</textarea><div class="wc"><span id="fwc">0</span> words • <span id="tm">0:00</span></div>
      <div class="row"><button id="fs">Submit for scoring</button><button class="ghost" id="fd">Save draft</button></div></div>`; }
    if (stage === 5) body = d.final ? results(m, d) : '<div class="card">Nothing submitted yet. Finish step 5 to see your score.</div>';
    html(head + body);
    $('#back').onclick = home; app.querySelectorAll('[data-st]').forEach(b => b.onclick = () => moduleView(id, +b.dataset.st));
    app.querySelectorAll('[data-next]').forEach(b => b.onclick = () => moduleView(id, stage + 1));
    const save = async patch => { st.progress[m.week] = await St.saveProgress(me.uid, m.week, patch); return st.progress[m.week]; };
    if (stage === 1) $('#sv').onclick = async () => { const v = {}; app.querySelectorAll('.gv').forEach(i => v[i.dataset.w] = i.value); await save({ vocab: v }); toast('Saved'); };
    if (stage === 1) app.querySelectorAll('.gv').forEach(i => guards.push(Guard.attach(i, null, toast)));
    if (stage === 2 && !d.quizDone) $('#qs').onclick = async () => { const a = {}; m.quiz.forEach((q, i) => { const c = app.querySelector(`input[name=q${i}]:checked`); if (c) a[i] = +c.value; }); if (Object.keys(a).length < m.quiz.length) return toast('Answer every question first.'); await save({ quiz: a, quizDone: true }); moduleView(id, 2); };
    if (stage === 3) {
      const upd = () => app.querySelectorAll('.gs').forEach(t => t.parentElement.querySelector('.swc').textContent = R.wc(t.value));
      app.querySelectorAll('.gs').forEach(t => { guards.push(Guard.attach(t, null, toast)); t.oninput = upd; }); upd();
      $('#ss').onclick = async () => { const v = {}; app.querySelectorAll('.gs').forEach(t => v[t.dataset.id] = t.value); await save({ steps: v }); toast('Saved'); };
    }
    if (stage === 4) writeStage(m, d, save);
  }

  function writeStage(m, d, save) {
    const ta = $('#fin'), f = m.final, t0 = Date.now(); const g = Guard.attach(ta, st.drafts[m.week]?.tel, msg => { const w = $('#gw'); w.style.display = 'block'; w.textContent = msg; }); guards.push(g); g.reset(ta.value);
    const upd = () => { $('#fwc').textContent = R.wc(ta.value); }; ta.addEventListener('input', upd); upd();
    let base = st.drafts[m.week]?.elapsed || 0; timer = setInterval(() => { const s = Math.round(base + (Date.now() - t0) / 1000); $('#tm').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
    const draft = async () => { await St.saveDraft(me.uid, m.week, { text: ta.value, tel: g.tel, elapsed: Math.round(base + (Date.now() - t0) / 1000) }); st.drafts[m.week] = { text: ta.value, tel: g.tel }; };
    $('#fd').onclick = async () => { await draft(); toast('Draft saved'); };
    const auto = setInterval(() => { if (document.body.contains(ta) && ta.value) draft().catch(() => {}); else clearInterval(auto); }, 20000);
    $('#fs').onclick = async () => {
      const text = ta.value, n = R.wc(text); if (n < Math.max(30, f.min * 0.6)) return toast(`Write a little more first (at least ${Math.round(f.min * 0.6)} words).`);
      const bBefore = earnedIds(), xpBefore = xpNow(), lvBefore = S.level(xpBefore).name;
      g.tel.text = text; const plan = d.steps || {}; const rub = R.scorePiece(text, m, plan);
      const prior = Object.values(st.progress).filter(p => p.final?.fp).map(p => p.final.fp).pop();
      const integ = R.integrity(Object.assign({}, g.tel, { activeMs: Math.max(g.tel.activeMs, 0) }), text.length, prior);
      const delTel = Object.assign({}, g.tel); delete delTel.text;
      await save({ final: { text, words: n, score: rub.score, rubric: rub, integrity: integ, tel: delTel, fp: R.fingerprint(text), at: Date.now(), attempts: (d.final?.attempts || 0) + 1 } });
      clearInterval(auto); const nb = S.badges(MODS, st.progress, st.reviews, st.free).filter(b => b.earned && !bBefore.includes(b.id)); const lvAfter = S.level(xpNow()); st.celebrate = { badges: nb, rank: lvAfter.name !== lvBefore ? lvAfter : null }; toast('Submitted!'); moduleView(m.week, 5);
    };
  }

  function results(m, d) {
    const rev = st.reviews[m.week], e = S.effective(m, d, rev), f = d.final, r = f.rubric;
    const cel = st.celebrate; st.celebrate = null;
    const celeb = cel && (cel.badges.length || cel.rank) ? `<div class="celebrate">${cel.rank ? `<div class="cr">${cel.rank.icon} New rank: <b>${esc(cel.rank.name)}</b>!</div>` : ''}${cel.badges.map(b => `<div class="cb">${b.icon} New badge: <b>${esc(b.name)}</b> <span class="small muted">${esc(b.desc)}</span></div>`).join('')}</div>` : '';
    return `${celeb}<div class="card"><div class="row"><div><div class="score">${e.total}</div><div class="muted small">${e.tutor ? 'tutor score' : 'module score'}</div></div>
      <div class="grow small">Writing ${e.parts.final} • Quiz ${e.parts.quiz}% • Words ${e.parts.vocab}% • Warm-ups ${e.parts.steps}%<br>Your piece: ${f.words} words</div></div>
      ${rev?.comment ? `<div class="strong"><b>Your tutor says:</b><br>${md(rev.comment)}</div>` : '<p class="small muted">Your tutor will read this soon and may add a comment.</p>'}
      ${r.stars?.length ? '<h3>What worked</h3><ul>' + r.stars.map(s => `<li>${esc(s)}</li>`).join('') + '</ul>' : ''}
      ${r.wish ? `<h3>One thing to try next</h3><p>${esc(r.wish)}</p>` : ''}
      <h3>Craft checks</h3><table>${r.checks.map(c => `<tr><td>${esc(c.label)}</td><td style="width:90px"><div class="bar"><i style="width:${c.pct}%"></i></div></td><td class="small muted">${esc(c.detail || '')}</td></tr>`).join('')}</table>
      <p class="small muted">These checks count craft features such as sensory detail and sentence variety. They cannot judge how good or original your ideas are; your tutor does that.</p></div>
      <div class="card"><b>Your piece</b><div class="piece">${esc(f.text)}</div></div>
      <button class="ghost" id="rw">Revise and resubmit</button>
`;
  }
  document.addEventListener('click', e => { if (e.target.id === 'rw') { const cur = window.__cur; if (cur) { st.drafts[cur] = { text: st.progress[cur].final.text }; moduleView(cur, 4); } } });

  // ---------- FREE WRITE ----------
  function freeWrite() {
    html(`<h1>Free write</h1><p class="muted">Write anything you like: a story, poem, diary page, scene. You earn points for craft. Typing only, no pasting.</p>
      <div class="card"><label>Title</label><input id="ft"><label>Your writing</label><textarea id="fb" class="big"></textarea><div class="wc"><span id="fw">0</span> words</div><div id="gw" class="warn-box" style="display:none"></div><div id="fr"></div><button id="fg">Save and score</button></div>
      <h2>Earlier pieces</h2>${st.free.length ? st.free.map(x => `<div class="card"><b>${esc(x.title || 'Untitled')}</b> <span class="pill">Score ${x.score}</span> <span class="muted small">${new Date(x.at).toLocaleDateString()}</span>${x.comment ? `<div class="strong small"><b>Tutor:</b> ${md(x.comment)}</div>` : ''}<details><summary class="small">Read</summary><div class="piece">${esc(x.text)}</div></details></div>`).join('') : '<p class="muted">Nothing yet.</p>'}`);
    const ta = $('#fb'), g = Guard.attach(ta, null, m => { const w = $('#gw'); w.style.display = 'block'; w.textContent = m; }); guards.push(g); ta.oninput = () => $('#fw').textContent = R.wc(ta.value);
    $('#fg').onclick = async () => { const text = ta.value, n = R.wc(text); if (n < 40) return toast('Write at least 40 words first.'); const bB = earnedIds(); g.tel.text = text; const sc = R.scoreFree(text); const integ = R.integrity(g.tel, text.length, null); const tel = Object.assign({}, g.tel); delete tel.text; const e = { at: Date.now(), title: $('#ft').value, text, words: n, score: sc.score, rubric: sc, integrity: integ, tel }; await St.saveFree(me.uid, e); st.free.unshift(e); const nb = S.badges(MODS, st.progress, st.reviews, st.free).filter(b => b.earned && !bB.includes(b.id)); toast('Saved. Score ' + sc.score + (nb.length ? ' — New badge: ' + nb.map(b => b.icon + ' ' + b.name).join(', ') : '')); freeWrite(); };
  }

  // ---------- MY PROGRESS ----------
  const BADGE_GROUPS = [['Writing milestones', ['first', 'streak3', 'streak8', 'revise', 'bonus']], ['Scores', ['score80', 'score90', 'hat', 'pick', 'own']], ['Vocabulary and quizzes', ['quiz', 'words', 'words2']], ['Craft skills', ['sense', 'show', 'verbs', 'talk', 'hook']], ['Free writing', ['free1', 'free5', 'long']], ['Unit badges', ['unit1', 'unit2', 'unit3', 'unit4', 'unit5', 'unit6']], ['The big one', ['all']]];
  function badgeCard(b) { const p = !b.earned && b.prog ? Math.round(100 * b.prog[0] / b.prog[1]) : null; return `<div class="badge ${b.earned ? 'on t' + b.tier : ''}" title="${esc(b.desc)}"><div class="bi">${b.earned ? b.icon : '🔒'}</div><div class="bn">${esc(b.name)}</div><div class="bd">${esc(b.desc)}</div>${p !== null ? `<div class="bar thin"><i style="width:${p}%"></i></div><div class="bd">${b.prog[0]} of ${b.prog[1]}</div>` : ''}</div>`; }
  function progressView() {
    const stn = S.standing(MODS, st.progress, st.reviews, st.free, st.settings.currentWeek, cfg.totalWeeks);
    const lv = stn.level, pct = lv.next ? Math.min(100, Math.round(100 * (stn.xp - lv.at) / (lv.next.at - lv.at))) : 100;
    const bs = S.badges(MODS, st.progress, st.reviews, st.free), bmap = Object.fromEntries(bs.map(b => [b.id, b])), earned = bs.filter(b => b.earned).length;
    const core = MODS.filter(m => !m.bonus), fin = core.filter(m => st.progress[m.week]?.final).map(m => ({ m, e: S.effective(m, st.progress[m.week], st.reviews[m.week]) }));
    let best = 0, run = 0; core.forEach(m => { if (st.progress[m.week]?.final) { run++; best = Math.max(best, run); } else run = 0; });
    let cur = 0; for (let w = fin.length ? fin[fin.length - 1].m.week : 0; w >= 1 && st.progress[w]?.final; w--) cur++;
    const nextUp = core.find(m => !st.progress[m.week]?.final && isOpen(m, st.progress, st.settings.currentWeek));
    const almost = bs.filter(b => !b.earned && b.prog && b.prog[0] > 0).sort((a, b) => b.prog[0] / b.prog[1] - a.prog[0] / a.prog[1]).slice(0, 3);
    const fbk = Object.entries(st.reviews).filter(([, r]) => r && r.comment).sort((a, b) => (b[1].at || 0) - (a[1].at || 0))[0];
    const tile = (v, l) => `<div class="tile"><div class="tv">${v}</div><div class="tl">${l}</div></div>`;
    html(`<h1>My progress</h1>
    <div class="card hero"><div class="row"><div class="hi">${lv.icon}</div><div class="grow"><div class="muted small">Your rank</div><div class="hn">${esc(lv.name)}</div>
      <div class="bar"><i style="width:${pct}%"></i></div><div class="small muted" style="margin-top:4px">${stn.xp} points${lv.next ? ' • ' + (lv.next.at - stn.xp) + ' more to reach ' + lv.next.icon + ' ' + esc(lv.next.name) : ' • top rank reached!'}</div></div></div>
      <div style="margin-top:12px">${rankLadder(lv, stn.xp)}</div></div>
    <div class="tiles">${tile(stn.done + '<span class="small muted"> / ' + stn.total + '</span>', 'weeks finished')}${tile(stn.avg ?? '–', 'average score')}${tile(cur + (cur === 1 ? ' week' : ' weeks'), 'current streak' + (best > cur ? ' (best ' + best + ')' : ''))}${tile(st.free.length, 'free-write pieces')}${tile('<span class="pill ' + pillFor(stn.status) + '">' + stn.status + '</span>', 'compared with the class plan')}</div>
    ${nextUp ? `<div class="card row"><div class="grow"><div class="muted small">Up next</div><b>Week ${nextUp.week}: ${esc(nextUp.title)}</b></div><button id="nx" data-m="${nextUp.week}">Start</button></div>` : ''}
    <div class="card"><h3 style="margin-top:0">My scores, week by week</h3>${fin.length ? `<div class="chart">${fin.map(({ m, e }) => `<div class="col" title="Week ${m.week}: ${e.total}${e.tutor ? ' (tutor score)' : ''}"><div class="cv">${e.total}</div><div class="cb ${e.tutor ? 'tu' : ''}" style="height:${Math.max(4, e.total)}%"></div><div class="cl">${m.week}</div></div>`).join('')}</div><p class="small muted">Dark bars are scores your tutor has checked.</p>` : '<p class="muted">Finish your first week to see your scores here.</p>'}</div>
    <div class="card"><h3 style="margin-top:0">My writing skills</h3>${stn.skills.length ? stn.skills.map(k => `<div class="skill"><div class="row"><span class="grow">${esc(k.label)}</span><b>${k.pct}%</b></div><div class="bar"><i class="${k.pct >= 80 ? 'ok' : k.pct < 60 ? 'lo' : ''}" style="width:${k.pct}%"></i></div></div>`).join('') + (stn.focus.length ? '<p class="small"><b>Keep practising:</b> ' + stn.focus.map(x => esc(x.label)).join('; ') + '</p>' : '') : '<p class="muted">Your skills appear after your first finished piece.</p>'}</div>
    ${fbk ? `<div class="card"><h3 style="margin-top:0">Latest note from your tutor</h3><p class="small muted">${(() => { const m = byId(fbk[0]); return m ? (m.bonus ? 'Bonus' : 'Week ' + m.week) + ': ' + esc(m.title) : ''; })()} • score ${fbk[1].score}</p><div class="piece">${esc(fbk[1].comment)}</div></div>` : ''}
    <div class="card"><h3 style="margin-top:0">Achievements <span class="muted small">${earned} of ${bs.length} earned</span></h3>
      ${almost.length ? '<p class="small"><b>Almost there:</b> ' + almost.map(b => b.icon + ' ' + esc(b.name) + ' (' + b.prog[0] + '/' + b.prog[1] + ')').join(' • ') + '</p>' : ''}
      ${BADGE_GROUPS.map(([g, ids]) => `<h4>${g}</h4><div class="badges">${ids.filter(i => bmap[i]).map(i => badgeCard(bmap[i])).join('')}</div>`).join('')}</div>`);
    if ($('#nx')) $('#nx').onclick = () => moduleView($('#nx').dataset.m);
  }

  // ---------- PORTFOLIO ----------
  function portfolio() {
    const done = MODS.filter(m => st.progress[m.week]?.final);
    html(`<h1>My portfolio</h1>${done.length ? done.map(m => { const f = st.progress[m.week].final, e = S.effective(m, st.progress[m.week], st.reviews[m.week]); return `<div class="card"><b>${m.bonus ? 'Bonus' : 'Week ' + m.week}: ${esc(m.title)}</b> <span class="pill ok">${e.total}</span><details><summary class="small">Read</summary><div class="piece">${esc(f.text)}</div></details></div>`; }).join('') : '<p class="muted">Your finished pieces will collect here.</p>'}
    ${st.free.length ? '<h2>Free writing</h2>' + st.free.map(x => `<div class="card"><b>${esc(x.title || 'Untitled')}</b> <span class="pill">${x.score}</span><details><summary class="small">Read</summary><div class="piece">${esc(x.text)}</div></details></div>`).join('') : ''}
    <button class="ghost" onclick="window.print()">Print</button>`);
  }

  // ---------- TUTOR ----------
  async function tutorHome() {
    html('<p class="muted">Loading students…</p>');
    let classes = []; try { classes = await St.classes(); } catch (e) { toast('Could not load classes: ' + e.message); }
    st.tClasses = classes; const cmap = Object.fromEntries(classes.map(c => [c.id, c])); const wkOf = s => cmap[s.classId]?.currentWeek || 1;
    const list = await St.listStudents(); const rows = [];
    for (const s of list) { const [p, r, f] = await Promise.all([St.progress(s.uid), St.reviews(s.uid), St.free(s.uid)]); const stn = S.standing(MODS, p, r, f, wkOf(s), cfg.totalWeeks); const pend = MODS.filter(m => p[m.week]?.final && !r[m.week]).length; rows.push({ s, stn, pend, nb: S.badges(MODS, p, r, f).filter(b => b.earned).length }); }
    const filt = st.tClass || 'all', arch = !!st.tArch;
    const shown = rows.filter(x => (filt === 'all' || x.s.classId === filt) && (arch || !x.s.archived));
    const wkOpts = cur => Array.from({ length: cfg.totalWeeks }, (_, i) => `<option value="${i + 1}" ${i + 1 === cur ? 'selected' : ''}>${i + 1}</option>`).join('');
    html(`<h1>Tutor dashboard</h1>
    <div class="card"><h3 style="margin-top:0">Classes</h3><table><tr><th>Class name</th><th>Class code</th><th>Class is at week</th><th>Students</th><th></th></tr>
    ${classes.map(c => `<tr><td><input class="cn" data-c="${esc(c.id)}" value="${esc(c.name)}"></td><td><b>${esc(c.code)}</b></td><td><select class="cwk" data-c="${esc(c.id)}">${wkOpts(c.currentWeek)}</select></td><td>${rows.filter(x => x.s.classId === c.id && !x.s.archived).length}</td><td><button class="sm csv" data-c="${esc(c.id)}">Save</button></td></tr>`).join('')}
    <tr><td><input id="ncn" placeholder="New class, e.g. Grade 8 Saturday"></td><td><input id="ncc" placeholder="Code, e.g. G8SAT"></td><td colspan="2" class="small muted">Students type the code when they make an account.</td><td><button class="sm" id="nca">Add class</button></td></tr></table>
    <p class="small muted">Weeks up to the class week are open for everyone. Each student's next week also opens as soon as they finish the one before. Bonus lessons are always open. A class code can't be changed after it is made: add a new class instead.</p></div>
    <div class="card"><div class="row"><h3 class="grow" style="margin:0">Students</h3><select id="tf" style="width:auto;margin:0"><option value="all">All classes</option>${classes.map(c => `<option value="${esc(c.id)}" ${filt === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select><label class="small" style="margin:0;display:flex;gap:6px;align-items:center;white-space:nowrap"><input type="checkbox" id="ta" style="width:auto;margin:0" ${arch ? 'checked' : ''}> Show archived</label></div>
    <table><tr><th>Student</th><th>Class</th><th>Status</th><th>Weeks</th><th>Avg</th><th>Points</th><th>To review</th><th>Flags</th><th></th></tr>
    ${shown.length ? shown.map(({ s, stn, pend, nb }) => `<tr ${s.archived ? 'class="arch"' : ''}><td>${esc(s.display)}${s.archived ? ' <span class="pill">archived</span>' : ''}<div class="small muted">${esc(s.username || '')}</div></td><td class="small">${esc(cmap[s.classId]?.name || '—')}</td><td><span class="pill ${pillFor(stn.status)}">${stn.status}</span></td><td>${stn.done}/${stn.expected}</td><td>${stn.avg ?? '–'}</td><td>${stn.level.icon} ${stn.xp}<div class="small muted">${nb} badges</div></td><td>${pend || ''}</td><td>${stn.flagged ? '<span class="pill bad">' + stn.flagged + '</span>' : ''}</td><td><button class="sm" data-s="${s.uid}">Open</button></td></tr>`).join('') : '<tr><td colspan="9" class="muted">No students here yet. Share the site link and the class code.</td></tr>'}</table></div>`);
    app.querySelectorAll('.csv').forEach(b => b.onclick = async () => { const id = b.dataset.c; try { await St.saveClass(id, { name: app.querySelector(`.cn[data-c="${id}"]`).value, currentWeek: +app.querySelector(`.cwk[data-c="${id}"]`).value }); toast('Class saved'); tutorHome(); } catch (e) { toast('Could not save: ' + e.message); } });
    $('#nca').onclick = async () => { try { const id = await St.createClass($('#ncn').value, $('#ncc').value); toast('Class added. Code: ' + id); tutorHome(); } catch (e) { toast(e.message); } };
    $('#tf').onchange = () => { st.tClass = $('#tf').value; tutorHome(); };
    $('#ta').onchange = () => { st.tArch = $('#ta').checked; tutorHome(); };
    app.querySelectorAll('[data-s]').forEach(b => b.onclick = () => studentView(rows.find(r => r.s.uid === b.dataset.s).s));
  }

  // ---------- WEEK VIEW (tutor): one week, every student ----------
  async function weekView() {
    html('<p class="muted">Loading the class…</p>');
    let classes = st.tClasses; if (!classes) { try { classes = st.tClasses = await St.classes(); } catch (e) { classes = []; } }
    const filt = st.wClass || st.tClass || 'all'; const cw = classes.find(c => c.id === filt)?.currentWeek || Math.max(1, ...classes.map(c => c.currentWeek || 1));
    const wk = String(st.wWeek || cw); const m = byId(wk);
    const list = (await St.listStudents()).filter(x => !x.archived && (filt === 'all' || x.classId === filt)).sort((a, b) => String(a.display).localeCompare(String(b.display)));
    const data = await Promise.all(list.map(async x => { const [p, r] = await Promise.all([St.progress(x.uid), St.reviews(x.uid)]); return { s: x, d: p[wk], rv: r[wk] }; }));
    const subs = data.filter(x => x.d?.final), prog = data.filter(x => x.d && !x.d.final), none = data.filter(x => !x.d);
    const toRev = subs.filter(x => !x.rv).length;
    html(`<h1>Week view</h1>
    <div class="card row"><div><label>Week</label><select id="wwk" style="width:auto">${MODS.map(x => `<option value="${x.week}" ${String(x.week) === wk ? 'selected' : ''}>${x.bonus ? 'Bonus ' + x.week : 'Week ' + x.week}: ${esc(x.title)}</option>`).join('')}</select></div>
      <div><label>Class</label><select id="wcl" style="width:auto"><option value="all">All classes</option>${classes.map(c => `<option value="${esc(c.id)}" ${filt === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
      <div class="grow small" style="align-self:end"><b>${subs.length}</b> submitted • <b>${toRev}</b> to review • ${prog.length} in progress • ${none.length} not started</div></div>
    ${m ? `<div class="card small"><b>The task:</b> ${esc(m.final.title)}<div class="muted">${md(m.final.prompt)}</div></div>` : ''}
    ${toRev > 1 ? '<label class="small" style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="wonly" style="width:auto;margin:0"' + (st.wOnly ? ' checked' : '') + '> Show only pieces I haven\'t reviewed</label>' : ''}
    ${subs.filter(x => !st.wOnly || !x.rv).map(({ s: x, d, rv }) => { const fi = d.final, e = S.effective(m, d, rv); return `<div class="card"><div class="row"><b class="grow">${esc(x.display)} <span class="muted small">${esc(classes.find(c => c.id === x.classId)?.name || '')}</span></b><span class="pill">Auto ${S.moduleTotal(m, d).total}</span><span class="pill ${intPill(fi.integrity?.level)}">${fi.integrity?.level || ''}</span>${rv ? '<span class="pill ok rvp">Reviewed ' + e.total + '</span>' : '<span class="pill warn rvp">Needs review</span>'}</div>
      ${fi.integrity?.flags?.length ? '<div class="warn-box small">' + fi.integrity.flags.map(esc).join('<br>') + '</div>' : ''}
      <div class="piece">${esc(fi.text)}</div><p class="small muted">${fi.words} words • typed ${fi.tel?.typedChars || 0} chars • paste attempts ${fi.tel?.pasteBlocked || 0} • left page ${fi.tel?.focusLosses || 0}× • active ${Math.round((fi.tel?.activeMs || 0) / 60000)} min</p>
      <div class="row"><div style="width:110px"><label>Score</label><input type="number" min="0" max="100" class="rs" data-u="${x.uid}" value="${rv?.score ?? e.total}"></div><div class="grow"><label>Comment to student</label><input class="rc" data-u="${x.uid}" value="${esc(rv?.comment || '')}"></div><div style="align-self:end"><button class="sm rb" data-u="${x.uid}">Save review</button></div></div></div>`; }).join('') || '<p class="muted">No finished pieces for this week yet.</p>'}
    ${prog.length || none.length ? `<div class="card small">${prog.length ? '<b>In progress:</b> ' + prog.map(x => esc(x.s.display)).join(', ') + '<br>' : ''}${none.length ? '<b>Not started:</b> ' + none.map(x => esc(x.s.display)).join(', ') : ''}</div>` : ''}`);
    $('#wwk').onchange = () => { st.wWeek = $('#wwk').value; weekView(); };
    $('#wcl').onchange = () => { st.wClass = $('#wcl').value; weekView(); };
    if ($('#wonly')) $('#wonly').onchange = () => { st.wOnly = $('#wonly').checked; weekView(); };
    app.querySelectorAll('.rb').forEach(b => b.onclick = async () => { const u = b.dataset.u, sc = +app.querySelector(`.rs[data-u="${u}"]`).value, c = app.querySelector(`.rc[data-u="${u}"]`).value; if (isNaN(sc) || sc < 0 || sc > 100) return toast('Score must be 0 to 100'); try { await St.saveReview(u, wk, { score: sc, comment: c }); toast('Review saved'); b.textContent = 'Saved ✓'; const card = b.closest('.card'); const pill = card.querySelector('.rvp'); if (pill) { pill.className = 'pill ok rvp'; pill.textContent = 'Reviewed ' + sc; } } catch (e) { toast('Could not save: ' + e.message); } });
  }

  // two-click confirm, so nothing is lost by a slip
  function confirmBtn(btn, label, action) { btn.onclick = async () => { if (btn.dataset.armed) { btn.disabled = true; await action(); return; } btn.dataset.armed = 1; const old = btn.textContent; btn.textContent = label; setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = old; } }, 4000); }; }

  async function studentView(s) {
    html('<p class="muted">Loading…</p>'); const classes = st.tClasses || []; const cw = classes.find(c => c.id === s.classId)?.currentWeek || 1;
    const [p, r, f] = await Promise.all([St.progress(s.uid), St.reviews(s.uid), St.free(s.uid)]); const stn = S.standing(MODS, p, r, f, cw, cfg.totalWeeks);
    const subs = MODS.filter(m => p[m.week]?.final), started = MODS.filter(m => p[m.week]);
    html(`<button class="ghost sm" id="bk">← Students</button><h1>${esc(s.display)}${s.archived ? ' <span class="pill">archived</span>' : ''}</h1>
    <div class="card"><span class="pill ${pillFor(stn.status)}">${stn.status}</span> ${stn.done}/${stn.expected} weeks • avg ${stn.avg ?? '–'} • ${stn.xp} points (${stn.level.icon} ${esc(stn.level.name)}) • ${S.badges(MODS, p, r, f).filter(b => b.earned).length} badges
      ${stn.strengths.length ? '<p class="small"><b>Strong:</b> ' + stn.strengths.map(x => esc(x.label) + ' ' + x.pct + '%').join('; ') + '</p>' : ''}${stn.focus.length ? '<p class="small"><b>Needs work:</b> ' + stn.focus.map(x => esc(x.label) + ' ' + x.pct + '%').join('; ') + '</p>' : ''}</div>
    <div class="card"><h3 style="margin-top:0">Edit profile</h3>
      <div class="row"><div class="grow"><label>Name shown</label><input id="pd" value="${esc(s.display)}"></div><div class="grow"><label>Class</label><select id="pc">${classes.map(c => `<option value="${esc(c.id)}" ${c.id === s.classId ? 'selected' : ''}>${esc(c.name)} (${esc(c.code)})</option>`).join('')}</select></div><div style="align-self:end"><button id="psv">Save profile</button></div></div>
      <p class="small muted">Username: <b>${esc(s.username || '')}</b> (usernames can't be changed). Passwords can't be changed from this site.</p>
      <div class="row"><div class="grow"><label>Reset one week so the student can redo it (clears their work and your review for that week)</label><select id="rw">${started.length ? started.map(m => `<option value="${m.week}">${m.bonus ? 'Bonus ' + m.week : 'Week ' + m.week}: ${esc(m.title)}${p[m.week]?.final ? '' : ' (in progress)'}</option>`).join('') : '<option value="">No work yet</option>'}</select></div><div style="align-self:end"><button class="ghost" id="rwb" ${started.length ? '' : 'disabled'}>Reset week</button></div></div>
      <div class="row" style="margin-top:12px"><button class="ghost" id="arc">${s.archived ? 'Restore student' : 'Archive student'}</button><span class="small muted grow">Archived students are hidden from your list and can't open the course. Their work is kept.</span></div></div>
    ${subs.length ? subs.map(m => { const d = p[m.week], fi = d.final, rv = r[m.week], e = S.effective(m, d, rv); return `<div class="card"><div class="row"><b class="grow">${m.bonus ? 'Bonus' : 'Week ' + m.week}: ${esc(m.title)}</b><span class="pill">Auto ${S.moduleTotal(m, d).total}</span><span class="pill ${intPill(fi.integrity?.level)}">${fi.integrity?.level || ''}</span>${rv ? '<span class="pill ok">Reviewed ' + e.total + '</span>' : '<span class="pill warn">Needs review</span>'}</div>
      ${fi.integrity?.flags?.length ? '<div class="warn-box small">' + fi.integrity.flags.map(esc).join('<br>') + '</div>' : ''}
      <details><summary class="small">Read piece (${fi.words} words)</summary><div class="piece">${esc(fi.text)}</div><p class="small muted">Typed ${fi.tel?.typedChars || 0} chars • paste attempts ${fi.tel?.pasteBlocked || 0} • left page ${fi.tel?.focusLosses || 0}× • active ${Math.round((fi.tel?.activeMs || 0) / 60000)} min</p></details>
      <div class="row"><div style="width:110px"><label>Score</label><input type="number" min="0" max="100" class="rs" data-m="${m.week}" value="${rv?.score ?? e.total}"></div><div class="grow"><label>Comment to student</label><input class="rc" data-m="${m.week}" value="${esc(rv?.comment || '')}"></div><div style="align-self:end"><button class="sm rb" data-m="${m.week}">Save review</button></div></div></div>`; }).join('') : '<p class="muted">No submitted pieces yet.</p>'}
    ${f.length ? '<h2>Free writing</h2>' + f.map(x => `<div class="card"><b>${esc(x.title || 'Untitled')}</b> <span class="pill">${x.score}</span> <span class="pill ${intPill(x.integrity?.level)}">${x.integrity?.level || ''}</span><details><summary class="small">Read</summary><div class="piece">${esc(x.text)}</div></details></div>`).join('') : ''}`);
    $('#bk').onclick = tutorHome;
    $('#psv').onclick = async () => { const patch = { display: $('#pd').value }; if ($('#pc').value) patch.classId = $('#pc').value; try { await St.updateStudent(s.uid, patch); Object.assign(s, patch, { display: $('#pd').value.trim() || s.display }); toast('Profile saved'); studentView(s); } catch (e) { toast('Could not save: ' + e.message); } };
    if (started.length) confirmBtn($('#rwb'), 'Click again to reset', async () => { const w = $('#rw').value; try { await St.resetWeek(s.uid, w); toast('Week reset'); } catch (e) { toast('Could not reset: ' + e.message); } studentView(s); });
    confirmBtn($('#arc'), s.archived ? 'Click again to restore' : 'Click again to archive', async () => { try { await St.updateStudent(s.uid, { archived: !s.archived }); s.archived = !s.archived; toast(s.archived ? 'Student archived' : 'Student restored'); } catch (e) { toast('Could not save: ' + e.message); } studentView(s); });
    app.querySelectorAll('.rb').forEach(b => b.onclick = async () => { const id = b.dataset.m, sc = +app.querySelector(`.rs[data-m="${id}"]`).value, c = app.querySelector(`.rc[data-m="${id}"]`).value; if (isNaN(sc) || sc < 0 || sc > 100) return toast('Score must be 0 to 100'); await St.saveReview(s.uid, id, { score: sc, comment: c }); toast('Review saved'); studentView(s); });
  }

  // ---------- BOOT ----------
  (async () => {
    try { me = await St.init(); } catch (e) { return html('<div class="card"><h2>Could not start</h2><p>' + esc(e.message) + '</p></div>'); }
    if (me && me.role === 'student' && me.archived) { await St.signOut(); me = null; setNav(); return login('This account has been archived. Please ask your tutor.'); }
    setNav(); if (!me) return login(); await load(); me.role === 'tutor' ? tutorHome() : home();
  })();
})();
