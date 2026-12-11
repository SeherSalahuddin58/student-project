'use strict';
/* ============================ Helpers ============================ */
const $ = s => document.querySelector(s), $$ = s => document.querySelectorAll(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const fdate = s => s ? new Date(String(s).slice(0, 10) + 'T00:00:00').toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric'}) : '-';
const daysTo = s => Math.round((new Date(String(s).slice(0, 10) + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
const ROLES = {admin:'Administrator', teacher:'Teacher', student:'Student'};
const S = {token: localStorage.getItem('token'), user: JSON.parse(localStorage.getItem('user') || 'null'), dark: localStorage.getItem('dark') === '1'};
let TIMER = null;

function setSession(r) { S.token = r.token; S.user = r.user; localStorage.setItem('token', r.token); localStorage.setItem('user', JSON.stringify(r.user)); }
function logout() { S.token = S.user = null; localStorage.removeItem('token'); localStorage.removeItem('user'); location.hash = '#/'; }
async function api(path, method = 'GET', body) {
  const r = await fetch('/api' + path, {method, headers: {'Content-Type':'application/json', ...(S.token ? {Authorization:'Bearer ' + S.token} : {})}, body: body ? JSON.stringify(body) : undefined});
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && S.token) { logout(); throw new Error(data.error || 'Session expired'); }
  if (!r.ok) throw new Error(data.error || 'Request failed');
  return data;
}
function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'show' + (err ? ' err' : ''); clearTimeout(toast.t); toast.t = setTimeout(() => t.className = '', 2800); }
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };
const v = id => $('#' + id).value;
const view = h => { $('#app').innerHTML = h; };
const closeM = () => $('#dlg').close();

const fld = (id, label, val = '', type = 'text', extra = '') => `<div class="fg"><label>${label}</label><input id="${id}" type="${type}" value="${esc(val)}" ${extra}></div>`;
const area = (id, label, val = '') => `<div class="fg"><label>${label}</label><textarea id="${id}">${esc(val)}</textarea></div>`;
const sel = (id, label, opts, val) => `<div class="fg"><label>${label}</label><select id="${id}">${opts.map(([k, t]) => `<option value="${esc(k)}" ${String(k) === String(val ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;
function modal(title, body, onSave, label = 'Save', wide) {
  const d = $('#dlg'); d.className = wide ? 'wide' : '';
  d.innerHTML = `<h3>${title}</h3>${body}<div class="actions"><button class="btn ghost" onclick="closeM()">${onSave ? 'Cancel' : 'Close'}</button> ${onSave ? `<button class="btn" id="mok">${label}</button>` : ''}</div>`;
  if (onSave) $('#mok').onclick = guard(async () => { await onSave(); });
  d.showModal();
}
const tbl = (heads, rows, empty = 'No records found.') => `<div class="tablewrap"><table><thead><tr>${heads.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${heads.length}" class="empty">${empty}</td></tr>`}</tbody></table></div>`;
const person = (n, sub) => `<div class="user"><div class="avatar">${initials(n)}</div><div><b>${esc(n)}</b>${sub ? `<div class="muted">${esc(sub)}</div>` : ''}</div></div>`;
const stat = (l, n, c = '') => `<div class="card stat ${c}"><div class="lbl">${l}</div><div class="num">${n}</div></div>`;
const badge = (t, c = '') => `<span class="badge ${c}">${esc(t)}</span>`;
const pct = x => x == null ? '<span class="muted">-</span>' : `<span class="mini"><div class="mbar" style="width:${x}%"></div></span>${x}%`;
const bars = items => { const m = Math.max(1, ...items.map(i => i.count)); return items.map(i => `<div class="bar-row"><div class="name">${esc(i.name)}</div><div class="track"><div class="bar" style="width:${i.count / m * 100}%"></div></div><b>${i.count}</b></div>`).join('') || '<p class="muted">No data yet.</p>'; };
const letter = p => p >= 85 ? 'A' : p >= 70 ? 'B' : p >= 60 ? 'C' : p >= 50 ? 'D' : 'F';
const due = d => { if (!d) return badge('No deadline', 'none'); const n = daysTo(d); return n < 0 ? badge(`Overdue by ${-n} day(s)`, 'bad') : n === 0 ? badge('Due today', 'bad') : badge(`Due in ${n} day(s)`, n <= 3 ? 'bad' : ''); };
const AUD = {all:'Everyone', students:'Students', teachers:'Teachers'};
const annCards = (list, canDel) => list.map(a => `<div class="card ann"><div class="annh"><b>${esc(a.title)}</b>${badge(AUD[a.audience])}</div><p>${esc(a.body)}</p><div class="muted">${esc(a.author || 'Admin')} &middot; ${fdate(a.created_at)} ${canDel(a) ? `<button class="sm del" style="float:right" onclick="delAnn(${a.id})">Delete</button>` : ''}</div></div>`).join('') || '<div class="card muted">No announcements yet.</div>';
const noCourse = `<div class="card"><h3>No course selected</h3><p class="muted">You are not enrolled in a course yet. Open your Profile and choose a course.</p><a class="btn" style="text-decoration:none;display:inline-block" href="#/student/profile">Go to Profile</a></div>`;

/* ============================ Icons / Nav ============================ */
const ICON = {
  dashboard:'<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  users:'<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  book:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  check:'<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  info:'<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
  bell:'<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  user:'<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  award:'<circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>'
};
const NAV = {
  admin:[['dashboard','Dashboard','dashboard'],['students','Students','users'],['teachers','Teachers','user'],['courses','Courses','book'],['attendance','Attendance','check'],['announcements','Announcements','bell'],['profile','My Profile','user'],['system','System Info','info']],
  teacher:[['dashboard','Dashboard','dashboard'],['classes','My Classes','book'],['students','My Students','users'],['attendance','Attendance','check'],['assignments','Assignments','file'],['grades','Gradebook','award'],['announcements','Announcements','bell'],['profile','My Profile','user']],
  student:[['dashboard','Dashboard','dashboard'],['course','My Course','book'],['attendance','My Attendance','check'],['assignments','Assignments','file'],['grades','My Grades','award'],['announcements','Announcements','bell'],['profile','My Profile','user']]
};
const PAGES = {admin:{}, teacher:{}, student:{}};

/* ============================ Router ============================ */
function applyTheme(d) { document.body.classList.toggle('dark', d); }
function route() {
  clearInterval(TIMER);
  const [a, b] = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  window.scrollTo(0, 0);
  if (!a) { applyTheme(false); return landing(); }
  if (a === 'login' || a === 'signup') { applyTheme(false); return guard(authPage)(a, b); }
  if (ROLES[a]) {
    if (!S.token || !S.user) { location.hash = '#/login/' + a; return; }
    if (S.user.role !== a) { location.hash = `#/${S.user.role}/${b || 'dashboard'}`; return; }
    applyTheme(S.dark); return appShell(a, b || 'dashboard');
  }
  location.hash = '#/';
}
window.addEventListener('hashchange', route);

