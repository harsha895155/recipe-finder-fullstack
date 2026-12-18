const router = require('express').Router();
const bcrypt = require('bcrypt');
const { rateLimit } = require('express-rate-limit');
const User = require('../users');
const v = require('../middleware/input');
const { HttpError } = require('../middleware/errors');
const { requireAuth, signToken } = require('../middleware/auth');
const rounds = process.env.NODE_ENV === 'test' ? 4 : 12;
const dummyHash = bcrypt.hashSync('recipe-finder-not-a-real-account', rounds);
const name = (x, k) => v.clean(x, k, 2, 100);
function email(x) {
  const out = v.clean(x, 'email', 3, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out)) throw v.bad('Enter a valid email.');
  return out;
}
function password(x) {
  if (typeof x !== 'string' || x.length < 8 || Buffer.byteLength(x, 'utf8') > 72)
    throw v.bad('Password must be at least 8 characters and at most 72 UTF-8 bytes.');
  return x;
}
const publicUser = user => ({ id: String(user._id), name: user.name, email: user.email, role: user.role });
const attemptLimiter = rateLimit({
  windowMs: 15 * 60_000, limit: process.env.NODE_ENV === 'test' ? 1000 : 15,
  standardHeaders: 'draft-8', legacyHeaders: false,
  handler: (req, res, next) => next(new HttpError(429, 'RATE_LIMIT', 'Too many attempts. Please try later.'))
});
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.post('/signup', attemptLimiter, async (req, res) => {
  const input = v.body(req, { name, email, password }, ['name', 'email', 'password']);
  const user = await User.create({ name: input.name, email: input.email,
    passwordHash: await bcrypt.hash(input.password, rounds) });
  res.status(201).json({ user: publicUser(user), token: signToken(user) });
});
router.post('/login', attemptLimiter, async (req, res) => {
  const input = v.body(req, { email, password }, ['email', 'password']);
  const user = await User.byEmail(input.email);
  const matches = await bcrypt.compare(input.password, user?.passwordHash ?? dummyHash);
  if (!user || !matches) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  res.json({ user: publicUser(user), token: signToken(user) });
});
router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));
module.exports = router;
