const mongoose = require('mongoose');
const studentSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  passwordHash: { type: String, required: true, select: false },
  phone: { type: String, required: true },
  course: { type: String, required: true, trim: true, maxlength: 100 },
  rollNo: { type: String, required: true, unique: true, uppercase: true, trim: true, maxlength: 40 },
  role: { type: String, enum: ['admin', 'student'], default: 'student', required: true }
}, {
  collection: 'students',
  timestamps: true,
  toJSON: { transform(_doc, result) { delete result.passwordHash; delete result.__v; return result; } }
});
module.exports = mongoose.model('Student', studentSchema);
