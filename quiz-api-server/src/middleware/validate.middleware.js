const { body, param, query, validationResult } = require('express-validator');

/**
 * Run validation result check and return 422 if any errors exist.
 */
function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(422).json({
      success  : false,
      error    : 'Validation failed.',
      details  : errors.array().map(e => ({ field: e.path, message: e.msg })),
      timestamp: new Date().toISOString(),
    });
  }
  next();
}

// ─── Validation chains ────────────────────────────────────────────────────────

/** Validate quiz generation request body (parsed from multipart JSON field) */
const validateGenerateSettings = [
  body('questionCount')
    .optional()
    .isInt({ min: 15, max: 40 })
    .withMessage('questionCount must be an integer between 15 and 40.'),

  body('difficulty')
    .optional()
    .isIn(['easy', 'medium', 'hard', 'mixed'])
    .withMessage('difficulty must be one of: easy, medium, hard, mixed.'),

  body('customInstructions')
    .optional()
    .isString()
    .isLength({ max: 500 })
    .withMessage('customInstructions must be a string with a max of 500 characters.'),

  validate,
];

/** Validate quiz ID in URL param */
const validateQuizId = [
  param('quizId')
    .isString()
    .isLength({ min: 36, max: 36 })
    .withMessage('quizId must be a valid UUID.'),
  validate,
];

/** Validate attempt ID in URL param */
const validateAttemptId = [
  param('attemptId')
    .isString()
    .isLength({ min: 36, max: 36 })
    .withMessage('attemptId must be a valid UUID.'),
  validate,
];

/** Validate answer submission body */
const validateSubmit = [
  body('answers')
    .isObject()
    .withMessage('answers must be an object mapping question IDs to option letters.'),

  body('answers.*')
    .isIn(['A', 'B', 'C', 'D', 'a', 'b', 'c', 'd'])
    .withMessage('Each answer value must be A, B, C, or D.'),

  body('timeTakenSeconds')
    .optional()
    .isInt({ min: 0 })
    .withMessage('timeTakenSeconds must be a non-negative integer.'),

  validate,
];

module.exports = {
  validateGenerateSettings,
  validateQuizId,
  validateAttemptId,
  validateSubmit,
  validate,
};
