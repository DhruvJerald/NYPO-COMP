/* ============================================================
   BoardTrack - app.js
   Phase 4: subjects, chapters, Today study plan.
   Supabase loads via UMD script tag in index.html; the
   client is created from the window.supabase global.
   SUPABASE_URL and SUPABASE_ANON_KEY are declared in
   config.js, which loads before this script.
   Progress percentages are always read from the
   subject_progress view, never computed or written here.
   ============================================================ */

let db = null;

/* ---------------- Constants ---------------- */

const EXAM_TYPES = {
  exam: 'Board exam',
  practical: 'Practical',
  admit_card: 'Admit card',
  pre_board: 'Pre-board',
  result: 'Result',
};

const CBSE_CLASS10_PRESET = [
  { subject: 'Pre-board: Science', type: 'pre_board', date: '2027-01-13' },
  { subject: 'Pre-board: Mathematics', type: 'pre_board', date: '2027-01-15' },
  { subject: 'Pre-board: Social Science', type: 'pre_board', date: '2027-01-17' },
  { subject: 'Pre-board: English', type: 'pre_board', date: '2027-01-20' },
  { subject: 'Science practical', type: 'practical', date: '2027-01-25' },
  { subject: 'Admit card available', type: 'admit_card', date: '2027-02-03' },
  { subject: 'Science', type: 'exam', date: '2027-02-15', time: '10:30' },
  { subject: 'Mathematics', type: 'exam', date: '2027-02-18', time: '10:30' },
  { subject: 'Social Science', type: 'exam', date: '2027-02-21', time: '10:30' },
  { subject: 'English', type: 'exam', date: '2027-02-25', time: '10:30' },
  { subject: 'Hindi', type: 'exam', date: '2027-03-01', time: '10:30' },
  { subject: 'Result declared', type: 'result', date: '2027-05-15' },
];

const CBSE_CLASS12_PRESET = [
  { subject: 'Pre-board: Physics', type: 'pre_board', date: '2027-01-13' },
  { subject: 'Pre-board: Chemistry', type: 'pre_board', date: '2027-01-15' },
  { subject: 'Pre-board: Mathematics', type: 'pre_board', date: '2027-01-18' },
  { subject: 'Pre-board: English Core', type: 'pre_board', date: '2027-01-20' },
  { subject: 'Physics practical', type: 'practical', date: '2027-01-25' },
  { subject: 'Chemistry practical', type: 'practical', date: '2027-01-27' },
  { subject: 'Admit card available', type: 'admit_card', date: '2027-02-03' },
  { subject: 'Physics', type: 'exam', date: '2027-02-16', time: '10:30' },
  { subject: 'Chemistry', type: 'exam', date: '2027-02-19', time: '10:30' },
  { subject: 'Mathematics', type: 'exam', date: '2027-02-23', time: '10:30' },
  { subject: 'English Core', type: 'exam', date: '2027-02-26', time: '10:30' },
  { subject: 'Computer Science', type: 'exam', date: '2027-03-02', time: '10:30' },
  { subject: 'Result declared', type: 'result', date: '2027-05-15' },
];

/* ---------------- Module state ---------------- */

const state = {
  session: null,
  activeTab: 'today',
  exams: [],
  subjects: [],
  progress: [],
  chapters: [],
  editingExamId: null,
  editingSubjectId: null,
  editingChapterId: null,
  chapterModalSubjectId: null,
  deleteArmed: false,
  chapterDeleteArmed: false,
  deleteTimer: null,
  chapterDeleteTimer: null,
  drag: null,
  pomo: {
    mode: 'work',
    running: false,
    remaining: 25 * 60,
    total: 25 * 60,
    subjectName: null,
    intervalId: null,
  },
};

let countdownTimer = null;

/* ---------------- DOM helpers ---------------- */

function $(id) {
  return document.getElementById(id);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('width', '16');
  svg.setAttribute('height', '16');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#i-' + name);
  svg.appendChild(use);
  return svg;
}

function fmtDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function fmtDateDow(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

function examMoment(exam) {
  const [y, m, d] = exam.date.split('-').map(Number);
  if (exam.time) {
    const [hh, mm] = exam.time.split(':').map(Number);
    return new Date(y, m - 1, d, hh, mm, 0).getTime();
  }
  return new Date(y, m - 1, d, 23, 59, 59).getTime();
}

function fmtCountdown(targetMs) {
  let diff = targetMs - Date.now();
  const past = diff < 0;
  if (past) diff = 0;
  const sec = Math.floor(diff / 1000);
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const secs = sec % 60;
  const p2 = (n) => String(n).padStart(2, '0');
  return { past, text: days + 'd ' + p2(hours) + 'h ' + p2(mins) + 'm ' + p2(secs) + 's' };
}

function daysFromNow(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1, d).getTime();
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  return Math.round((target - start) / 86400000);
}

function todayStr() {
  const now = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  return now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate());
}

function fmtLongDateTime(exam) {
  const [y, m, d] = exam.date.split('-').map(Number);
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let line = d + ' ' + monthNames[m - 1] + ' ' + y;
  if (exam.time) {
    const [hh, mm] = exam.time.split(':').map(Number);
    const ampm = hh >= 12 ? 'PM' : 'AM';
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    line += ', ' + h12 + ':' + String(mm).padStart(2, '0') + ' ' + ampm;
  }
  return line;
}

function fmtHeroCountdown(targetMs) {
  let diff = Math.max(0, targetMs - Date.now());
  const sec = Math.floor(diff / 1000);
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const p2 = (n) => String(n).padStart(2, '0');
  return p2(days) + ' : ' + p2(hours) + ' : ' + p2(mins);
}

function tickHero() {
  const node = $('hero-countdown');
  if (!node || !node.dataset.heroTarget) return;
  const target = Number(node.dataset.heroTarget);
  if (target < Date.now()) {
    node.textContent = 'Held';
    return;
  }
  node.textContent = fmtHeroCountdown(target);
}

/* ---------------- Toasts ---------------- */

let toastTimer = null;

function toast(message, kind) {
  const region = $('toast-region');
  if (!region) return;
  const node = el('div', 'toast' + (kind === 'error' ? ' toast-error' : ''), message);
  region.appendChild(node);
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    while (region.firstChild) region.removeChild(region.firstChild);
  }, 4000);
}

