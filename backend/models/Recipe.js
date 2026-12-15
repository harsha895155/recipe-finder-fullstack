const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  _id: { type: String, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, required: true },
  title: { type: String, trim: true, required: true, maxLength: 150 },
  minutes: { type: Number, required: true, min: 1, max: 2880, validate: Number.isInteger },
  category: { type: String, trim: true, required: true, maxLength: 45 },
  ingredients: { type: [String], required: true, validate: v => v.length > 0 && v.length <= 40 },
  steps: { type: [String], required: true, validate: v => v.length > 0 && v.length <= 40 },
  contributor: { type: mongoose.Schema.Types.ObjectId, ref: 'Contributor', required: true }
}, { timestamps: true, versionKey: false });
schema.index({ contributor: 1 });
schema.index({ category: 1, minutes: 1 });
module.exports = mongoose.model('Recipe', schema);