/* ============================ Landing page ============================ */
const SLIDES = [
  {tag:'Smart campus platform', h:'One platform for administrators, teachers and students', p:'Manage admissions, classes, attendance, assignments and results from a single secure web application.', pts:['Role based portals','Live attendance tracking','Assignments and grading','Announcements and profiles']},
  {tag:'Teacher portal', h:'Run your classes with less paperwork', p:'Take attendance in one click, publish assignments, review submissions and maintain a complete gradebook.', pts:['One click attendance','Assignment tracking','Gradebook with averages','Class announcements']},
  {tag:'Student portal', h:'Stay on top of your learning', p:'Follow your attendance, submit assignments before the deadline and watch your grades throughout the term.', pts:['Attendance percentage','Deadline reminders','Online submissions','Grade history']},
  {tag:'Built with DevOps', h:'Every commit is built and deployed automatically', p:'GitHub, Jenkins and Docker work together so that each push produces a tested build and a fresh deployment.', pts:['GitHub repository','Jenkins pipeline','Docker containers','Automated health checks']}
];
let SI = 0;
function slideTo(i) { SI = (i + SLIDES.length) % SLIDES.length; $('#strack').style.transform = `translateX(-${SI * 100}%)`; $$('.dots i').forEach((d, k) => d.classList.toggle('on', k === SI)); }
const goto = id => document.getElementById(id).scrollIntoView({behavior:'smooth'});
function landing() {
  $('#root').innerHTML = `<div class="land">
  <header class="lnav"><div class="logo">Student Management System</div>
    <a class="lk" onclick="goto('portals')">Portals</a><a class="lk" onclick="goto('features')">Features</a><a class="lk" onclick="goto('devops')">DevOps</a>
    <button class="btn light" onclick="location.hash='#/login'">Sign In</button><button class="btn" onclick="location.hash='#/signup'">Sign Up</button></header>
  <section class="slider" onmouseenter="clearInterval(TIMER)" onmouseleave="TIMER=setInterval(()=>slideTo(SI+1),6000)">
    <div class="strack" id="strack">${SLIDES.map((s, i) => `<div class="slide"><div><span class="tag">${s.tag}</span><h2>${s.h}</h2><p>${s.p}</p>
      <div class="cta"><button class="btn" onclick="location.hash='#/signup'">Create an account</button><button class="btn light" onclick="location.hash='#/login'">Sign in to portal</button></div></div>
      <div class="panel">${s.pts.map(x => `<div>${x}</div>`).join('')}</div></div>`).join('')}</div>
    <button class="sarrow l" onclick="slideTo(SI-1)">&#8249;</button><button class="sarrow r" onclick="slideTo(SI+1)">&#8250;</button>
    <div class="dots">${SLIDES.map((s, i) => `<i class="${i ? '' : 'on'}" onclick="slideTo(${i})"></i>`).join('')}</div>
  </section>
  <div class="strip"><div><b id="n_s">-</b><span>Students</span></div><div><b id="n_t">-</b><span>Teachers</span></div><div><b id="n_c">-</b><span>Courses</span></div></div>
  <section class="sec" id="portals"><h2>Choose your portal</h2><p class="sub">Every role gets its own dashboard, tools and permissions.</p>
    <div class="pgrid">
      <div class="pcard a"><h3>Admin Portal</h3><span class="muted">For school administration</span><ul><li>Manage students and teachers</li><li>Create courses and assign teachers</li><li>Monitor attendance trends</li><li>Publish announcements</li></ul><button class="btn" onclick="location.hash='#/login/admin'">Open Admin Portal</button></div>
      <div class="pcard t"><h3>Teacher Portal</h3><span class="muted">For faculty members</span><ul><li>Take daily attendance</li><li>Create assignments and view submissions</li><li>Record marks in the gradebook</li><li>Message your students</li></ul><button class="btn" onclick="location.hash='#/login/teacher'">Open Teacher Portal</button></div>
      <div class="pcard"><h3>Student Portal</h3><span class="muted">For enrolled students</span><ul><li>See attendance and grades</li><li>Submit assignments online</li><li>Check deadlines and course details</li><li>Read announcements</li></ul><button class="btn" onclick="location.hash='#/login/student'">Open Student Portal</button></div>
    </div></section>
  <section class="sec alt" id="features"><h2>Platform features</h2><p class="sub">Everything needed to run a small institute in one place.</p>
    <div class="feat">${[['Secure sign in','Hashed passwords and signed session tokens'],['Attendance analytics','Daily marking with weekly trend charts'],['Assignments','Deadlines, submissions and status tracking'],['Gradebook','Assessments, averages and letter grades'],['Course management','Teachers, duration and enrolment in one view'],['Dark mode and mobile','Responsive layout for every device']].map(f => `<div><b>${f[0]}</b><span>${f[1]}</span></div>`).join('')}</div></section>
  <section class="sec" id="devops"><h2>Automated delivery pipeline</h2><p class="sub">This application is deployed through a fully automated CI/CD workflow.</p>
    <div class="flow" style="justify-content:center">${['Developer','GitHub','Jenkins','Docker Build','Health Check','Live Website'].map((x, i) => `${i ? '<span class="arrow">&rarr;</span>' : ''}<span class="step" style="background:#f3f5f8">${x}</span>`).join('')}</div></section>
  <footer class="lfoot">Student Management System &middot; DevOps Project &middot; Linux, Git, GitHub, Docker, Jenkins</footer></div>`;
  TIMER = setInterval(() => slideTo(SI + 1), 6000); SI = 0;
  api('/public/stats').then(s => { $('#n_s').textContent = s.students; $('#n_t').textContent = s.teachers; $('#n_c').textContent = s.courses; }).catch(() => {});
}

