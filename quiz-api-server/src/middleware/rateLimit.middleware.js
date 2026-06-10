const rateLimit = require('express-rate-limit');

const message = (type) => ({
  success: false,
  error  : `Too many ${type} requests. Please try again later.`,
});

/** Global: 100 requests per 15 min per IP */
const globalLimiter = rateLimit({
  windowMs         : 15 * 60 * 1000,
  max              : 100,
  standardHeaders  : true,
  legacyHeaders    : false,
  message          : message(''),
});

/** Quiz generation: 10 per hour per IP (expensive Gemini calls) */
const generateLimiter = rateLimit({
  windowMs         : 60 * 60 * 1000,
  max              : 10,
  standardHeaders  : true,
  legacyHeaders    : false,
  message          : message('quiz generation'),
  keyGenerator     : (req) => req.ip,
});

/** Submit answers: 30 per 15 min per IP */
const submitLimiter = rateLimit({
  windowMs         : 15 * 60 * 1000,
  max              : 30,
  standardHeaders  : true,
  legacyHeaders    : false,
  message          : message('answer submission'),
});

module.exports = { globalLimiter, generateLimiter, submitLimiter };