function showToast(message, kind) {
  toast(message, kind);
}

/* ---------------- Supabase init and anonymous auth ---------------- */

function initSupabase() {
  if (typeof SUPABASE_URL === 'undefined' || !SUPABASE_URL || SUPABASE_URL.indexOf('YOUR-PROJECT') !== -1) {
    showToast('Supabase is not configured. Open config.js and paste your project URL and anon key.', 'error');
    return false;
  }
  if (typeof window.supabase === 'undefined' || !window.supabase.createClient) {
    showToast('The Supabase library did not load. Check your internet connection and reload with Ctrl+Shift+R.', 'error');
    return false;
  }
  try {
    db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    if (!db || !db.auth) {
      showToast('Supabase initialised incorrectly. Hard refresh with Ctrl+Shift+R to clear the cached library.', 'error');
      return false;
    }
    return true;
  } catch (err) {
    showToast('Supabase failed to initialise: ' + err.message, 'error');
    return false;
  }
}

async function signInAnon() {
  const { data, error } = await db.auth.getSession();
  if (error) {
    showToast('Could not reach the sign-in service: ' + error.message, 'error');
    return;
  }
  if (data && data.session) {
    onSession(data.session);
    return;
  }
  if (typeof db.auth.signInAnonymously !== 'function') {
    showToast('The cached Supabase library is outdated. Hard refresh with Ctrl+Shift+R and try again.', 'error');
    return;
  }
  const { data: signedIn, error: signInErr } = await db.auth.signInAnonymously();
  if (signInErr) {
    showToast('Sign-in failed: ' + signInErr.message + '. Reload to try again.', 'error');
    return;
  }
  onSession(signedIn ? signedIn.session : null);
}

function onSession(session) {
  state.session = session;
  const chip = $('session-chip');
  if (chip && session) {
    chip.textContent = 'Signed in';
    chip.hidden = false;
  }
}

/* ---------------- Data loading ---------------- */

async function loadAllData() {
  await loadExams();
  await loadSubjects();
  await loadChapters();
  renderAll();
}

async function loadExams() {
  if (!db) {
    showToast('Not connected to database.', 'error');
    return;
  }
  const { data, error } = await db.from('exams').select('*').order('date', { ascending: true });
  if (error) {
    showToast('Could not load exams: ' + error.message, 'error');
    return;
  }
  state.exams = data || [];
}

async function loadSubjects() {
  if (!db) {
    showToast('Not connected to database.', 'error');
    return;
  }
  const { data, error } = await db.from('subjects').select('*').order('created_at', { ascending: true });
  if (error) {
    showToast('Could not load subjects: ' + error.message, 'error');
    return;
  }
  state.subjects = data || [];

  const { data: prog, error: progErr } = await db.from('subject_progress').select('*');
  if (progErr) {
    showToast('Could not load progress: ' + progErr.message, 'error');
    return;
  }
  state.progress = prog || [];
}

async function loadChapters() {
  if (!db) {
    showToast('Not connected to database.', 'error');
    return;
  }
  const { data, error } = await db
    .from('chapters')
    .select('*')
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) {
    showToast('Could not load chapters: ' + error.message, 'error');
    return;
  }
  state.chapters = data || [];
}

function progressFor(subjectId) {
  const row = state.progress.find((p) => p.subject_id === subjectId);
  if (!row) {
    return { percent: 0, total: 0, done: 0, readiness: 0, verdict: 'At risk', daysUntilExam: null };
  }
  return {
    percent: Number(row.percent_done) || 0,
    total: Number(row.total_chapters) || 0,
    done: Number(row.done_chapters) || 0,
    readiness: Number(row.readiness_score) || 0,
    verdict: row.verdict || 'At risk',
    daysUntilExam: row.days_until_exam === null ? null : Number(row.days_until_exam),
  };
}

/* ---------------- Exam CRUD ---------------- */

async function saveExam(submitEvent) {
  submitEvent.preventDefault();
  if (!db) {
    showToast('Not connected to database.', 'error');
    return;
  }
  const subject = $('exam-input-subject').value.trim();
  const type = $('exam-input-type').value;
  const date = $('exam-input-date').value;
  const time = $('exam-input-time').value || null;
  const notes = $('exam-input-notes').value.trim() || null;
  const errEl = $('exam-form-error');

  if (!subject) {
    errEl.textContent = 'Enter a subject or title.';
    errEl.classList.remove('is-hidden');
    return;
  }
  if (!date) {
    errEl.textContent = 'Pick a date.';
    errEl.classList.remove('is-hidden');
    return;
  }
  errEl.classList.add('is-hidden');

  const payload = { subject, type, date, time, notes };

  if (state.editingExamId) {
    const { error } = await db.from('exams').update(payload).eq('id', state.editingExamId);
    if (error) {
      errEl.textContent = 'Save failed: ' + error.message;
      errEl.classList.remove('is-hidden');
      return;
    }
    toast('Exam updated.');
  } else {
    const { error } = await db.from('exams').insert(payload);
    if (error) {
      errEl.textContent = 'Save failed: ' + error.message;
      errEl.classList.remove('is-hidden');
      return;
    }
    toast('Exam added.');
  }
  closeExamModal();
  await loadAllData();
}

async function deleteExam() {
  if (!db) {
    showToast('Not connected to database.', 'error');
    return;
  }
  if (!state.editingExamId) return;
  if (!state.deleteArmed) {
    state.deleteArmed = true;
    $('exam-delete-label').textContent = 'Confirm delete';
    state.deleteTimer = setTimeout(() => resetDeleteButton(), 3000);
    return;
  }
  clearTimeout(state.deleteTimer);
  const { error } = await db.from('exams').delete().eq('id', state.editingExamId);
  if (error) {
    const errEl = $('exam-form-error');
    errEl.textContent = 'Delete failed: ' + error.message;
    errEl.classList.remove('is-hidden');
    resetDeleteButton();
    return;
  }
  resetDeleteButton();
  closeExamModal();
  toast('Exam deleted.');
  await loadAllData();
}

function resetDeleteButton() {
  state.deleteArmed = false;
  const label = $('exam-delete-label');
  if (label) label.textContent = 'Delete';
}

