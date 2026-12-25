const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const { getConfig } = require('../src/config');
const { connectDatabase } = require('../src/db');
const Student = require('../src/student');
const { validateRegistration } = require('../src/validation');

async function seed() {
  // Never create demo accounts in a production or test environment.
  if ((process.env.NODE_ENV || 'development') !== 'development') throw new Error('Demo seeding is development-only.');
  await connectDatabase(getConfig());
  const demo = [
    { name: 'Campus Administrator', email: process.env.DEMO_ADMIN_EMAIL, password: process.env.DEMO_ADMIN_PASSWORD, phone: '9000000000', course: 'Administration', rollNo: 'DEMO-ADMIN', role: 'admin' },
    { name: 'Aanya Rao', email: 'aanya@campus.example', password: 'CampusStudent!2026', phone: '9000000001', course: 'Computer Science', rollNo: 'DEMO-CS01', role: 'student' },
    { name: 'Arjun Patel', email: 'arjun@campus.example', password: 'CampusStudent!2026', phone: '9000000002', course: 'Information Science', rollNo: 'DEMO-IS02', role: 'student' },
    { name: 'Maya Shah', email: 'maya@campus.example', password: 'CampusStudent!2026', phone: '9000000003', course: 'Electronics', rollNo: 'DEMO-EC03', role: 'student' }
  ];
  for (const item of demo) {
    const { values, errors } = validateRegistration({ ...item, confirmPassword: item.password });
    if (Object.keys(errors).length) throw new Error('Invalid demo credentials: ' + JSON.stringify(errors));
    const existing = await Student.findOne({ $or: [{ email: values.email }, { rollNo: values.rollNo }] });
    if (existing) {
      if (existing.email !== values.email || existing.rollNo !== values.rollNo || existing.role !== item.role) throw new Error('Demo account collision; refusing to overwrite an account.');
      console.log('Already exists:', existing.email); continue;
    }
    const { password, ...details } = values;
    await Student.create({ ...details, role: item.role, passwordHash: await bcrypt.hash(password, 12) });
    console.log('Created:', values.email, '(' + item.role + ')');
  }
}
seed().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => mongoose.disconnect());
