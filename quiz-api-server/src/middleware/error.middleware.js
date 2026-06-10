const logger = require('../utils/logger');

/**
 * Catch-all 404 handler – must be registered AFTER all routes.
 */
function notFoundHandler(req, res) {
  res.status(404).json({
    success  : false,
    error    : `Route not found: ${req.method} ${req.originalUrl}`,
    timestamp: new Date().toISOString(),
    hint     : 'See /api/docs for all available endpoints.',
  });
}

/**
 * Global error handler – must have 4 parameters so Express treats it as an error handler.
 */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  logger.error(`Unhandled error on ${req.method} ${req.path}: ${err.message}`, { stack: err.stack });

  const statusCode = err.statusCode || err.status || 500;
  const message    = err.expose || statusCode < 500 ? err.message : 'Internal server error.';

  res.status(statusCode).json({
    success  : false,
    error    : message,
    timestamp: new Date().toISOString(),
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
}

/**
 * Convenience: create an HTTP error with an exposed message.
 * @param {string} message
 * @param {number} statusCode
 */
function createError(message, statusCode = 400) {
  const err  = new Error(message);
  err.statusCode = statusCode;
  err.expose = true;
  return err;
}

module.exports = { notFoundHandler, errorHandler, createError };