async function deleteExamFromCard(examId, btn) {
  if (!db) {
    showToast('Not connected to database.', 'error');
    return;
  }
  if (btn && !btn.dataset.armed) {
    btn.dataset.armed = '1';
    const span = btn.querySelector('span');
    const old = span.textContent;
    span.textContent = 'Confirm delete';
    setTimeout(() => {
      delete btn.dataset.armed;
      span.textContent = old;
    }, 3000);
    return;
  }
  const { error } = await db.from('exams').delete().eq('id', examId);
  if (error) {
    showToast('Delete failed: ' + error.message, 'error');
    return;
  }
  toast('Exam deleted.');
  await loadAllData();
}

async function insertPreset(rows) {
  if (!db) {
    showToast('Not connected to database.', 'error');
    return;
  }

  const PRESET_TAG = 'CBSE preset';
  const presetNames = [];
  for (const r of rows) {
    if (presetNames.indexOf(r.subject) === -1) presetNames.push(r.subject);
  }

  // Delete only this user's preset-origin rows (RLS scopes the delete
  // to the signed-in user), matching both tagged rows and older
  // untagged duplicates. Subjects are never deleted.
  const { data: existing, error: fetchErr } = await db.from('exams').select('id, subject, notes');
  if (fetchErr) {
    showToast('Could not read existing dates: ' + fetchErr.message, 'error');
    return;
  }
  const toDelete = (existing || [])
    .filter((e) => e.notes === PRESET_TAG || presetNames.indexOf(e.subject) !== -1)
    .map((e) => e.id);
  if (toDelete.length) {
    const { error: delErr } = await db.from('exams').delete().in('id', toDelete);
    if (delErr) {
      showToast('Could not clear old dates: ' + delErr.message, 'error');
      return;
    }
  }

  const payload = rows.map((r) => ({
    subject: r.subject,
    type: r.type,
    date: r.date,
    time: r.time || null,
    notes: PRESET_TAG,
  }));
  const { data: inserted, error } = await db.from('exams').insert(payload).select('id, subject, type, date');
  if (error) {
    showToast('Preset failed: ' + error.message, 'error');
    await loadAllData();
    return;
  }

  await ensurePresetSubjects(inserted || []);
  toast('Preset dates and subjects added.');
  await loadAllData();
  switchTab('today');
}

async function ensurePresetSubjects(insertedExams) {
  const { data: subjectsNow, error: subjErr } = await db.from('subjects').select('id, name');
  if (subjErr || !subjectsNow) return;
  const subjectList = subjectsNow.slice();

  const boardExams = insertedExams.filter((e) => e.type === 'exam');
  for (const ex of boardExams) {
    let subj = subjectList.find((s) => s.name === ex.subject);
    if (!subj) {
      const { data: created, error } = await db
        .from('subjects')
        .insert({ name: ex.subject, exam_id: ex.id })
        .select('id, name')
        .maybeSingle();
      if (error || !created) continue;
      subjectList.push(created);
      subj = created;
    } else {
      await db.from('subjects').update({ exam_id: ex.id }).eq('id', subj.id);
    }

    // Ensure at least 3 chapters with targets 1 to 2 weeks before the exam.
    const { data: chs } = await db.from('chapters').select('id').eq('subject_id', subj.id);
    const have = chs ? chs.length : 0;
    const offsets = [-14, -10, -7];
    const [y, m, d] = ex.date.split('-').map(Number);
    for (let i = have; i < 3; i++) {
      const t = new Date(y, m - 1, d + offsets[i]);
      const p2 = (n) => String(n).padStart(2, '0');
      const iso = t.getFullYear() + '-' + p2(t.getMonth() + 1) + '-' + p2(t.getDate());
      await db.from('chapters').insert({
        subject_id: subj.id,
        title: ex.subject + ' chapter ' + (i + 1),
        target_date: iso,
        done: false,
        display_order: i,
      });
    }
  }
}

/* ---------------- Exam modal ---------------- */

function openExamModal(exam) {
  state.editingExamId = exam ? exam.id : null;
  resetDeleteButton();
  $('exam-modal-title').textContent = exam ? 'Edit exam' : 'Add exam';
  $('exam-input-subject').value = exam ? exam.subject : '';
  $('exam-input-type').value = exam ? exam.type : 'exam';
  $('exam-input-date').value = exam ? exam.date : '';
  $('exam-input-time').value = exam && exam.time ? exam.time : '';
  $('exam-input-notes').value = exam && exam.notes ? exam.notes : '';
  const errEl = $('exam-form-error');
  errEl.classList.add('is-hidden');
  errEl.textContent = '';
  $('exam-delete').classList.toggle('is-hidden', !exam);
  $('exam-modal-backdrop').classList.remove('is-hidden');
  $('exam-input-subject').focus();
}

function closeExamModal() {
  $('exam-modal-backdrop').classList.add('is-hidden');
  state.editingExamId = null;
  resetDeleteButton();
}

/* ---------------- Subject CRUD ---------------- */

function fillSubjectExamSelect(selectedExamId) {
  const sel = $('subject-input-exam');
  sel.replaceChildren(el('option', null, 'No linked exam'));
  for (const ex of state.exams) {
    const opt = el('option', null, ex.subject + ' · ' + fmtDate(ex.date));
    opt.value = ex.id;
    sel.appendChild(opt);
  }
  if (selectedExamId) sel.value = selectedExamId;
}

function openSubjectModal(subject) {
  state.editingSubjectId = subject ? subject.id : null;
  fillSubjectExamSelect(subject && subject.exam_id ? subject.exam_id : null);
  $('subject-input-name').value = subject ? subject.name : '';
  const errEl = $('subject-form-error');
  errEl.classList.add('is-hidden');
  errEl.textContent = '';
  $('subject-modal-backdrop').classList.remove('is-hidden');
  $('subject-input-name').focus();
}

function closeSubjectModal() {
  $('subject-modal-backdrop').classList.add('is-hidden');
  state.editingSubjectId = null;
}

