/**
 * ─── Response Helpers ─────────────────────────────────────────────────────────
 * Uniform success / error shape for every API response.
 */

/**
 * Send a successful JSON response.
 * @param {import('express').Response} res
 * @param {Object} data  - Payload to include under `data`
 * @param {number} [statusCode=200]
 * @param {string} [message]
 */
function success(res, data, statusCode = 200, message = 'Success') {
  return res.status(statusCode).json({
    success  : true,
    message,
    timestamp: new Date().toISOString(),
    data,
  });
}

/**
 * Send an error JSON response.
 * @param {import('express').Response} res
 * @param {string} message
 * @param {number} [statusCode=400]
 * @param {*}      [details]
 */
function error(res, message, statusCode = 400, details = null) {
  const payload = {
    success  : false,
    error    : message,
    timestamp: new Date().toISOString(),
  };
  if (details) payload.details = details;
  return res.status(statusCode).json(payload);
}

module.exports = { success, error };