/* ============================ Auth (sliding panel) ============================ */
const DEMO = {admin:['admin@school.com','admin123'], teacher:['teacher@school.com','teacher123'], student:['student@school.com','student123']};
let AR = 'student', SR = 'student';
function authMode(m) { $('#auth').classList.toggle('signup-mode', m === 'signup'); history.replaceState(null, '', '#/' + m); }
async function authPage(mode, role) {
  AR = ROLES[role] ? role : 'student'; SR = 'student';
  const cs = await api('/public/courses').catch(() => []);
  $('#root').innerHTML = `<div class="authwrap"><a class="back" href="#/">&larr; Back to home</a>
  <div class="auth ${mode === 'signup' ? 'signup-mode' : ''}" id="auth">
    <div class="fbox login"><h2>Sign in</h2><p class="muted">Select your portal and enter your credentials.</p>
      <div class="chips" id="lchips">${Object.keys(ROLES).map(r => `<div class="chip ${r === AR ? 'on' : ''}" data-r="${r}">${r[0].toUpperCase() + r.slice(1)}</div>`).join('')}</div>
      ${fld('l_email', 'Email', '', 'email')}${fld('l_pw', 'Password', '', 'password')}
      <button class="btn full" id="lbtn">Sign In</button>
      <a class="alink" id="demo">Fill demo credentials</a><a class="alink swap" onclick="authMode('signup')">New here? Create an account</a></div>
    <div class="fbox signup"><h2>Create account</h2><p class="muted">Register as a student or a teacher.</p>
      <div class="chips" id="schips"><div class="chip on" data-r="student">Student</div><div class="chip" data-r="teacher">Teacher</div></div>
      ${fld('s_name', 'Full name')}${fld('s_email', 'Email', '', 'email')}${fld('s_pw', 'Password (min 6 characters)', '', 'password')}${fld('s_pw2', 'Confirm password', '', 'password')}
      <div id="s_cbox">${sel('s_course', 'Course', [['', 'Select later'], ...cs.map(c => [c.id, c.name])])}</div>
      <button class="btn full" id="sbtn">Sign Up</button><a class="alink swap" onclick="authMode('login')">Already registered? Sign in</a></div>
    <div class="overlay"><div class="ovl"><h2>New here?</h2><p>Create a student or teacher account and start using the portal in a minute.</p><button class="btn light" onclick="authMode('signup')">Sign Up</button></div>
      <div class="ovs"><h2>Welcome back</h2><p>Already have an account? Sign in to continue to your portal.</p><button class="btn light" onclick="authMode('login')">Sign In</button></div></div>
  </div></div>`;
  $$('#lchips .chip').forEach(c => c.onclick = () => { AR = c.dataset.r; $$('#lchips .chip').forEach(x => x.classList.toggle('on', x === c)); });
  $$('#schips .chip').forEach(c => c.onclick = () => { SR = c.dataset.r; $$('#schips .chip').forEach(x => x.classList.toggle('on', x === c)); $('#s_cbox').style.display = SR === 'student' ? '' : 'none'; });
  $('#demo').onclick = () => { $('#l_email').value = DEMO[AR][0]; $('#l_pw').value = DEMO[AR][1]; };
  $('#lbtn').onclick = guard(async () => {
    const r = await api('/login', 'POST', {email: v('l_email'), password: v('l_pw'), role: AR});
    setSession(r); location.hash = `#/${r.user.role}/dashboard`;
  });
  $('#sbtn').onclick = guard(async () => {
    if (v('s_pw') !== v('s_pw2')) throw new Error('Passwords do not match');
    const r = await api('/register', 'POST', {name: v('s_name'), email: v('s_email'), password: v('s_pw'), role: SR, course_id: v('s_course') || null});
    setSession(r); location.hash = `#/${r.user.role}/dashboard`; toast('Account created. Welcome!');
  });
  $$('.fbox input').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') (i.closest('.login') ? $('#lbtn') : $('#sbtn')).click(); });
}

/* ============================ App shell ============================ */
function appShell(role, page) {
  const nav = NAV[role], cur = nav.find(n => n[0] === page) || nav[0];
  $('#root').innerHTML = `<div class="layout"><aside><div class="brand"><b>Student Management</b><span>${ROLES[role]} Portal</span></div>
    <nav>${nav.map(([k, l, i]) => `<a href="#/${role}/${k}" class="${k === cur[0] ? 'active' : ''}"><svg viewBox="0 0 24 24">${ICON[i]}</svg>${l}</a>`).join('')}</nav>
    <div class="side-foot">Build: <b id="build">-</b></div></aside>
    <div class="content"><div class="topbar"><h1>${cur[1]}</h1><div class="right"><span class="rolebadge">${ROLES[role]}</span>
      <div class="user"><div class="avatar">${initials(S.user.name)}</div><span>${esc(S.user.name)}</span></div>
      <button class="btn ghost s" id="theme">${S.dark ? 'Light mode' : 'Dark mode'}</button><button class="btn ghost s" onclick="logout()">Logout</button></div></div>
    <main id="app"><p class="muted">Loading...</p></main></div></div>`;
  $('#theme').onclick = () => { S.dark = !S.dark; localStorage.setItem('dark', S.dark ? '1' : '0'); applyTheme(S.dark); $('#theme').textContent = S.dark ? 'Light mode' : 'Dark mode'; };
  api('/info').then(i => $('#build').textContent = i.version).catch(() => {});
  guard(PAGES[role][cur[0]])();
}