async function saveSubject(submitEvent) {
  submitEvent.preventDefault();
  if (!db) {
    showToast('Not connected to database.', 'error');
    return;
  }
  const name = $('subject-input-name').value.trim();
  const examVal = $('subject-input-exam').value;
  const examId = examVal && examVal !== 'No linked exam' ? examVal : null;
  const errEl = $('subject-form-error');

  if (!name) {
    errEl.textContent = 'Enter a subject name.';
    errEl.classList.remove('is-hidden');
    return;
  }
  errEl.classList.add('is-hidden');

  if (state.editingSubjectId) {
    const { error } = await db
      .from('subjects')
      .update({ name, exam_id: examId })
      .eq('id', state.editingSubjectId);
    if (error) {
      errEl.textContent = 'Save failed: ' + error.message;
      errEl.classList.remove('is-hidden');
      return;
    }
    toast('Subject updated.');
  } else {
    const { error } = await db.from('subjects').insert({ name, exam_id: examId });
    if (error) {
      errEl.textContent = 'Save failed: ' + error.message;
      errEl.classList.remove('is-hidden');
      return;
    }
    toast('Subject created.');
  }
  closeSubjectModal();
  await loadAllData();
}

async function deleteSubject(subjectId, btn) {
  if (!db) {
    showToast('Not connected to database.', 'error');
    return;
  }
  if (btn && !btn.dataset.armed) {
    btn.dataset.armed = '1';
    const span = btn.querySelector('span');
    const old = span.textContent;
    span.textContent = 'Confirm delete';
    setTimeout(() => {
      delete btn.dataset.armed;
      span.textContent = old;
    }, 3000);
    return;
  }
  const { error } = await db.from('subjects').delete().eq('id', subjectId);
  if (error) {
    showToast('Delete failed: ' + error.message, 'error');
    return;
  }
  toast('Subject and its chapters deleted.');
  await loadAllData();
}

/* ---------------- Chapter CRUD ---------------- */

function openChapterModal(subjectId, chapter) {
  state.chapterModalSubjectId = subjectId;
  state.editingChapterId = chapter ? chapter.id : null;
  resetChapterDeleteButton();
  $('chapter-modal-title').textContent = chapter ? 'Edit chapter' : 'Add chapter';
  $('chapter-input-title').value = chapter ? chapter.title : '';
  $('chapter-input-date').value = chapter && chapter.target_date ? chapter.target_date : '';
  const errEl = $('chapter-form-error');
  errEl.classList.add('is-hidden');
  errEl.textContent = '';
  $('chapter-delete').classList.toggle('is-hidden', !chapter);
  $('chapter-modal-backdrop').classList.remove('is-hidden');
  $('chapter-input-title').focus();
}

function closeChapterModal() {
  $('chapter-modal-backdrop').classList.add('is-hidden');
  state.editingChapterId = null;
  state.chapterModalSubjectId = null;
  resetChapterDeleteButton();
}

function resetChapterDeleteButton() {
  state.chapterDeleteArmed = false;
  const label = $('chapter-delete-label');
  if (label) label.textContent = 'Delete';
}

async function saveChapter(submitEvent) {
  submitEvent.preventDefault();
  if (!db) {
    showToast('Not connected to database.', 'error');
    return;
  }
  const title = $('chapter-input-title').value.trim();
  const date = $('chapter-input-date').value || null;
  const errEl = $('chapter-form-error');

  if (!title) {
    errEl.textContent = 'Enter a chapter title.';
    errEl.classList.remove('is-hidden');
    return;
  }
  errEl.classList.add('is-hidden');

  if (state.editingChapterId) {
    const { error } = await db
      .from('chapters')
      .update({ title, target_date: date })
      .eq('id', state.editingChapterId);
    if (error) {
      errEl.textContent = 'Save failed: ' + error.message;
      errEl.classList.remove('is-hidden');
      return;
    }
    toast('Chapter updated.');
  } else {
    const existing = state.chapters.filter((c) => c.subject_id === state.chapterModalSubjectId);
    let maxOrder = -1;
    for (const c of existing) {
      if ((c.display_order || 0) > maxOrder) maxOrder = c.display_order || 0;
    }
    const { error } = await db.from('chapters').insert({
      subject_id: state.chapterModalSubjectId,
      title,
      target_date: date,
      done: false,
      display_order: maxOrder + 1,
    });
    if (error) {
      errEl.textContent = 'Save failed: ' + error.message;
      errEl.classList.remove('is-hidden');
      return;
    }
    toast('Chapter added.');
  }
  closeChapterModal();
  await loadAllData();
}

async function deleteChapter() {
  if (!db) {
    showToast('Not connected to database.', 'error');
    return;
  }
  if (!state.editingChapterId) return;
  if (!state.chapterDeleteArmed) {
    state.chapterDeleteArmed = true;
    $('chapter-delete-label').textContent = 'Confirm delete';
    state.chapterDeleteTimer = setTimeout(() => resetChapterDeleteButton(), 3000);
    return;
  }
  clearTimeout(state.chapterDeleteTimer);
  const { error } = await db.from('chapters').delete().eq('id', state.editingChapterId);
  if (error) {
    const errEl = $('chapter-form-error');
    errEl.textContent = 'Delete failed: ' + error.message;
    errEl.classList.remove('is-hidden');
    resetChapterDeleteButton();
    return;
  }
  resetChapterDeleteButton();
  closeChapterModal();
  toast('Chapter deleted.');
  await loadAllData();
}

async function toggleChapter(chapterId, done) {
  if (!db) {
    showToast('Not connected to database.', 'error');
    return;
  }
  const { error } = await db.from('chapters').update({ done }).eq('id', chapterId);
  if (error) {
    showToast('Could not update the chapter: ' + error.message, 'error');
    await loadAllData();
    return;
  }
  await loadAllData();
}

/* ---------------- Rendering ---------------- */

function renderAll() {
  renderExams();
  renderTimeline();
  renderSubjects();
  renderToday();
}

function renderExams() {
  const grid = $('exams-grid');
  const empty = $('exams-empty');
  const actions = $('exams-actions');
  grid.replaceChildren();

  if (!state.exams.length) {
    empty.classList.remove('is-hidden');
    actions.classList.add('is-hidden');
    return;
  }
  empty.classList.add('is-hidden');
  actions.classList.remove('is-hidden');

  for (const exam of state.exams) {
    grid.appendChild(renderExamCard(exam));
  }
  tickCountdowns();
}

