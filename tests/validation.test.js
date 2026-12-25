const test = require('node:test');
const assert = require('node:assert/strict');
const { validateRegistration, validateProfile, passwordStrong } = require('../src/validation');
const sample = { name: ' Student ', email: 'STUDENT@EXAMPLE.COM', phone: '9876543210', course: 'ISE', rollNo: 'ise-01', password: 'Strong!123', confirmPassword: 'Strong!123', role:'admin' };
test('valid registration normalizes identity and excludes supplied role', () => {
  const result = validateRegistration(sample);
  assert.deepEqual(result.errors, {}); assert.equal(result.values.email, 'student@example.com');
  assert.equal(result.values.rollNo, 'ISE-01'); assert.equal(result.values.name, 'Student'); assert.equal(result.values.role, undefined);
});
test('all seven empty fields return errors', () => assert.equal(Object.keys(validateRegistration({}).errors).length, 7));
test('password must include all character types and respect bcrypt limit', () => {
  for (const password of ['short','lowercase123!','UPPERCASE123!','NoNumber!','NoSymbol123','Aa1!' + 'é'.repeat(40)]) assert.equal(passwordStrong(password), false);
  assert.equal(passwordStrong('Aa1!valid'), true);
});
test('password mismatch returns error', () => assert.ok(validateRegistration({...sample,confirmPassword:'Different!123'}).errors.confirmPassword));
test('profile validation excludes extra fields', () => assert.deepEqual(Object.keys(validateProfile(sample).values), ['name','phone','course']));
test('object injection is rejected and phone validated', () => {
  assert.ok(validateRegistration({...sample,email:{$ne:null}}).errors.email);
  assert.ok(validateProfile({...sample,phone:'123'}).errors.phone);
});