/* ============================ Shared pages ============================ */
const annPage = async () => {
  const list = await api('/announcements'), r = S.user.role;
  view(`${r !== 'student' ? `<div class="toolbar"><button class="btn" onclick="annForm()">New Announcement</button></div>` : ''}${annCards(list, a => r === 'admin' || (r === 'teacher' && a.author_id === S.user.id))}`);
};
function annForm() {
  modal('New Announcement', fld('a_title', 'Title') + area('a_body', 'Message') + (S.user.role === 'admin' ? sel('a_aud', 'Audience', [['all', 'Everyone'], ['students', 'Students only'], ['teachers', 'Teachers only']]) : '<p class="muted">This announcement will be sent to all students.</p>'),
    async () => { await api('/announcements', 'POST', {title: v('a_title'), body: v('a_body'), audience: S.user.role === 'admin' ? v('a_aud') : 'students'}); closeM(); toast('Announcement posted'); annPage(); }, 'Post');
}
const delAnn = guard(async id => { if (!confirm('Delete this announcement?')) return; await api('/announcements/' + id, 'DELETE'); toast('Announcement deleted'); annPage(); });
for (const r of ['admin', 'teacher', 'student']) PAGES[r].announcements = annPage;

async function profilePage() {
  const me = await api('/me'), cs = me.role === 'student' ? await api('/public/courses') : [];
  view(`<div class="two"><div class="card"><h3>Personal information</h3>${fld('p_name', 'Full name', me.name)}${fld('p_email', 'Email', me.email, 'text', 'disabled')}${fld('p_phone', 'Phone', me.phone)}
    ${me.role === 'student' ? sel('p_course', 'My course', [['', 'Not enrolled'], ...cs.map(c => [c.id, c.name])], me.course_id) : ''}
    <div class="actions" style="text-align:left"><button class="btn" onclick="saveProfile()">Save changes</button></div></div>
    <div class="card"><h3>Change password</h3>${fld('p_old', 'Current password', '', 'password')}${fld('p_new', 'New password', '', 'password')}${fld('p_new2', 'Confirm new password', '', 'password')}
    <div class="actions" style="text-align:left"><button class="btn" onclick="savePw()">Update password</button></div></div></div>`);
}
const saveProfile = guard(async () => {
  const r = await api('/me', 'PUT', {name: v('p_name'), phone: v('p_phone'), course_id: $('#p_course') ? v('p_course') : null});
  setSession(r); toast('Profile updated'); appShell(S.user.role, 'profile');
});
const savePw = guard(async () => {
  if (v('p_new') !== v('p_new2')) throw new Error('New passwords do not match');
  await api('/me/password', 'POST', {old: v('p_old'), new: v('p_new')}); toast('Password updated'); ['p_old', 'p_new', 'p_new2'].forEach(i => $('#' + i).value = '');
});
for (const r of ['admin', 'teacher', 'student']) PAGES[r].profile = profilePage;