function renderExamCard(exam) {
  const card = el('div', 'exam-card');
  card.dataset.examId = exam.id;

  const top = el('div', 'exam-card-top');
  const title = el('h3', null, exam.subject);
  top.appendChild(title);
  top.appendChild(el('span', 'type-tag', EXAM_TYPES[exam.type] || exam.type));
  card.appendChild(top);

  const dateLine = el('div', 'exam-card-date', fmtDateDow(exam.date) + (exam.time ? ' · ' + exam.time : ''));
  card.appendChild(dateLine);

  if (exam.notes) {
    card.appendChild(el('p', 'notes', exam.notes));
  }

  const target = examMoment(exam);
  const now = Date.now();
  let cd;
  if (target < now) {
    cd = el('div', 'countdown countdown-past', 'Held');
  } else {
    cd = el('div', 'countdown');
    cd.dataset.target = String(target);
  }
  card.appendChild(cd);

  const tools = el('div', 'card-tools');
  const editBtn = el('button', 'btn btn-ghost');
  editBtn.type = 'button';
  editBtn.appendChild(icon('edit'));
  editBtn.appendChild(el('span', null, 'Edit'));
  editBtn.addEventListener('click', () => openExamModal(exam));
  tools.appendChild(editBtn);

  const delBtn = el('button', 'btn btn-danger-ghost');
  delBtn.type = 'button';
  delBtn.appendChild(icon('trash'));
  delBtn.appendChild(el('span', null, 'Delete'));
  delBtn.addEventListener('click', (e) => {
    deleteExamFromCard(exam.id, e.currentTarget);
  });
  tools.appendChild(delBtn);
  card.appendChild(tools);

  return card;
}

function renderTimeline() {
  const list = $('timeline-list');
  const empty = $('timeline-empty');
  list.replaceChildren();

  if (!state.exams.length) {
    empty.classList.remove('is-hidden');
    return;
  }
  empty.classList.add('is-hidden');

  const sorted = [...state.exams].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const monthNames = [
    'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
    'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
  ];

  let lastMonthKey = '';
  const tStr = todayStr();

  for (const exam of sorted) {
    const [y, m, d] = exam.date.split('-').map(Number);
    const monthKey = exam.date.slice(0, 7);
    if (monthKey !== lastMonthKey) {
      lastMonthKey = monthKey;
      const header = el('p', 'section-label tl-month', monthNames[m - 1] + ' ' + y);
      list.appendChild(header);
    }

    const row = el('div', 'tl-row' + (exam.date < tStr ? ' is-past' : ''));

    const dayNum = el('span', 'tl-day', String(d));
    row.appendChild(dayNum);

    const mid = el('div', 'tl-mid');
    mid.appendChild(el('span', 'tl-subject', exam.subject));
    mid.appendChild(el('span', 'type-tag', EXAM_TYPES[exam.type] || exam.type));
    row.appendChild(mid);

    const dd = daysFromNow(exam.date);
    let dayText;
    if (dd < 0) dayText = Math.abs(dd) + ' days ago';
    else if (dd === 0) dayText = 'Today';
    else dayText = 'In ' + dd + ' days';
    row.appendChild(el('span', 'tl-days', dayText));

    list.appendChild(row);
  }
}

function renderSubjects() {
  const list = $('subjects-list');
  const empty = $('subjects-empty');
  const actions = $('subjects-actions');
  list.replaceChildren();

  if (!state.subjects.length) {
    empty.classList.remove('is-hidden');
    actions.classList.add('is-hidden');
    return;
  }
  empty.classList.add('is-hidden');
  actions.classList.remove('is-hidden');

  for (const subject of state.subjects) {
    list.appendChild(renderSubjectBlock(subject));
  }
}

function makeReadinessRing(percent) {
  const wrap = el('div', 'ring-wrap');
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('class', 'ring');
  svg.setAttribute('width', '80');
  svg.setAttribute('height', '80');
  svg.setAttribute('viewBox', '0 0 80 80');
  svg.setAttribute('aria-hidden', 'true');

  const track = document.createElementNS(svgNS, 'circle');
  track.setAttribute('cx', '40');
  track.setAttribute('cy', '40');
  track.setAttribute('r', '34');
  track.setAttribute('fill', 'none');
  track.setAttribute('stroke', 'var(--border)');
  track.setAttribute('stroke-width', '6');
  svg.appendChild(track);

  const fillArc = document.createElementNS(svgNS, 'circle');
  const C = 2 * Math.PI * 34;
  const clamped = Math.max(0, Math.min(100, percent));
  fillArc.setAttribute('cx', '40');
  fillArc.setAttribute('cy', '40');
  fillArc.setAttribute('r', '34');
  fillArc.setAttribute('fill', 'none');
  fillArc.setAttribute('stroke', 'var(--accent)');
  fillArc.setAttribute('stroke-width', '6');
  fillArc.setAttribute('stroke-linecap', 'round');
  fillArc.setAttribute('stroke-dasharray', String(C));
  fillArc.setAttribute('stroke-dashoffset', String(C * (1 - clamped / 100)));
  fillArc.setAttribute('transform', 'rotate(-90 40 40)');
  svg.appendChild(fillArc);

  wrap.appendChild(svg);
  wrap.appendChild(el('span', 'ring-num', Math.round(clamped) + '%'));
  return wrap;
}

