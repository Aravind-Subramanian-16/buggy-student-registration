const express = require('express');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const bcrypt = require('bcrypt');
const crypto = require('node:crypto');
const path = require('node:path');
const mongoose = require('mongoose');
const Student = require('./student');
const { validateProfile, validateRegistration } = require('./validation');

const pages = path.join(__dirname, '../public/pages');
const cookieName = 'campus.sid';
const sendPage = (file) => (_req, res) => res.sendFile(path.join(pages, file));
const fail = (res, status, message, errors) => res.status(status).json({ message, ...(errors ? { errors } : {}) });
const isId = (value) => mongoose.isObjectIdOrHexString(value);
const newToken = () => crypto.randomBytes(32).toString('hex');
const BCRYPT_ROUNDS = 12;

// Session stores only the user id. Reload the account every request so deleted accounts lose access.
async function currentUser(req, res, next) {
  req.user = req.session.userId ? await Student.findById(req.session.userId) : null;
  next();
}
function requireUser(req, res, next) {
  if (req.user) return next();
  if (req.path.startsWith('/api/')) return fail(res, 401, 'Please log in.');
  res.redirect('/login');
}
function requireAdmin(req, res, next) {
  if (req.user?.role === 'admin') return next();
  if (req.path.startsWith('/api/')) return fail(res, 403, 'Administrator access required.');
  res.status(403).sendFile(path.join(pages, '403.html'));
}
function csrf(req, res, next) {
  const expected = req.session.csrfToken;
  const received = req.get('X-CSRF-Token');
  if (!expected || typeof received !== 'string' || !/^[a-f0-9]{64}$/.test(received) ||
      !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received, 'utf8'))) {
    return fail(res, 403, 'Security token invalid. Refresh the page and try again.');
  }
  if (req.method !== 'DELETE' && !req.is('application/json')) return fail(res, 415, 'Send application/json.');
  next();
}
function sessionAction(req, method) {
  return new Promise((resolve, reject) => req.session[method]((err) => err ? reject(err) : resolve()));
}
function canEdit(user, target) {
  return target.role === 'student' && (user.role === 'admin' || user.id === target.id);
}
function createApp(config, connection) {
  const app = express();
  app.disable('x-powered-by');
  if (config.isProduction) app.set('trust proxy', 1); // intended for one trusted HTTPS reverse proxy
  app.use(helmet({ contentSecurityPolicy: { directives: { upgradeInsecureRequests: config.isProduction ? [] : null } }, crossOriginEmbedderPolicy: false }));
  app.use('/assets', express.static(path.join(__dirname, '../public/assets'), { maxAge: config.isProduction ? '1h' : 0 }));
  app.get('/favicon.ico', (_req, res) => res.status(204).end());
  app.use(express.json({ limit: '16kb' }));
  app.use(session({
    name: cookieName,
    secret: config.secret,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({ client: connection.getClient(), dbName: connection.name, collectionName: 'sessions' }),
    cookie: { httpOnly: true, secure: config.isProduction, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 }
  }));
  app.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use(currentUser);
  const authLimit = config.isTest ? (_req, _res, next) => next() : rateLimit({
    windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { message: 'Too many attempts. Try again in 15 minutes.' }
  });

  app.get('/api/csrf', (req, res) => {
    req.session.csrfToken ||= newToken();
    res.json({ csrfToken: req.session.csrfToken });
  });
  app.post('/api/register', authLimit, csrf, async (req, res) => {
    const { values, errors } = validateRegistration(req.body || {});
    if (Object.keys(errors).length) return fail(res, 400, 'Please correct the highlighted fields.', errors);
    const { password, ...details } = values;
    const student = await Student.create({ ...details, passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS), role: 'student' });
    res.status(201).json({ message: 'Registration successful. Please log in.', student });
  });
  app.post('/api/login', authLimit, csrf, async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body?.password;
    if (!email || email.length > 254 || typeof password !== 'string' || Buffer.byteLength(password) > 72) return fail(res, 401, 'Invalid credentials');
    const user = await Student.findOne({ email }).select('+passwordHash');
    // Run bcrypt even for a missing account to reduce timing differences.
    const dummyHash = '$2b$12$LQv3c1yqBWVHxkd0LHAkCOYz6Ttx4T/LRQbE6LLpGPdt/qgJt6V/a';
    const matches = await bcrypt.compare(password, user?.passwordHash || dummyHash);
    if (!user || !matches) return fail(res, 401, 'Invalid credentials');
    await sessionAction(req, 'regenerate');
    req.session.userId = user.id;
    req.session.csrfToken = newToken();
    await sessionAction(req, 'save');
    res.json({ message: 'Login successful.', user });
  });
  app.post('/api/logout', requireUser, csrf, async (req, res) => {
    await sessionAction(req, 'save');
    res.json({ message: 'Logged out successfully.' });
  });
  app.get('/api/session', (req, res) => res.json({ user: req.user }));
  app.get('/api/profile', requireUser, (req, res) => res.json({ user: req.user }));
  app.get('/api/dashboard', requireUser, async (req, res) => {
    res.json({ user: req.user, totalStudents: await Student.countDocuments({}) });
  });
  app.get('/api/students', requireUser, async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    // Escape regex metacharacters: search is a literal, not executable input.
    const safe = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const filter = { role: 'student', ...(safe ? { $or: ['name', 'rollNo'].map(key => ({ [key]: { $regex: safe, $options: 'i' } })) } : {}) };
    const students = await Student.find(filter).sort({ name: 1, _id: 1 });
    res.json({ students });
  });
  app.get('/api/students/:id', requireUser, async (req, res) => {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid student ID.');
    const student = await Student.findById(req.params.id);
    if (!student || student.role !== 'student') return fail(res, 404, 'Student not found.');
    if (!canEdit(req.user, student)) return fail(res, 403, 'You may only access your own profile.');
    res.json({ student });
  });
  app.put('/api/students/:id', requireUser, csrf, async (req, res) => {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid student ID.');
    const student = await Student.findById(req.params.id);
    if (!student || student.role !== 'student') return fail(res, 404, 'Student not found.');
    if (!canEdit(req.user, student)) return fail(res, 403, 'You may only update your own profile.');
    const { values, errors } = validateProfile(req.body || {});
    if (Object.keys(errors).length) return fail(res, 400, 'Please correct the highlighted fields.', errors);
    student.set({ name: values.name, phone: values.phone }); // allowlist: name, phone, course only
    await student.save();
    res.json({ message: 'Student updated successfully.', student });
  });
  app.delete('/api/students/:id', requireUser, requireAdmin, csrf, async (req, res) => {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid student ID.');
    const result = await Student.deleteOne({ _id: req.params.id, role: 'student' });
    if (!result.deletedCount) return fail(res, 404, 'Student not found.');
    res.json({ message: 'Student deleted successfully.' });
  });
  app.get('/health', (_req, res) => res.status(connection.readyState === 1 ? 200 : 503).json({ status: connection.readyState === 1 ? 'ok' : 'unavailable' }));
  app.get('/', sendPage('home.html'));
  app.get('/register', sendPage('register.html'));
  app.get('/login', sendPage('login.html'));
  app.get('/dashboard', requireUser, sendPage('dashboard.html'));
  app.get('/students', requireUser, requireAdmin, sendPage('students.html'));
  app.get('/students/:id/edit', requireUser, async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).sendFile(path.join(pages, '404.html'));
    const target = await Student.findById(req.params.id);
    if (!target || target.role !== 'student') return res.status(404).sendFile(path.join(pages, '404.html'));
    if (!canEdit(req.user, target)) return res.status(403).sendFile(path.join(pages, '403.html'));
    res.sendFile(path.join(pages, 'edit.html'));
  });
  app.get('/profile', requireUser, sendPage('profile.html'));
  app.use('/api', (_req, res) => fail(res, 404, 'API endpoint not found.'));
  app.use((_req, res) => res.status(404).sendFile(path.join(pages, '404.html')));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.code === 11000) {
      const field = Object.hasOwn(err.keyPattern || {}, 'email') ? 'email' : 'rollNo';
      const message = field === 'email' ? 'Email already registered.' : 'Roll number already registered.';
      return fail(res, 409, message, { [field]: message });
    }
    if (err.type === 'entity.parse.failed') return fail(res, 400, 'Invalid JSON.');
    if (err.type === 'entity.too.large') return fail(res, 413, 'Request is too large.');
    if (err.name === 'ValidationError') return fail(res, 400, 'Invalid student details.');
    console.error('Request failed:', err.name, err.code || '');
    fail(res, 500, 'Something went wrong. Please try again.');
  });
  return app;
}
module.exports = { createApp };