/* ---- Attendance (admin + teacher) ---- */
const ATT = {day: today(), course: ''};
async function attPage() {
  const role = S.user.role, cs = await api('/courses' + (role === 'teacher' ? '?mine=1' : ''));
  if (role === 'teacher' && !cs.find(c => String(c.id) === String(ATT.course))) ATT.course = cs[0] ? cs[0].id : '';
  if (role === 'teacher' && !cs.length) return view('<div class="card muted">No courses are assigned to you yet.</div>');
  const list = await api(`/attendance?day=${ATT.day}&course_id=${ATT.course}`);
  const p = list.filter(x => x.status === 'Present').length, a = list.filter(x => x.status === 'Absent').length;
  view(`<div class="toolbar"><input type="date" id="day" value="${ATT.day}">
    <select id="acourse">${role === 'admin' ? '<option value="">All courses</option>' : ''}${cs.map(c => `<option value="${c.id}" ${String(c.id) === String(ATT.course) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
    ${badge('Present: ' + p, 'ok')}${badge('Absent: ' + a, 'bad')}${badge('Not marked: ' + (list.length - p - a), 'none')}
    <span style="margin-left:auto"><button class="btn ghost" onclick="markAll('Present')">Mark all present</button></span></div>
    ${tbl(['Student', 'Course', 'Status', 'Mark attendance'], list.map(s => `<tr><td>${person(s.name)}</td><td>${esc(s.course)}</td><td>${badge(s.status || 'Not marked', s.status || 'none')}</td>
      <td><button class="sm p ${s.status === 'Present' ? 'on' : ''}" onclick="mark(${s.id},'Present')">Present</button><button class="sm a ${s.status === 'Absent' ? 'on' : ''}" onclick="mark(${s.id},'Absent')">Absent</button></td></tr>`), 'No students found for this selection.')}`);
  $('#day').onchange = e => { ATT.day = e.target.value || today(); guard(attPage)(); };
  $('#acourse').onchange = e => { ATT.course = e.target.value; guard(attPage)(); };
}
const mark = guard(async (id, status) => { await api('/attendance', 'POST', {student_id: id, day: ATT.day, status}); attPage(); });
const markAll = guard(async status => { if (!ATT.course) throw new Error('Select a course first'); await api('/attendance/bulk', 'POST', {course_id: ATT.course, day: ATT.day, status}); toast('Attendance saved'); attPage(); });
PAGES.admin.attendance = PAGES.teacher.attendance = attPage;

/* ---- CSV ---- */
function csv(name, rows) {
  const t = rows.map(r => r.map(x => '"' + String(x ?? '').replace(/"/g, '""') + '"').join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], {type:'text/csv'})); a.download = name; a.click();
}

/* ============================ ADMIN ============================ */
PAGES.admin.dashboard = async () => {
  const s = await api('/stats'), mx = Math.max(1, ...s.week.map(d => d.present + d.absent));
  view(`<div class="grid">${stat('Students', s.students)}${stat('Teachers', s.teachers, 'teal')}${stat('Courses', s.courses, 'slate')}${stat('Present today', s.present_today, 'green')}</div>
  <div class="two"><div class="card"><h3>Enrolment by course</h3>${bars(s.by_course)}</div>
  <div class="card"><h3>Attendance, last 7 days</h3>${s.week.length ? `<div class="cols">${s.week.map(d => `<div class="col"><div class="stack" style="height:${(d.present + d.absent) / mx * 80}%"><div class="seg bad" style="flex:${d.absent}"></div><div class="seg ok" style="flex:${d.present}"></div></div><span class="muted">${d.day.slice(5)}</span></div>`).join('')}</div>
    <div class="legend muted"><span><i class="dot" style="background:var(--ok)"></i>Present</span><span><i class="dot" style="background:var(--bad)"></i>Absent</span></div>` : '<p class="muted">No attendance has been recorded yet.</p>'}</div></div>
  <div class="card"><h3>Recent registrations</h3>${tbl(['Name', 'Role', 'Course', 'Joined'], s.recent.map(r => `<tr><td>${person(r.name)}</td><td>${badge(ROLES[r.role], r.role === 'teacher' ? '' : 'none')}</td><td>${esc(r.course || '-')}</td><td>${fdate(r.created_at)}</td></tr>`))}</div>`);
};

let STU = [], TCH = [], CRS = [];
PAGES.admin.students = async () => {
  [STU, CRS] = await Promise.all([api('/users?role=student'), api('/courses')]);
  view(`<div class="toolbar"><input class="grow" id="q" placeholder="Search by name or email"><select id="cf"><option value="">All courses</option>${CRS.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
    <button class="btn ghost" onclick="exportStu()">Export CSV</button><button class="btn" onclick="userForm('student')">Add Student</button></div><div id="tb"></div><p class="muted" id="cnt"></p>`);
  $('#q').oninput = $('#cf').onchange = drawStu; drawStu();
};
const stuFiltered = () => { const t = $('#q').value.toLowerCase(), c = $('#cf').value; return STU.filter(s => (!t || (s.name + ' ' + (s.email || '')).toLowerCase().includes(t)) && (!c || String(s.course_id) === c)).sort((a, b) => a.name.localeCompare(b.name)); };
function drawStu() {
  const l = stuFiltered();
  $('#tb').innerHTML = tbl(['#', 'Student', 'Phone', 'Course', 'Attendance', 'Avg. grade', 'Joined', 'Actions'], l.map((s, i) => `<tr><td>${i + 1}</td><td>${person(s.name, s.email)}</td><td>${esc(s.phone || '-')}</td><td>${s.course ? badge(s.course) : '-'}</td><td>${pct(s.att)}</td><td>${pct(s.avg_score)}</td><td>${fdate(s.created_at)}</td>
    <td><button class="sm" onclick="userForm('student',${s.id})">Edit</button><button class="sm del" onclick="delUser(${s.id},'student')">Delete</button></td></tr>`), 'No students found.');
  $('#cnt').textContent = `Showing ${l.length} of ${STU.length} students`;
}
const exportStu = () => csv('students.csv', [['Name', 'Email', 'Phone', 'Course', 'Attendance %', 'Avg grade %'], ...stuFiltered().map(s => [s.name, s.email, s.phone, s.course, s.att, s.avg_score])]);
function userForm(role, id) {
  const u = (role === 'student' ? STU : TCH).find(x => x.id === id) || {};
  modal(`${id ? 'Edit' : 'Add'} ${role}`, fld('u_name', 'Full name', u.name) + fld('u_email', 'Email', u.email) + fld('u_phone', 'Phone', u.phone)
    + (role === 'student' ? sel('u_course', 'Course', [['', 'Not assigned'], ...CRS.map(c => [c.id, c.name])], u.course_id) : '')
    + fld('u_pw', id ? 'New password (leave blank to keep)' : 'Password', '', 'password'),
    async () => {
      const b = {name: v('u_name'), email: v('u_email'), phone: v('u_phone'), role, password: v('u_pw'), course_id: role === 'student' ? v('u_course') || null : null};
      id ? await api('/users/' + id, 'PUT', b) : await api('/users', 'POST', b);
      closeM(); toast(id ? 'Changes saved' : role + ' added'); PAGES.admin[role === 'student' ? 'students' : 'teachers']();
    });
}
const delUser = guard(async (id, role) => { if (!confirm('Delete this ' + role + '? Their attendance, grades and submissions will also be removed.')) return; await api('/users/' + id, 'DELETE'); toast('Deleted'); PAGES.admin[role === 'student' ? 'students' : 'teachers'](); });

PAGES.admin.teachers = async () => {
  TCH = await api('/users?role=teacher');
  view(`<div class="toolbar"><input class="grow" id="q" placeholder="Search teachers"><button class="btn" onclick="userForm('teacher')">Add Teacher</button></div><div id="tb"></div>`);
  const draw = () => { const t = $('#q').value.toLowerCase(); $('#tb').innerHTML = tbl(['Teacher', 'Phone', 'Courses taught', 'Joined', 'Actions'], TCH.filter(x => (x.name + x.email).toLowerCase().includes(t)).map(x => `<tr><td>${person(x.name, x.email)}</td><td>${esc(x.phone || '-')}</td><td>${x.courses ? badge(x.course_count + ' course(s)') + ' <span class="muted">' + esc(x.courses) + '</span>' : '<span class="muted">Not assigned</span>'}</td><td>${fdate(x.created_at)}</td>
    <td><button class="sm" onclick="userForm('teacher',${x.id})">Edit</button><button class="sm del" onclick="delUser(${x.id},'teacher')">Delete</button></td></tr>`), 'No teachers found.'); };
  $('#q').oninput = draw; draw();
};

PAGES.admin.courses = async () => {
  [CRS, TCH] = await Promise.all([api('/courses'), api('/users?role=teacher')]);
  view(`<div class="toolbar"><button class="btn" onclick="courseForm()">Add Course</button></div><div class="cards">${CRS.map(c => `<div class="card"><h3>${esc(c.name)}</h3><div class="muted">Duration: ${esc(c.duration)}</div>
    <p style="margin:4px 0">${esc(c.description || 'No description added.')}</p><div>Teacher: ${c.teacher ? '<b>' + esc(c.teacher) + '</b>' : '<span class="muted">Not assigned</span>'}</div>
    <div class="foot">${badge(c.students + ' enrolled')}<span><button class="sm" onclick="courseForm(${c.id})">Edit</button><button class="sm del" onclick="delCourse(${c.id})">Delete</button></span></div></div>`).join('')}</div>`);
};
function courseForm(id) {
  const c = CRS.find(x => x.id === id) || {};
  modal(id ? 'Edit course' : 'Add course', fld('c_name', 'Course name', c.name) + fld('c_dur', 'Duration', c.duration || '3 months') + area('c_desc', 'Description', c.description)
    + sel('c_teacher', 'Teacher', [['', 'Not assigned'], ...TCH.map(t => [t.id, t.name])], c.teacher_id),
    async () => { const b = {name: v('c_name'), duration: v('c_dur'), description: v('c_desc'), teacher_id: v('c_teacher') || null}; id ? await api('/courses/' + id, 'PUT', b) : await api('/courses', 'POST', b); closeM(); toast('Course saved'); PAGES.admin.courses(); });
}
const delCourse = guard(async id => { if (!confirm('Delete this course? Assignments and grades of the course will be deleted. Students stay registered.')) return; await api('/courses/' + id, 'DELETE'); toast('Course deleted'); PAGES.admin.courses(); });

PAGES.admin.system = async () => {
  const i = await api('/info');
  view(`<div class="card"><h3>CI/CD pipeline</h3><div class="flow">${['Developer', 'GitHub', 'Jenkins', 'Docker build', 'Deploy', 'Live application'].map((x, k) => `${k ? '<span class="arrow">&rarr;</span>' : ''}<span class="step">${x}</span>`).join('')}</div></div>
  <div class="two"><div class="card"><h3>Architecture</h3><dl><dt>Frontend</dt><dd>Nginx container (static site and API proxy)</dd><dt>Backend</dt><dd>Flask REST API container</dd><dt>Database</dt><dd>MySQL 8 container</dd><dt>Automation</dt><dd>Jenkins container</dd></dl></div>
  <div class="card"><h3>Live deployment</h3><dl><dt>Build number</dt><dd>${badge(i.version)}</dd><dt>Backend container</dt><dd>${esc(i.container)}</dd></dl>
  <p class="muted" style="margin-top:14px">The build number changes with every Jenkins build, which confirms that the pipeline deployed a new version.</p></div></div>`);
};

/* ============================ TEACHER ============================ */
PAGES.teacher.dashboard = async () => {
  const [o, an] = await Promise.all([api('/teacher/overview'), api('/announcements')]);
  view(`<div class="grid">${stat('My courses', o.courses)}${stat('My students', o.students, 'teal')}${stat('Assignments', o.assignments, 'slate')}${stat('Avg. class score', o.avg == null ? '-' : o.avg + '%', 'green')}</div>
  <div class="two"><div class="card"><h3>Today</h3><div class="rowflex"><div class="ring" style="--p:${o.students ? Math.round(100 * o.present_today / o.students) : 0}"><span>${o.present_today}/${o.students}</span></div>
    <div><b>Students present today</b><p class="muted">Open the Attendance page to mark or update today's register.</p><a class="btn s" style="text-decoration:none;display:inline-block" href="#/teacher/attendance">Take attendance</a></div></div></div>
  <div class="card"><h3>Latest submissions</h3>${o.recent.map(r => `<p style="margin:10px 0"><b>${esc(r.student)}</b> submitted <i>${esc(r.title)}</i><br><span class="muted">${fdate(r.submitted_at)}</span></p>`).join('') || '<p class="muted">No submissions yet.</p>'}</div></div>
  <h3 style="margin:8px 0 12px">Announcements</h3>${annCards(an.slice(0, 3), () => false)}`);
};
PAGES.teacher.classes = async () => {
  CRS = await api('/courses?mine=1');
  view(`<div class="cards">${CRS.map(c => `<div class="card"><h3>${esc(c.name)}</h3><div class="muted">Duration: ${esc(c.duration)}</div><p style="margin:4px 0">${esc(c.description || '')}</p>${badge(c.students + ' students')}
    <div class="foot"><button class="sm" onclick="ATT.course=${c.id};location.hash='#/teacher/attendance'">Attendance</button><button class="sm" onclick="GB.course=${c.id};location.hash='#/teacher/grades'">Gradebook</button><button class="sm" onclick="location.hash='#/teacher/assignments'">Assignments</button></div></div>`).join('') || '<div class="card muted">No courses are assigned to you yet. Please contact the administrator.</div>'}</div>`);
};
PAGES.teacher.students = async () => {
  [STU, CRS] = await Promise.all([api('/teacher/students'), api('/courses?mine=1')]);
  view(`<div class="toolbar"><input class="grow" id="q" placeholder="Search students"><select id="cf"><option value="">All my courses</option>${CRS.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select><button class="btn ghost" onclick="exportStu()">Export CSV</button></div><div id="tb"></div>`);
  const draw = () => { const l = stuFiltered(); $('#tb').innerHTML = tbl(['#', 'Student', 'Phone', 'Course', 'Attendance', 'Avg. grade'], l.map((s, i) => `<tr><td>${i + 1}</td><td>${person(s.name, s.email)}</td><td>${esc(s.phone || '-')}</td><td>${badge(s.course)}</td><td>${pct(s.att)}</td><td>${pct(s.avg_score)}</td></tr>`), 'No students in your courses yet.'); };
  $('#q').oninput = $('#cf').onchange = draw; draw();
};
let AS = [];
PAGES.teacher.assignments = async () => {
  [AS, CRS] = await Promise.all([api('/assignments'), api('/courses?mine=1')]);
  view(`<div class="toolbar"><button class="btn" onclick="assignForm()">New Assignment</button></div><div class="cards">${AS.map(a => `<div class="card"><h3>${esc(a.title)}</h3><div>${badge(a.course)} ${due(a.due_date)}</div><p class="muted" style="margin:4px 0">${esc(a.description || 'No description.')}</p>
    <div class="muted">Submitted: ${a.submitted} of ${a.total}</div><div class="track"><div class="bar" style="width:${a.total ? a.submitted / a.total * 100 : 0}%"></div></div>
    <div class="foot"><button class="sm" onclick="subs(${a.id})">View submissions</button><button class="sm del" onclick="delAssign(${a.id})">Delete</button></div></div>`).join('') || '<div class="card muted">No assignments created yet.</div>'}</div>`);
};
function assignForm() {
  if (!CRS.length) return toast('No courses assigned to you', true);
  modal('New assignment', sel('as_c', 'Course', CRS.map(c => [c.id, c.name])) + fld('as_t', 'Title') + area('as_d', 'Instructions') + fld('as_due', 'Due date', '', 'date'),
    async () => { await api('/assignments', 'POST', {course_id: v('as_c'), title: v('as_t'), description: v('as_d'), due_date: v('as_due') || null}); closeM(); toast('Assignment created'); PAGES.teacher.assignments(); }, 'Create');
}
const delAssign = guard(async id => { if (!confirm('Delete this assignment and its submissions?')) return; await api('/assignments/' + id, 'DELETE'); toast('Assignment deleted'); PAGES.teacher.assignments(); });
const subs = guard(async id => {
  const l = await api(`/assignments/${id}/submissions`), a = AS.find(x => x.id === id);
  modal(esc(a.title), `<p class="muted">${l.filter(x => x.submitted_at).length} of ${l.length} students have submitted.</p>` + tbl(['Student', 'Status', 'Submitted', 'Note'], l.map(s => `<tr><td>${esc(s.name)}</td><td>${badge(s.submitted_at ? 'Submitted' : 'Pending', s.submitted_at ? 'ok' : 'none')}</td><td>${fdate(s.submitted_at)}</td><td class="wrap">${esc(s.note || '-')}</td></tr>`)), null, '', true);
});

/* ---- Gradebook ---- */
const GB = {course: '', data: null};
PAGES.teacher.grades = async () => {
  CRS = await api('/courses?mine=1');
  if (!CRS.find(c => String(c.id) === String(GB.course))) GB.course = CRS[0] ? CRS[0].id : '';
  if (!CRS.length) return view('<div class="card muted">No courses are assigned to you yet.</div>');
  const d = GB.data = await api('/grades?course_id=' + GB.course), titles = [...new Set(d.grades.map(g => g.title))];
  const cell = (sid, t) => d.grades.find(g => g.student_id === sid && g.title === t), avg = sid => { const l = d.grades.filter(g => g.student_id === sid); return l.length ? Math.round(100 * l.reduce((a, g) => a + g.marks, 0) / l.reduce((a, g) => a + g.total, 0)) : null; };
  view(`<div class="toolbar"><select id="gc">${CRS.map(c => `<option value="${c.id}" ${String(c.id) === String(GB.course) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select><button class="btn" onclick="gradeForm()">New Assessment</button></div>
    ${tbl(['Student', ...titles.map(t => `${esc(t)} <span class="x" title="Edit" style="color:var(--primary)" onclick="gradeForm('${esc(t).replace(/'/g, "\\'")}')">&#9998;</span><span class="x" title="Delete" onclick="delGrade('${esc(t).replace(/'/g, "\\'")}')">&times;</span>`), 'Average'],
      d.students.map(s => `<tr><td>${person(s.name)}</td>${titles.map(t => { const g = cell(s.id, t); return `<td>${g ? g.marks + ' / ' + g.total : '<span class="muted">-</span>'}</td>`; }).join('')}<td>${avg(s.id) == null ? '-' : pct(avg(s.id)) + ' ' + badge(letter(avg(s.id)))}</td></tr>`), 'No students are enrolled in this course.')}`);
  $('#gc').onchange = e => { GB.course = e.target.value; guard(PAGES.teacher.grades)(); };
};
function gradeForm(title) {
  const d = GB.data, ex = title ? d.grades.filter(g => g.title === title) : [], total = ex[0] ? ex[0].total : 10;
  modal(title ? 'Edit assessment' : 'New assessment', fld('g_t', 'Assessment title (e.g. Quiz 2, Midterm)', title || '', 'text', title ? 'disabled' : '') + fld('g_tot', 'Total marks', total, 'number')
    + `<div class="fg"><label>Marks obtained</label></div>` + d.students.map(s => `<div class="user" style="justify-content:space-between;margin:6px 0"><span>${esc(s.name)}</span><input class="gin" type="number" min="0" step="0.5" id="m_${s.id}" value="${(ex.find(g => g.student_id === s.id) || {marks: ''}).marks}"></div>`).join(''),
    async () => {
      await api('/grades/bulk', 'POST', {course_id: GB.course, title: v('g_t'), total: v('g_tot'), marks: d.students.map(s => ({student_id: s.id, marks: v('m_' + s.id)}))});
      closeM(); toast('Grades saved'); PAGES.teacher.grades();
    });
}
const delGrade = guard(async t => { if (!confirm(`Delete the assessment "${t}" for all students?`)) return; await api(`/grades?course_id=${GB.course}&title=${encodeURIComponent(t)}`, 'DELETE'); toast('Assessment deleted'); PAGES.teacher.grades(); });

/* ============================ STUDENT ============================ */
PAGES.student.dashboard = async () => {
  const [o, an] = await Promise.all([api('/student/overview'), api('/announcements')]);
  if (!o.course) return view(noCourse);
  const tot = o.present + o.absent, ap = tot ? Math.round(100 * o.present / tot) : null, pend = o.assignments.filter(a => !a.done);
  view(`<div class="grid">${stat('Course', esc(o.course.name), 'slate')}${stat('Attendance', ap == null ? '-' : ap + '%', 'green')}${stat('Average grade', o.avg == null ? '-' : o.avg + '% (' + letter(o.avg) + ')', 'teal')}${stat('Pending assignments', pend.length)}</div>
  <div class="two"><div class="card"><h3>Upcoming deadlines</h3>${pend.map(a => `<div class="user" style="justify-content:space-between;margin:12px 0"><b>${esc(a.title)}</b>${due(a.due_date)}</div>`).join('') || '<p class="muted">You are all caught up. No pending assignments.</p>'}
    <a class="btn s" style="text-decoration:none;display:inline-block" href="#/student/assignments">Open assignments</a></div>
  <div class="card"><h3>My course</h3><dl><dt>Course</dt><dd>${esc(o.course.name)}</dd><dt>Teacher</dt><dd>${esc(o.course.teacher || 'Not assigned')}</dd><dt>Duration</dt><dd>${esc(o.course.duration)}</dd></dl></div></div>
  <h3 style="margin:8px 0 12px">Announcements</h3>${annCards(an.slice(0, 3), () => false)}`);
};
PAGES.student.course = async () => {
  const d = await api('/student/course');
  if (!d.course) return view(noCourse);
  view(`<div class="two"><div class="card"><h3>${esc(d.course.name)}</h3><p>${esc(d.course.description || '')}</p><dl><dt>Duration</dt><dd>${esc(d.course.duration)}</dd><dt>Teacher</dt><dd>${esc(d.course.teacher || 'Not assigned')}</dd><dt>Teacher email</dt><dd>${esc(d.course.teacher_email || '-')}</dd><dt>Classmates</dt><dd>${d.mates.length}</dd></dl></div>
  <div class="card"><h3>Classmates</h3><div class="chipset">${d.mates.map(m => `<span>${esc(m.name)}${m.id === S.user.id ? ' (you)' : ''}</span>`).join('')}</div></div></div>`);
};
PAGES.student.attendance = async () => {
  const l = await api('/my/attendance'), p = l.filter(x => x.status === 'Present').length, a = l.length - p, ap = l.length ? Math.round(100 * p / l.length) : 0;
  view(`<div class="card"><div class="rowflex"><div class="ring" style="--p:${ap}"><span>${ap}%</span></div><div><h3>Attendance summary</h3><p>${badge(p + ' present', 'ok')} ${badge(a + ' absent', 'bad')} ${badge(l.length + ' days recorded', 'none')}</p>
    <p class="muted">${l.length ? (ap >= 75 ? 'Good work. Your attendance meets the 75% requirement.' : 'Your attendance is below the required 75%. Please attend regularly.') : 'No attendance has been recorded yet.'}</p></div></div></div>
    ${tbl(['Date', 'Day', 'Status'], l.map(r => `<tr><td>${fdate(r.day)}</td><td>${new Date(r.day + 'T00:00:00').toLocaleDateString('en-GB', {weekday: 'long'})}</td><td>${badge(r.status)}</td></tr>`), 'No records yet.')}`);
};
PAGES.student.assignments = async () => {
  AS = await api('/assignments');
  view(`<div class="cards">${AS.map(a => `<div class="card"><h3>${esc(a.title)}</h3><div>${a.submitted_at ? badge('Submitted', 'ok') : due(a.due_date)} <span class="muted">${a.due_date ? 'Due ' + fdate(a.due_date) : ''}</span></div>
    <p class="muted" style="margin:4px 0">${esc(a.description || 'No description.')}</p>${a.my_note ? `<div class="muted">Your note: ${esc(a.my_note)}</div>` : ''}
    <div class="foot"><span class="muted">${a.submitted_at ? 'Submitted on ' + fdate(a.submitted_at) : ''}</span><button class="btn s" onclick="submitForm(${a.id})">${a.submitted_at ? 'Update submission' : 'Submit'}</button></div></div>`).join('') || '<div class="card muted">No assignments for your course yet.</div>'}</div>`);
};
function submitForm(id) {
  const a = AS.find(x => x.id === id);
  modal('Submit: ' + esc(a.title), area('sb_note', 'Link or note for your teacher', a.my_note || ''),
    async () => { await api(`/assignments/${id}/submit`, 'POST', {note: v('sb_note')}); closeM(); toast('Assignment submitted'); PAGES.student.assignments(); }, 'Submit');
}
PAGES.student.grades = async () => {
  const l = await api('/grades'), a = l.length ? Math.round(100 * l.reduce((s, g) => s + g.marks, 0) / l.reduce((s, g) => s + g.total, 0)) : null;
  view(`<div class="grid">${stat('Overall average', a == null ? '-' : a + '%', 'green')}${stat('Overall grade', a == null ? '-' : letter(a), 'teal')}${stat('Assessments', l.length, 'slate')}</div>
    ${tbl(['Assessment', 'Course', 'Marks', 'Percentage', 'Grade', 'Date'], l.map(g => { const p = Math.round(100 * g.marks / g.total); return `<tr><td><b>${esc(g.title)}</b></td><td>${esc(g.course)}</td><td>${g.marks} / ${g.total}</td><td>${pct(p)}</td><td>${badge(letter(p), p >= 50 ? 'ok' : 'bad')}</td><td>${fdate(g.created_at)}</td></tr>`; }), 'No grades have been published yet.')}`);
};

/* ============================ Start ============================ */
route();