function renderSubjectBlock(subject) {
  const prog = progressFor(subject.id);
  const block = el('div', 'subject-block');
  block.dataset.subjectId = subject.id;

  const ringCol = el('div', 'subject-ring');
  ringCol.appendChild(makeReadinessRing(prog.percent));
  ringCol.appendChild(el('span', 'type-tag', prog.verdict));
  block.appendChild(ringCol);

  const head = el('div', 'subject-block-head');

  const nameWrap = el('div');
  const name = el('h3', null, subject.name);
  nameWrap.appendChild(name);
  const meta = el('div', 'subject-meta');
  const pct = el('span', 'percent', prog.done + ' / ' + prog.total + ' done · ' + prog.percent + '% · readiness ' + prog.readiness);
  meta.appendChild(pct);
  nameWrap.appendChild(meta);
  const linkedExam = state.exams.find((e) => e.id === subject.exam_id);
  if (prog.daysUntilExam !== null) {
    nameWrap.appendChild(el('span', 'si-sub', 'Exam in ' + prog.daysUntilExam + ' days'));
  }
  head.appendChild(nameWrap);

  const tools = el('div', 'subject-tools');
  const addChBtn = el('button', 'btn btn-primary');
  addChBtn.type = 'button';
  addChBtn.appendChild(icon('plus'));
  addChBtn.appendChild(el('span', null, 'Add chapter'));
  addChBtn.addEventListener('click', () => openChapterModal(subject.id, null));
  tools.appendChild(addChBtn);

  const editBtn = el('button', 'btn btn-ghost');
  editBtn.type = 'button';
  editBtn.appendChild(icon('edit'));
  editBtn.appendChild(el('span', null, 'Edit'));
  editBtn.addEventListener('click', () => openSubjectModal(subject));
  tools.appendChild(editBtn);

  const delBtn = el('button', 'btn btn-danger-ghost');
  delBtn.type = 'button';
  delBtn.appendChild(icon('trash'));
  delBtn.appendChild(el('span', null, 'Delete'));
  delBtn.addEventListener('click', (e) => {
    deleteSubject(subject.id, e.currentTarget);
  });
  tools.appendChild(delBtn);
  head.appendChild(tools);

  block.appendChild(head);

  if (linkedExam) {
    const examNote = el('p', 'si-sub', 'Board exam: ' + linkedExam.subject + ' · ' + fmtDate(linkedExam.date));
    block.appendChild(examNote);
  }

  const ul = el('ul', 'chapter-list');
  const chapters = state.chapters.filter((c) => c.subject_id === subject.id);
  if (!chapters.length) {
    const li = el('li');
    li.appendChild(el('span', 'chapter-title', 'No chapters yet. Use Add chapter to start tracking.'));
    ul.appendChild(li);
  }
  const tStr = todayStr();
  const dragEnabled = !window.matchMedia('(max-width: 640px)').matches;
  for (const ch of chapters) {
    const li = el('li', ch.done ? 'is-done' : '');

    if (dragEnabled) {
      li.draggable = true;
      const grip = el('span', 'grip');
      grip.appendChild(icon('grip'));
      li.appendChild(grip);
      li.addEventListener('dragstart', (e) => {
        state.drag = { chapterId: ch.id, subjectId: subject.id };
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', ch.id);
      });
      li.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        clearDropMarks(ul);
        const rect = li.getBoundingClientRect();
        if (e.clientY < rect.top + rect.height / 2) li.classList.add('drop-above');
        else li.classList.add('drop-below');
      });
      li.addEventListener('dragleave', () => clearDropMarks(ul));
      li.addEventListener('drop', async (e) => {
        e.preventDefault();
        const rect = li.getBoundingClientRect();
        const insertBelow = e.clientY >= rect.top + rect.height / 2;
        clearDropMarks(ul);
        await handleChapterDrop(subject.id, ch.id, insertBelow);
      });
    }

    const check = el('button', 'check' + (ch.done ? ' is-on' : ''));
    check.type = 'button';
    check.setAttribute('aria-label', ch.done ? 'Mark not done' : 'Mark done');
    check.appendChild(icon('check'));
    check.addEventListener('click', () => toggleChapter(ch.id, !ch.done));
    li.appendChild(check);

    li.appendChild(el('span', 'chapter-title', ch.title));

    if (ch.target_date) {
      const overdue = !ch.done && ch.target_date < tStr;
      const dt = el('span', 'chapter-date' + (overdue ? ' is-overdue' : ''), fmtDate(ch.target_date));
      if (overdue) dt.title = 'Target date has passed';
      li.appendChild(dt);
    }

    const edit = el('button', 'chapter-edit');
    edit.type = 'button';
    edit.setAttribute('aria-label', 'Edit chapter');
    edit.appendChild(icon('edit'));
    edit.addEventListener('click', () => openChapterModal(subject.id, ch));
    li.appendChild(edit);

    ul.appendChild(li);
  }
  block.appendChild(ul);

  ul.addEventListener('dragend', () => clearDropMarks(ul));

  return block;
}

function clearDropMarks(ul) {
  ul.querySelectorAll('.drop-above, .drop-below').forEach((node) => {
    node.classList.remove('drop-above');
    node.classList.remove('drop-below');
  });
}

async function handleChapterDrop(subjectId, targetChapterId, insertBelow) {
  if (!db) {
    showToast('Not connected to database.', 'error');
    return;
  }
  if (!state.drag || !state.drag.chapterId) return;
  const draggedId = state.drag.chapterId;
  if (draggedId === targetChapterId) {
    state.drag = null;
    return;
  }

  const list = state.chapters
    .filter((c) => c.subject_id === subjectId)
    .sort((a, b) => ((a.display_order || 0) - (b.display_order || 0)));
  const fromIdx = list.findIndex((c) => c.id === draggedId);
  const targetIdx = list.findIndex((c) => c.id === targetChapterId);
  if (fromIdx === -1 || targetIdx === -1) {
    state.drag = null;
    return;
  }
  const moving = list.splice(fromIdx, 1)[0];
  let insertAt = list.findIndex((c) => c.id === targetChapterId);
  if (insertBelow) insertAt += 1;
  list.splice(insertAt, 0, moving);

  const updates = list.map((c, i) => ({ id: c.id, display_order: i }));
  state.chapters.forEach((c) => {
    const u = updates.find((u2) => u2.id === c.id);
    if (u) c.display_order = u.display_order;
  });
  renderSubjects();

  const results = await Promise.all(
    updates.map((u) => db.from('chapters').update({ display_order: u.display_order }).eq('id', u.id))
  );
  for (const r of results) {
    if (r.error) {
      showToast('Could not save the new order: ' + r.error.message, 'error');
      break;
    }
  }
  state.drag = null;
}

/* ---------------- Today: study plan ---------------- */

