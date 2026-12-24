export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const status = error.status || 500;
  if (status >= 500) console.error(error);

  res.status(status).json({
    success: false,
    message: error.message || 'Internal server error',
    ...(error.details ? { details: error.details } : {})
  });
}
