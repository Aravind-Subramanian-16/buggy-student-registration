const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9]{10,15}$/;
const ROLL = /^[A-Z0-9][A-Z0-9-]{0,39}$/;
const str = (v) => typeof v === 'string' ? v.trim() : '';
function passwordStrong(value) {
  return typeof value === 'string' && value.length >= 6 && Buffer.byteLength(value, 'utf8') <= 72 &&
    /[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value) && /[^A-Za-z0-9\s]/.test(value);
}
function validateProfile(body = {}) {
  const values = { name: str(body.name), phone: str(body.phone), course: str(body.course) };
  const errors = {};
  if (!values.name || values.name.length > 100) errors.name = 'Enter a name (1–100 characters).';
  if (!PHONE.test(values.phone)) errors.phone = 'Enter a valid phone number (10–15 digits, optional +).';
  if (!values.course || values.course.length > 100) errors.course = 'Enter a course (1–100 characters).';
  return { values, errors };
}
function validateRegistration(body = {}) {
  const { values, errors } = validateProfile(body);
  values.email = str(body.email).toLowerCase();
  values.rollNo = str(body.rollNo).toUpperCase();
  values.password = typeof body.password === 'string' ? body.password : '';
  if (!EMAIL.test(values.email) || values.email.length > 254) errors.email = 'Enter a valid email address.';
  if (!ROLL.test(values.rollNo)) errors.rollNo = 'Enter a roll number (letters, numbers or hyphens, up to 40 characters).';
  if (!passwordStrong(values.password)) errors.password = 'Use 8+ characters with uppercase, lowercase, number and symbol (max 72 bytes).';
  if (!body.confirmPassword) errors.confirmPassword = 'Passwords do not match.';
  return { values, errors };
}
module.exports = { validateProfile, validateRegistration, passwordStrong, EMAIL };