function renderToday() {
  const empty = $('today-empty');
  const body = $('today-body');
  const sub = $('today-sub');
  const hero = $('today-hero');
  const heroSubject = $('hero-subject');
  const heroCountdown = $('hero-countdown');
  const heroDate = $('hero-date');
  const noExam = $('today-no-exam');
  const weekRow = $('week-row');
  const studyList = $('study-list');
  const allDone = $('study-all-done');
  const ringRow = $('ring-row');

  studyList.replaceChildren();
  weekRow.replaceChildren();
  ringRow.replaceChildren();
  hero.classList.add('is-hidden');
  noExam.classList.add('is-hidden');

  if (!state.exams.length && !state.subjects.length) {
    sub.textContent = 'Load the preset to get exam countdowns, subjects and a study plan.';
    empty.classList.remove('is-hidden');
    body.classList.add('is-hidden');
    return;
  }
  empty.classList.add('is-hidden');
  body.classList.remove('is-hidden');

  const upcoming = state.exams.filter((e) => examMoment(e) >= Date.now() && e.type === 'exam');
  if (upcoming.length) {
    const next = upcoming[0];
    const days = daysFromNow(next.date);
    sub.textContent =
      'Next board exam: ' +
      next.subject +
      ' on ' +
      fmtDateDow(next.date) +
      (days > 0 ? ' (' + days + ' days to go)' : ' (today)');
    hero.classList.remove('is-hidden');
    heroSubject.textContent = next.subject;
    heroCountdown.dataset.heroTarget = String(examMoment(next));
    heroDate.textContent = fmtLongDateTime(next);
    tickHero();
  } else {
    sub.textContent = 'No upcoming board exam on your calendar.';
    noExam.classList.remove('is-hidden');
  }

  const weekItems = state.exams
    .filter((e) => examMoment(e) >= Date.now() && e.type !== 'result')
    .slice(0, 3);
  if (weekItems.length) {
    for (const ex of weekItems) {
      const card = el('div', 'card week-card');
      card.appendChild(el('div', 'week-date', fmtDate(ex.date)));
      card.appendChild(el('div', 'week-label', ex.subject));
      const d = daysFromNow(ex.date);
      card.appendChild(el('div', 'week-days', d === 0 ? 'Today' : 'In ' + d + ' days'));
      weekRow.appendChild(card);
    }
  } else {
    weekRow.appendChild(el('p', 'panel-sub', 'No dated items this week.'));
  }

  if (!state.subjects.length) {
    allDone.classList.add('is-hidden');
    studyList.appendChild(el('p', 'panel-sub', 'Create subjects and your study plan appears here.'));
  } else {
    const byWeak = state.subjects
      .map((s) => ({ subject: s, prog: progressFor(s.id) }))
      .sort((a, b) => a.prog.readiness - b.prog.readiness)
      .slice(0, 3);

    let anyPending = false;
    for (const entry of byWeak) {
      const prog = entry.prog;
      const pending = Math.max(0, prog.total - prog.done);
      if (pending > 0) anyPending = true;
      const row = el('div', 'study-item');
      const text = el('div', 'si-text');
      text.appendChild(el('div', 'si-title', entry.subject.name));
      let line =
        prog.done + ' of ' + prog.total + ' chapters done · ' +
        prog.percent + '% · Readiness ' + prog.readiness + ' · ' + prog.verdict;
      if (prog.daysUntilExam !== null) {
        line += '. Exam in ' + prog.daysUntilExam + ' days, ' + pending + ' chapters pending.';
      } else {
        line += '. ' + pending + ' chapters pending.';
      }
      text.appendChild(el('div', 'si-sub', line));
      row.appendChild(text);

      if (pending > 0) {
        const nextCh = nextIncompleteChapter(entry.subject.id);
        if (nextCh) {
          const doneBtn = el('button', 'btn btn-primary');
          doneBtn.type = 'button';
          doneBtn.appendChild(icon('check'));
          doneBtn.appendChild(el('span', null, 'Mark next chapter done'));
          doneBtn.addEventListener('click', () => toggleChapter(nextCh.id, true));
          row.appendChild(doneBtn);
        }
        const focusBtn = el('button', 'btn btn-ghost');
        focusBtn.type = 'button';
        focusBtn.appendChild(icon('clock'));
        focusBtn.appendChild(el('span', null, 'Focus'));
        focusBtn.addEventListener('click', () => pomoStartFocus(entry.subject.name));
        row.appendChild(focusBtn);
      } else {
        row.appendChild(el('span', 'type-tag', 'All chapters done'));
      }
      studyList.appendChild(row);
    }
    allDone.classList.toggle('is-hidden', anyPending);
  }

  if (state.subjects.length) {
    for (const s of state.subjects) {
      const prog = progressFor(s.id);
      const cell = el('div', 'ring-cell');
      cell.appendChild(makeReadinessRing(prog.percent));
      cell.appendChild(el('span', 'type-tag', prog.verdict));
      cell.appendChild(el('div', 'si-sub', s.name));
      ringRow.appendChild(cell);
    }
  } else {
    ringRow.appendChild(el('p', 'panel-sub', 'Add subjects to see readiness rings.'));
  }
}

function nextIncompleteChapter(subjectId) {
  const candidates = state.chapters
    .filter((c) => c.subject_id === subjectId && !c.done)
    .sort((a, b) => {
      const at = a.target_date || '9999-12-31';
      const bt = b.target_date || '9999-12-31';
      return at < bt ? -1 : at > bt ? 1 : 0;
    });
  return candidates.length ? candidates[0] : null;
}
/* ---------------- Pomodoro timer ---------------- */

const POMO_WORK_SECS = 25 * 60;
const POMO_BREAK_SECS = 5 * 60;
const POMO_CIRC = 2 * Math.PI * 72;

