const mongoose = require('mongoose');
module.exports = mongoose.model('Favorite',new mongoose.Schema({
  _id: { type: String, ref: 'Recipe', required: true }
},{timestamps:true,versionKey:false}));
