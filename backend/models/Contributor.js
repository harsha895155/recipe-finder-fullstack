const mongoose = require('mongoose');
module.exports = mongoose.model('Contributor', new mongoose.Schema({
  name: { type: String, trim: true, required: true, minLength: 2, maxLength: 100 },
  bio: { type: String, trim: true, maxLength: 500, default: '' }
}, { timestamps: true, versionKey: false }));