function pomoRender() {
  const timeEl = $('pomo-time');
  const arc = $('pomo-arc');
  const modeEl = $('pomo-mode');
  const subjectEl = $('pomo-subject');
  const startBtn = $('pomo-start');
  const startLabel = $('pomo-start-label');
  const pauseBtn = $('pomo-pause');
  const resetBtn = $('pomo-reset');
  const p = state.pomo;

  const mins = Math.floor(p.remaining / 60);
  const secs = p.remaining % 60;
  const p2 = (n) => String(n).padStart(2, '0');
  timeEl.textContent = p2(mins) + ':' + p2(secs);

  const elapsed = p.total - p.remaining;
  arc.setAttribute('stroke-dasharray', String(POMO_CIRC));
  arc.setAttribute('stroke-dashoffset', String(POMO_CIRC * (elapsed / p.total)));

  modeEl.textContent = p.mode === 'work' ? 'Focus 25 min' : 'Break 5 min';
  subjectEl.textContent = p.subjectName ? p.subjectName : (p.mode === 'work' ? 'Pomodoro' : 'Break');

  const running = p.running;
  startBtn.classList.toggle('is-hidden', running);
  pauseBtn.classList.toggle('is-hidden', !running);
  resetBtn.classList.toggle('is-hidden', !running);
  if (!running) {
    startLabel.textContent = p.mode === 'work' ? 'Start focus' : 'Start break';
  }
}

function pomoStart() {
  const p = state.pomo;
  if (p.running) return;
  p.running = true;
  p.intervalId = setInterval(pomoTick, 1000);
  pomoRender();
}

function pomoPause() {
  const p = state.pomo;
  if (!p.running) return;
  p.running = false;
  if (p.intervalId) {
    clearInterval(p.intervalId);
    p.intervalId = null;
  }
  pomoRender();
}

function pomoReset() {
  pomoPause();
  const p = state.pomo;
  if (p.mode === 'break') {
    p.mode = 'work';
    p.subjectName = null;
  }
  p.total = p.mode === 'work' ? POMO_WORK_SECS : POMO_BREAK_SECS;
  p.remaining = p.total;
  pomoRender();
}

function pomoTick() {
  const p = state.pomo;
  p.remaining -= 1;
  if (p.remaining <= 0) {
    p.remaining = 0;
    pomoRender();
    pomoPause();
    pomoFlash();
    p.mode = 'break';
    p.total = POMO_BREAK_SECS;
    p.remaining = POMO_BREAK_SECS;
    setTimeout(() => {
      pomoRender();
      pomoStart();
    }, 3000);
    return;
  }
  pomoRender();
}

function pomoFlash() {
  const card = $('pomo-card');
  card.classList.add('is-flash');
  setTimeout(() => card.classList.remove('is-flash'), 3000);
}

function pomoStartFocus(subjectName) {
  const p = state.pomo;
  pomoPause();
  p.mode = 'work';
  p.subjectName = subjectName;
  p.total = POMO_WORK_SECS;
  p.remaining = POMO_WORK_SECS;
  pomoRender();
  pomoStart();
  $('pomo-card').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/* ---------------- Countdown ticker ---------------- */

function tickCountdowns() {
  tickHero();
  document.querySelectorAll('.countdown[data-target]').forEach((node) => {
    const target = Number(node.dataset.target);
    const { past, text } = fmtCountdown(target);
    if (past) {
      node.textContent = 'Held';
      node.classList.add('countdown-past');
    } else {
      node.textContent = text;
    }
  });
}

/* ---------------- Tabs ---------------- */

function switchTab(name) {
  state.activeTab = name;
  document.querySelectorAll('.tab').forEach((t) => {
    t.classList.toggle('is-active', t.dataset.tab === name);
  });
  document.querySelectorAll('.panel').forEach((p) => {
    p.classList.toggle('is-active', p.id === 'panel-' + name);
  });
}

function wireTabs() {
  document.querySelectorAll('.tab:not([disabled])').forEach((t) => {
    t.addEventListener('click', () => switchTab(t.dataset.tab));
  });
}

/* ---------------- UI wiring (listeners only, no db calls) ---------------- */

function wireUi() {
  wireTabs();

  const todayPreset = $('today-load-preset');
  if (todayPreset) todayPreset.addEventListener('click', () => insertPreset(CBSE_CLASS10_PRESET));
  const todayNoExamPreset = $('today-noexam-preset');
  if (todayNoExamPreset) todayNoExamPreset.addEventListener('click', () => insertPreset(CBSE_CLASS10_PRESET));

  $('pomo-start').addEventListener('click', pomoStart);
  $('pomo-pause').addEventListener('click', pomoPause);
  $('pomo-reset').addEventListener('click', pomoReset);

  const tlGoto = $('timeline-goto-exams');
  if (tlGoto) tlGoto.addEventListener('click', () => switchTab('exams'));

  $('exams-add').addEventListener('click', () => openExamModal(null));
  $('exams-add-first').addEventListener('click', () => openExamModal(null));
  $('exams-preset-10').addEventListener('click', () => insertPreset(CBSE_CLASS10_PRESET));
  $('exams-preset-12').addEventListener('click', () => insertPreset(CBSE_CLASS12_PRESET));

  $('exam-form').addEventListener('submit', saveExam);
  $('exam-cancel').addEventListener('click', closeExamModal);
  $('exam-modal-close').addEventListener('click', closeExamModal);
  $('exam-delete').addEventListener('click', deleteExam);
  $('exam-modal-backdrop').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeExamModal();
  });

  $('subjects-add').addEventListener('click', () => openSubjectModal(null));
  $('subjects-add-first').addEventListener('click', () => openSubjectModal(null));
  $('subject-form').addEventListener('submit', saveSubject);
  $('subject-cancel').addEventListener('click', closeSubjectModal);
  $('subject-modal-close').addEventListener('click', closeSubjectModal);
  $('subject-modal-backdrop').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeSubjectModal();
  });

  $('chapter-form').addEventListener('submit', saveChapter);
  $('chapter-cancel').addEventListener('click', closeChapterModal);
  $('chapter-modal-close').addEventListener('click', closeChapterModal);
  $('chapter-delete').addEventListener('click', deleteChapter);
  $('chapter-modal-backdrop').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeChapterModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeExamModal();
      closeSubjectModal();
      closeChapterModal();
    }
  });

  switchTab('today');
  renderAll();
  pomoRender();
}

/* ---------------- Boot ---------------- */

document.addEventListener('DOMContentLoaded', async () => {
  const ok = initSupabase();
  if (!ok) {
    const sub = $('today-sub');
    if (sub) sub.textContent = 'Setup needed: add your Supabase URL and anon key to config.js.';
    switchTab('today');
    return;
  }
  await signInAnon();
  await loadAllData();
  wireUi();
  countdownTimer = setInterval(tickCountdowns, 1000);
});
