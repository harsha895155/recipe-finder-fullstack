const router = require('express').Router();
const multer = require('multer');
const rateLimit = require('express-rate-limit').rateLimit;
const { requireAuth } = require('../middleware/auth');
const { HttpError } = require('../middleware/errors');
const { MAX_BYTES, validatedImage } = require('../avatar-content');
const { store } = require('../avatar-store');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES + 1, files: 1, fields: 0, parts: 2, fieldNameSize: 24, headerPairs: 16 },
}).single('avatar');
const changeLimit = rateLimit({
  windowMs: 15 * 60_000, limit: process.env.NODE_ENV === 'test' ? 1000 : 12,
  standardHeaders: 'draft-8', legacyHeaders: false,
  handler: (_req, _res, next) => next(new HttpError(429, 'RATE_LIMIT', 'Wait before changing the avatar again.')),
});
function parseAvatar(req, res, next) {
  if (!req.is('multipart/form-data')) return next(new HttpError(415, 'INVALID_AVATAR_REQUEST', 'Use multipart form data.'));
  const declared = Number(req.get('content-length'));
  if (!Number.isSafeInteger(declared) || declared < 1) {
    return next(new HttpError(411, 'AVATAR_LENGTH_REQUIRED', 'Send a sized avatar file.'));
  }
  if (declared > MAX_BYTES + 4096) {
    return next(new HttpError(413, 'AVATAR_TOO_LARGE', 'Avatar image must be at most 512 KiB.'));
  }
  upload(req, res, error => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, 'AVATAR_TOO_LARGE', 'Avatar image must be at most 512 KiB.'));
    return next(new HttpError(400, 'INVALID_AVATAR_REQUEST', 'Send exactly one avatar file.'));
  });
}
router.use((_req, res, next) => {
  res.set({ 'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff' });
  next();
});
router.get('/', requireAuth, async (req, res) => {
  const avatar = await store().get(req.user._id);
  if (!avatar) throw new HttpError(404, 'AVATAR_NOT_FOUND', 'No avatar has been uploaded.');
  res.set('Content-Type', avatar.mediaType).send(avatar.bytes);
});
router.post('/', requireAuth, changeLimit, parseAvatar, async (req, res) => {
  await store().put(req.user._id, validatedImage(req.file));
  res.status(201).json({ avatar: true });
});
router.delete('/', requireAuth, changeLimit, async (req, res) => {
  await store().remove(req.user._id);
  res.status(204).end();
});
module.exports = router;
