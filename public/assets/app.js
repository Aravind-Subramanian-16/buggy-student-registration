'use strict';
const $ = (selector) => document.querySelector(selector);
const pageName = document.body.dataset.page;
let currentUser = null;

class ApiError extends Error {
  constructor(message, status, errors) { super(message); this.status = status; this.errors = errors || {}; }
}
async function api(url, options = {}) {
  const method = options.method || 'GET';
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') {
    const tokenResponse = await fetch('/api/csrf', { credentials: 'same-origin' });
    if (!tokenResponse.ok) throw new Error('Unable to get security token.');
    headers['X-CSRF-Token'] = (await tokenResponse.json()).csrfToken;
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(url, { credentials: 'same-origin', method, headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : method !== 'GET' ? { body: '{}' } : {}) });
  const data = await response.json();
  if (!response.ok) throw new ApiError(data.message || 'Request failed.', response.status, data.errors);
  return data;
}
function notice(message, isError = false) {
  const target = $(isError ? '#error' : '#status');
  const other = $(isError ? '#status' : '#error');
  if (other) other.hidden = true;
  if (target) { target.textContent = message; target.hidden = !message; }
}
function clearErrors(form) {
  form.querySelectorAll('.field-error').forEach(el => el.textContent = '');
  form.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  notice('');
}
function showErrors(form, error) {
  notice(error.message || 'Unable to connect. Please try again.', true);
  let first = null;
  for (const [key, message] of Object.entries(error.errors || {})) {
    const field = form.elements.namedItem(key);
    const errorEl = document.getElementById(key + '-error');
    if (field instanceof HTMLElement && errorEl) {
      field.setAttribute('aria-invalid', 'true'); errorEl.textContent = message;
      first ||= field;
    }
  }
  first?.focus();
}
function busy(button, value) {
  if (value) { button.dataset.originalText = button.textContent; button.textContent = 'Please wait…'; button.disabled = true; }
  else { button.textContent = button.dataset.originalText; button.disabled = false; }
}
function setFlash(message) { sessionStorage.setItem('campus.flash', message); }
function readFlash() {
  const message = sessionStorage.getItem('campus.flash');
  if (message) { notice(message); sessionStorage.removeItem('campus.flash'); }
}
function link(text, href, classes = '') {
  const a = document.createElement('a'); a.textContent = text; a.href = href; a.className = classes;
  if (location.pathname === href) a.setAttribute('aria-current', 'page');
  return a;
}
function buildNavigation() {
  const nav = $('#navigation');
  nav.replaceChildren(link('Home', '/'));
  if (!currentUser) {
    nav.append(link('Login', '/login'), link('Register', '/register', 'button small'));
    return;
  }
  nav.append(link('Dashboard', '/dashboard'));
  if (currentUser.role === 'admin') nav.append(link('Students', '/students'));
  nav.append(link('Profile', '/profile'));
  const logout = document.createElement('button');
  logout.className = 'button small secondary'; logout.textContent = 'Log out';
  logout.addEventListener('click', async () => {
    busy(logout, true);
    try { await api('/api/logout', { method: 'POST' }); setFlash('Logged out successfully.'); location.assign('/login'); }
    catch(e) {
      if(e.status === 401) location.assign('/login');
      else { if ($('#error')) notice(e.message, true); else window.alert('Logout failed. Try again.'); busy(logout, false); }
    }
  });
  nav.append(logout);
}
function wireForm({ endpoint, method, onSuccess }) {
  const form = $('#form');
  form.addEventListener('submit', async event => {
    event.preventDefault(); clearErrors(form);
    const button = form.querySelector('button[type=submit]');
    if (button.disabled) return;
    busy(button, true);
    try {
      const body = Object.fromEntries(new FormData(form));
      const data = await api(endpoint, { method, body });
      onSuccess(data);
    } catch(e) { if (e.status === 401 && pageName === 'edit') location.assign('/login'); else showErrors(form, e); }
    finally { busy(button, false); }
  });
}
async function dashboard() {
  const { user, totalStudents } = await api('/api/dashboard');
  $('#welcome').textContent = 'Welcome, ' + user.name;
  $('#dashboard-intro').textContent = user.role === 'admin' ? 'Manage your campus student records.' : 'Access and update your personal student information.';
  $('#role-badge').textContent = user.role === 'admin' ? 'Administrator' : 'Student';
  $('#student-count').textContent = String(totalStudents);
  $('#admin-card').hidden = user.role !== 'admin';
}
function textCell(row, value) { const td = document.createElement('td'); td.textContent = value; row.append(td); return td; }
async function studentsPage() {
  const tbody = $('#student-rows');
  const search = $('#search');
  const dialog = $('#delete-dialog');
  let pending = null;
  let listVersion = 0;
  async function load() {
    const version = ++listVersion;
    const loading = document.createElement('tr');
    const cell = textCell(loading, 'Loading students…'); cell.colSpan = 6;
    tbody.replaceChildren(loading);
    $('#result-count').textContent = 'Loading records…';
    try {
      const { students } = await api('/api/students?search=' + encodeURIComponent(search.value));
      if (version !== listVersion) return;
      tbody.replaceChildren();
      $('#result-count').textContent = students.length + (students.length === 1 ? ' student found' : ' students found');
      if (!students.length) {
        const row = document.createElement('tr');
        const td = textCell(row, 'No students found.'); td.colSpan = 6; td.className = 'empty-row'; tbody.append(row); return;
      }
      for (const student of students) {
        const row = document.createElement('tr'); row.dataset.testid = 'student-' + student._id;
        for (const key of ['name','email','rollNo','course','phone']) textCell(row, student[key]);
        const cell = document.createElement('td'); const actions = document.createElement('div'); actions.className = 'actions';
        const edit = link('Edit', '/students/' + student._id + '/edit', 'row-link');
        edit.setAttribute('aria-label', 'Edit ' + student.name);
        const del = document.createElement('button'); del.className = 'delete-link'; del.textContent = 'Delete';
        del.setAttribute('aria-label', 'Delete ' + student.name);
        del.addEventListener('click', () => {
          pending = student; dialog.returnValue = 'cancel';
          $('#delete-description').textContent = 'Remove ' + student.name + ' (' + student.rollNo + ') from the student directory?';
          dialog.showModal();
        });
        actions.append(edit, del); cell.append(actions); row.append(cell); tbody.append(row);
      }
    } catch(e) {
      if (version !== listVersion) return;
      if (e.status === 401) { location.assign('/login'); return; }
      notice(e.message, true); $('#result-count').textContent = 'Unable to load students';
      const row = document.createElement('tr'); const td = textCell(row, 'Unable to load records.'); td.colSpan = 6; tbody.replaceChildren(row);
    }
  }
  $('#search-form').addEventListener('submit', event => { event.preventDefault(); notice(''); load(); });
  $('#clear-search').addEventListener('click', () => { search.value = ''; notice(''); load(); });
  dialog.addEventListener('close', async () => {
    const student = pending; pending = null;
    if (dialog.returnValue !== 'delete' || !student) return;
    try {
      await api('/api/students/' + student._id, { method: 'DELETE' });
      notice('Student deleted successfully.');
    } catch(e) { if (e.status === 401) location.assign('/login'); else notice(e.message, true); }
  });
  await load();
}
async function profilePage() {
  const { user } = await api('/api/profile');
  $('#profile-name').textContent = user.name;
  $('#profile-role').textContent = user.role === 'admin' ? 'Administrator' : 'Student';
  $('#profile-avatar').textContent = user.name.split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase();
  const details = $('#profile-details');
  for (const [label, key] of [['Email address','email'],['Phone number','phone'],['Course','course'],['Roll number','rollNo'],['Full name','name']]) {
    const div = document.createElement('div'); const dt = document.createElement('dt'); const dd = document.createElement('dd');
    dt.textContent = label; dd.textContent = user[key]; div.append(dt, dd); details.append(div);
  }
  if (user.role === 'student') {
    const edit = $('#edit-profile'); edit.href = '/students/' + user._id + '/edit'; edit.hidden = false;
  }
  $('#profile-card').hidden = false;
}
async function editPage() {
  const id = location.pathname.split('/')[2];
  const { student } = await api('/api/students/' + id);
  $('#edit-intro').textContent = 'Update ' + student.name + ' · ' + student.rollNo;
  const back = currentUser.role === 'admin' ? '/students' : '/profile';
  $('#back-link').href = back;
  for (const key of ['name','phone','course']) $('#' + key).value = student[key];
  $('#form').hidden = false;
  wireForm({ endpoint: '/api/students/' + id, method: 'PUT', onSuccess: data => { setFlash(data.message); location.assign(back); } });
}
async function init() {
  if (pageName === 'register') wireForm({ endpoint: '/api/register', method: 'POST', onSuccess: data => { setFlash(data.message); location.assign('/login'); } });
  if (pageName === 'login') wireForm({ endpoint: '/api/login', method: 'POST', onSuccess: data => { setFlash(data.message); location.assign('/dashboard'); } });
  // Public session endpoint deliberately returns 200 with null when signed out.
  try { currentUser = (await api('/api/session')).user; } catch(e) { /* Public forms can still report connectivity errors. */ }
  buildNavigation(); readFlash();
  try {
    if (pageName === 'dashboard') await dashboard();
    if (pageName === 'students') await studentsPage();
    if (pageName === 'profile') await profilePage();
    if (pageName === 'edit') await editPage();
  } catch(e) {
    if (e.status === 401) location.assign('/login');
    else notice(e.message || 'Unable to load this page.', true);
  }
}
init();
