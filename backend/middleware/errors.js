class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) return res.status(error.status).json({ error: { code: error.code, message: error.message } });
  if (error.type === 'entity.too.large') return res.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'Request body is too large.' } });
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'BAD_JSON', message: 'Send valid JSON.' } });
  if (['ValidationError','CastError'].includes(error.name)) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Check the submitted fields and values.' } });
  if (error.code === '23505') return res.status(409).json({ error: { code: 'CONFLICT', message: 'A matching record already exists.' } });
  console.error(error.name, 'Unhandled server error');
  return res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected error.' } });
}

module.exports = { HttpError, errorHandler };
