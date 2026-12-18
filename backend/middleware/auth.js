const jwt = require('jsonwebtoken');
const User = require('../users');
const { HttpError } = require('./errors');

const issuer = 'recipe-finder';
const audience = 'recipe-finder-web';
const required = () => new HttpError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
function secret() {
  const key = process.env.JWT_SECRET;
  if (!key || Buffer.byteLength(key) < 32) throw new Error('JWT_SECRET must have at least 32 bytes.');
  return key;
}
function signToken(user) {
  return jwt.sign({}, secret(), { algorithm: 'HS256', subject: String(user._id),
    expiresIn: 900, issuer, audience });
}
async function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  if (!/^Bearer [A-Za-z0-9._-]+$/i.test(header)) throw required();
  const key = secret();
  let claims;
  try {
    claims = jwt.verify(header.slice(7), key, { algorithms: ['HS256'], issuer, audience });
  } catch {
    throw required();
  }
  if (typeof claims.sub !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(claims.sub)) throw required();
  req.user = await User.byId(claims.sub);
  if (!req.user) throw required();
  next();
}
function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') throw new HttpError(403, 'FORBIDDEN', 'Administrator access required.');
  next();
}
module.exports = { signToken, requireAuth, requireAdmin, secret };
