// Storage + sign-in. Local mode (no config) or Firebase (Auth + Firestore).
window.Store = (function () {
  const cfg = window.CW_CONFIG; const live = !!cfg.firebase; let fb = null, auth = null, db = null, me = null;
  const uname = u => u.toLowerCase().replace(/[^a-z0-9._-]/g, '');
  const toEmail = u => u.includes('@') ? u.trim().toLowerCase() : uname(u) + '@students.example.com';
  const uid8 = () => 'u' + Math.random().toString(36).slice(2, 10);

  // ---------- LOCAL MODE ----------
  const KEY = 'cw_local_v1';
  function L() { try { const j = JSON.parse(localStorage.getItem(KEY)); if (j) return j; } catch (e) {} return { users: {}, data: {}, settings: { code: cfg.localClassCode, currentWeek: 1 }, session: null }; }
  function save(j) { try { localStorage.setItem(KEY, JSON.stringify(j)); } catch (e) {} }
  const mem = { j: null };
  const J = () => (mem.j ||= L());
  const persist = () => save(mem.j);
  const D = id => (J().data[id] ||= { progress: {}, free: [], reviews: {}, drafts: {}, profile: null });
  const cleanCode = c => String(c || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const meOf = u => ({ uid: u.uid, display: u.display, role: u.role, classId: u.classId || null, archived: !!u.archived });
  function ensureClasses() { const j = J(); if (!j.classes) { const c = cleanCode(j.settings.code || cfg.localClassCode); j.classes = { [c]: { name: 'Class 1', code: c, currentWeek: j.settings.currentWeek || 1 } }; } const first = Object.keys(j.classes)[0]; Object.values(j.users).forEach(u => { if (u.role === 'student' && !u.classId) u.classId = first; }); persist(); }

  const local = {
    async init() { const j = J(); if (!j.users.tutor) { j.users.tutor = { uid: 'tutor', pass: cfg.localTutorPassword, display: 'Tutor', role: 'tutor' }; persist(); } ensureClasses(); const s = j.session && Object.values(j.users).find(u => u.uid === j.session); me = s ? meOf(s) : null; return me; },
    async signUp(username, pass, display, code) { const j = J(), u = uname(username); if (!u || pass.length < 4) throw new Error('Choose a username and a password of 4+ characters.'); if (j.users[u]) throw new Error('That username is taken.'); const cid = cleanCode(code); if (!cid || !j.classes[cid]) throw new Error('Wrong class code.'); const id = uid8(); j.users[u] = { uid: id, pass, display: display || username, role: 'student', classId: cid }; D(id).profile = { username: u, display: display || username, createdAt: Date.now() }; j.session = id; persist(); me = meOf(j.users[u]); return me; },
    async signIn(username, pass) { const j = J(), u = j.users[uname(username)]; if (!u || u.pass !== pass) throw new Error('Wrong username or password.'); j.session = u.uid; persist(); me = meOf(u); return me; },
    async google() { throw new Error('Google sign-in is available once the site is connected to Firebase.'); },
    async signOut() { J().session = null; persist(); me = null; },
    async progress(uid) { return D(uid).progress; }, async reviews(uid) { return D(uid).reviews; }, async free(uid) { return D(uid).free; }, async drafts(uid) { return D(uid).drafts; },
    async saveProgress(uid, modId, patch) { const p = D(uid).progress; p[modId] = Object.assign(p[modId] || {}, patch, { updatedAt: Date.now() }); persist(); return p[modId]; },
    async saveDraft(uid, modId, draft) { D(uid).drafts[modId] = draft; persist(); },
    async saveFree(uid, e) { D(uid).free.unshift(e); persist(); },
    async settings() { const c = me && J().classes[me.classId]; return c ? { currentWeek: c.currentWeek || 1, className: c.name } : { currentWeek: 1 }; },
    async classes() { const j = J(); return Object.entries(j.classes).map(([id, c]) => ({ id, name: c.name, code: c.code || id, currentWeek: c.currentWeek || 1 })); },
    async createClass(name, code) { const j = J(), id = cleanCode(code); if (!id) throw new Error('Choose a class code (letters and numbers).'); if (j.classes[id]) throw new Error('That class code is already used.'); j.classes[id] = { name: (name || '').trim() || id, code: id, currentWeek: 1 }; persist(); return id; },
    async saveClass(id, patch) { const c = J().classes[id]; if (!c) throw new Error('Class not found.'); if ('name' in patch) c.name = String(patch.name).trim() || c.name; if ('currentWeek' in patch) c.currentWeek = +patch.currentWeek || 1; persist(); },
    async updateStudent(uid, patch) { const j = J(), u = Object.values(j.users).find(x => x.uid === uid); if (!u) throw new Error('Student not found.'); if ('display' in patch) u.display = String(patch.display).trim() || u.display; if ('classId' in patch && j.classes[patch.classId]) u.classId = patch.classId; if ('archived' in patch) u.archived = !!patch.archived; persist(); },
    async resetWeek(uid, modId) { const d = D(uid); delete d.progress[modId]; delete d.drafts[modId]; delete d.reviews[modId]; persist(); },
    async listStudents() { const j = J(); return Object.values(j.users).filter(u => u.role === 'student').map(u => ({ uid: u.uid, display: u.display, classId: u.classId, archived: !!u.archived, username: Object.keys(j.users).find(k => j.users[k] === u), lastActive: Math.max(0, ...Object.values(D(u.uid).progress).map(p => p.updatedAt || 0)) })); },
    async saveReview(uid, modId, r) { D(uid).reviews[modId] = Object.assign({}, r, { at: Date.now() }); persist(); }
  };

  // ---------- FIREBASE MODE ----------
  async function loadFb() {
    if (fb) return;
    const v = '10.12.2', base = `https://www.gstatic.com/firebasejs/${v}/`;
    const [app, a, f] = await Promise.all([import(base + 'firebase-app.js'), import(base + 'firebase-auth.js'), import(base + 'firebase-firestore.js')]);
    const App = app.initializeApp(cfg.firebase); auth = a.getAuth(App); db = f.getFirestore(App); fb = { a, f };
  }
  const isAdmin = async uid => { const { f } = fb; try { const s = await f.getDoc(f.doc(db, 'admins', uid)); return s.exists(); } catch (e) { return false; } };
  async function whoAmI(u) {
    if (!u) return null; const { f } = fb; const role = (await isAdmin(u.uid)) ? 'tutor' : 'student'; let display = u.displayName || (u.email || '').split('@')[0], classId = null, archived = false;
    try { const s = await f.getDoc(f.doc(db, 'students', u.uid)); if (s.exists()) { const d = s.data(); display = d.display || display; classId = d.classId || d.classCode || null; archived = !!d.archived; } } catch (e) {}
    return { uid: u.uid, display, role, email: u.email, classId, archived };
  }
  const cleanId = c => String(c || '').trim().replace(/[^A-Za-z0-9_-]/g, '');
  // find the class a code belongs to (doc id = the class code); falls back to the old single class code
  async function resolveClass(code) { const { f } = fb, raw = cleanId(code); if (!raw) return null; for (const id of [raw, raw.toUpperCase()]) { try { const d = await f.getDoc(f.doc(db, 'classes', id)); if (d.exists()) return id; } catch (e) {} } return raw; }
  async function migrate() { const { f } = fb; const cs = await f.getDocs(f.collection(db, 'classes')); if (!cs.empty) return; try { const c = await f.getDoc(f.doc(db, 'settings', 'class')); if (!c.exists() || !c.data().code) return; let wk = 1; try { const p = await f.getDoc(f.doc(db, 'settings', 'public')); if (p.exists()) wk = p.data().currentWeek || 1; } catch (e) {} const id = cleanId(c.data().code); await f.setDoc(f.doc(db, 'classes', id), { name: 'Class 1', code: id, currentWeek: wk, createdAt: Date.now() }); } catch (e) {} }
  const remote = {
    async init() { await loadFb(); const { a } = fb; await new Promise(r => { const un = a.onAuthStateChanged(auth, async u => { un(); me = await whoAmI(u); r(); }); }); return me; },
    async signUp(username, pass, display, code) {
      const { a, f } = fb; const u = uname(username); if (!u || pass.length < 6) throw new Error('Choose a username and a password of 6+ characters.');
      let cred; try { cred = await a.createUserWithEmailAndPassword(auth, toEmail(u), pass); } catch (e) { throw new Error(e.code === 'auth/email-already-in-use' ? 'That username is taken.' : e.message); }
      try { const cid = await resolveClass(code); if (!cid) throw new Error('code'); await f.setDoc(f.doc(db, 'students', cred.user.uid), { username: u, display: display || username, classCode: cid, classId: cid, createdAt: Date.now() }); }
      catch (e) { await cred.user.delete(); throw new Error('Wrong class code.'); }
      me = await whoAmI(cred.user); return me;
    },
    async signIn(username, pass) { const { a } = fb; try { const c = await a.signInWithEmailAndPassword(auth, toEmail(username), pass); me = await whoAmI(c.user); return me; } catch (e) { throw new Error('Wrong username or password.'); } },
    async google(code) {
      const { a, f } = fb; const c = await a.signInWithPopup(auth, new a.GoogleAuthProvider()); const s = await f.getDoc(f.doc(db, 'students', c.user.uid));
      if (!s.exists() && !(await isAdmin(c.user.uid))) {
        if (!code) { await a.signOut(auth); throw new Error('First time with Google? Type the class code in the Class code box first, then press Google again.'); }
        try { const cid = await resolveClass(code); if (!cid) throw new Error('code'); await f.setDoc(f.doc(db, 'students', c.user.uid), { username: (c.user.email || '').split('@')[0], display: c.user.displayName || 'Student', classCode: cid, classId: cid, createdAt: Date.now() }); } catch (e) { await a.signOut(auth); throw new Error('Wrong class code.'); }
      }
      me = await whoAmI(c.user); return me;
    },
    async signOut() { await fb.a.signOut(auth); me = null; },
    async _col(uid, name) { const { f } = fb; const s = await f.getDocs(f.collection(db, 'students', uid, name)); const o = {}; s.forEach(d => o[d.id] = d.data()); return o; },
    async progress(uid) { return this._col(uid, 'progress'); }, async reviews(uid) { return this._col(uid, 'reviews'); }, async drafts(uid) { return this._col(uid, 'drafts'); },
    async free(uid) { const o = await this._col(uid, 'free'); return Object.values(o).sort((a, b) => b.at - a.at); },
    async saveProgress(uid, modId, patch) { const { f } = fb; const ref = f.doc(db, 'students', uid, 'progress', String(modId)); await f.setDoc(ref, Object.assign({}, patch, { updatedAt: Date.now() }), { merge: true }); return (await f.getDoc(ref)).data(); },
    async saveDraft(uid, modId, draft) { const { f } = fb; await f.setDoc(f.doc(db, 'students', uid, 'drafts', String(modId)), draft); },
    async saveFree(uid, e) { const { f } = fb; await f.setDoc(f.doc(db, 'students', uid, 'free', String(e.at)), e); },
    async settings() { const { f } = fb; const out = { currentWeek: 1 }; if (me?.role === 'student' && me.classId) { try { const c = await f.getDoc(f.doc(db, 'classes', me.classId)); if (c.exists()) { out.currentWeek = c.data().currentWeek || 1; out.className = c.data().name; return out; } } catch (e) {} } try { const s = await f.getDoc(f.doc(db, 'settings', 'public')); if (s.exists()) out.currentWeek = s.data().currentWeek || 1; } catch (e) {} return out; },
    async classes() { const { f } = fb; await migrate(); const s = await f.getDocs(f.collection(db, 'classes')); return s.docs.map(d => ({ id: d.id, name: d.data().name || d.id, code: d.id, currentWeek: d.data().currentWeek || 1 })).sort((a, b) => a.name.localeCompare(b.name)); },
    async createClass(name, code) { const { f } = fb; const id = cleanId(code).toUpperCase(); if (!id) throw new Error('Choose a class code (letters and numbers).'); const ex = await f.getDoc(f.doc(db, 'classes', id)); if (ex.exists()) throw new Error('That class code is already used.'); await f.setDoc(f.doc(db, 'classes', id), { name: (name || '').trim() || id, code: id, currentWeek: 1, createdAt: Date.now() }); return id; },
    async saveClass(id, patch) { const { f } = fb; const o = {}; if ('name' in patch && String(patch.name).trim()) o.name = String(patch.name).trim(); if ('currentWeek' in patch) o.currentWeek = +patch.currentWeek || 1; await f.setDoc(f.doc(db, 'classes', id), o, { merge: true }); },
    async updateStudent(uid, patch) { const { f } = fb; const o = {}; if ('display' in patch && String(patch.display).trim()) o.display = String(patch.display).trim(); if ('classId' in patch) o.classId = patch.classId; if ('archived' in patch) o.archived = !!patch.archived; await f.setDoc(f.doc(db, 'students', uid), o, { merge: true }); },
    async resetWeek(uid, modId) { const { f } = fb; for (const c of ['progress', 'drafts', 'reviews']) await f.deleteDoc(f.doc(db, 'students', uid, c, String(modId))); },
    async listStudents() { const { f } = fb; const s = await f.getDocs(f.collection(db, 'students')); const out = []; for (const d of s.docs) { const p = await this._col(d.id, 'progress'); const x = d.data(); out.push({ uid: d.id, display: x.display, username: x.username, classId: x.classId || x.classCode, archived: !!x.archived, lastActive: Math.max(0, ...Object.values(p).map(y => y.updatedAt || 0)) }); } return out; },
    async saveReview(uid, modId, r) { const { f } = fb; await f.setDoc(f.doc(db, 'students', uid, 'reviews', String(modId)), Object.assign({}, r, { at: Date.now() })); }
  };
  const impl = live ? remote : local;
  const api = { live, user: () => me };
  Object.keys(impl).forEach(k => { api[k] = (...a) => impl[k](...a); });
  return api;
})();
