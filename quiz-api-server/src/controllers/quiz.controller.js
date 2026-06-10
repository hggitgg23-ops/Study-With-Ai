/**
 * ─── Quiz Controller ──────────────────────────────────────────────────────────
 * Business logic for all quiz-related endpoints.
 */

const { v4: uuidv4 }    = require('uuid');
const geminiService      = require('../services/gemini.service');
const store              = require('../services/store.service');
const { calculateScore } = require('../utils/scoring');
const { success, error } = require('../utils/response');
const logger             = require('../utils/logger');

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Strip correctAnswer from questions before sending to the client. */
function stripAnswers(questions) {
  return questions.map(({ correctAnswer, explanation, ...pub }) => pub);
}

/** Resolve Gemini API key: request header > env variable. */
function resolveApiKey(req) {
  return (
    req.headers['x-gemini-api-key'] ||
    req.headers['x-api-key']        ||
    process.env.GEMINI_API_KEY      ||
    null
  );
}

// ─── Controllers ──────────────────────────────────────────────────────────────

/**
 * POST /api/quiz/generate
 * Upload a PDF and generate MCQ quiz questions using Gemini.
 */
async function generateQuiz(req, res, next) {
  try {
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return error(res, 'Gemini API key is required. Pass it via the x-gemini-api-key header or set GEMINI_API_KEY in the environment.', 401);
    }

    if (!req.file) {
      return error(res, 'No PDF file uploaded. Use multipart/form-data with field name "pdf".', 400);
    }

    // Parse settings from multipart body (optional JSON string field)
    let settings = {};
    if (req.body.settings) {
      try { settings = JSON.parse(req.body.settings); } catch (_) {}
    }

    // Individual query-param overrides for simplicity
    const questionCount = parseInt(req.body.questionCount || settings.questionCount, 10)
      || randomBetween(15, 40);   // random default within range
    const difficulty         = req.body.difficulty         || settings.difficulty         || 'mixed';
    const customInstructions = req.body.customInstructions || settings.customInstructions || '';
    const modelName          = req.body.modelName          || settings.modelName          || undefined;

    // Clamp to allowed range
    const clampedCount = Math.min(40, Math.max(15, questionCount));

    logger.info(`Quiz generation started | file=${req.file.originalname} | questions=${clampedCount} | difficulty=${difficulty}`);

    const quizData = await geminiService.generateQuiz(req.file.path, {
      apiKey,
      questionCount: clampedCount,
      difficulty,
      customInstructions,
      modelName,
    });

    const quizId = uuidv4();
    const quiz   = store.saveQuiz(quizId, {
      ...quizData,
      sourceFile: req.file.originalname,
      fileSize  : req.file.size,
    });

    // Return quiz questions WITHOUT correct answers
    return success(res, {
      quizId,
      metadata: {
        documentTopic  : quiz.documentTopic,
        documentSummary: quiz.documentSummary,
        totalQuestions : quiz.questions.length,
        difficulty     : quiz.difficulty,
        sourceFile     : quiz.sourceFile,
        createdAt      : quiz.createdAt,
        expiresAt      : quiz.expiresAt,
      },
      questions: stripAnswers(quiz.questions),
    }, 201, 'Quiz generated successfully.');

  } catch (err) {
    logger.error(`Quiz generation failed: ${err.message}`);

    // Friendly Gemini API error messages
    if (err.message?.includes('API key')) {
      return error(res, 'Invalid or missing Gemini API key.', 401);
    }
    if (err.message?.includes('quota') || err.message?.includes('429')) {
      return error(res, 'Gemini API quota exceeded. Try again later.', 429);
    }

    next(err);
  }
}

/**
 * GET /api/quiz/:quizId
 * Return quiz metadata and questions (no answers).
 */
async function getQuiz(req, res) {
  const quiz = store.getQuiz(req.params.quizId);
  if (!quiz) return error(res, 'Quiz not found or has expired.', 404);

  return success(res, {
    quizId: quiz.id,
    metadata: {
      documentTopic  : quiz.documentTopic,
      documentSummary: quiz.documentSummary,
      totalQuestions : quiz.questions.length,
      difficulty     : quiz.difficulty,
      sourceFile     : quiz.sourceFile,
      createdAt      : quiz.createdAt,
      expiresAt      : quiz.expiresAt,
      totalAttempts  : quiz.attemptIds.length,
    },
    questions: stripAnswers(quiz.questions),
  });
}

/**
 * POST /api/quiz/:quizId/submit
 * Submit answers and receive full scored results.
 */
async function submitAnswers(req, res) {
  const quiz = store.getQuiz(req.params.quizId);
  if (!quiz) return error(res, 'Quiz not found or has expired.', 404);

  const { answers, timeTakenSeconds } = req.body;

  if (!answers || typeof answers !== 'object' || !Object.keys(answers).length) {
    return error(res, 'No answers provided.', 400);
  }

  // Normalise keys to strings, values to uppercase
  const normAnswers = {};
  for (const [k, v] of Object.entries(answers)) {
    normAnswers[String(k)] = String(v).toUpperCase();
  }

  const result    = calculateScore(quiz, normAnswers, { timeTakenSeconds });
  const attemptId = uuidv4();

  store.saveAttempt(quiz.id, attemptId, result);

  logger.info(`Attempt ${attemptId} | quiz=${quiz.id} | score=${result.summary.score}%`);

  return success(res, { attemptId, quizId: quiz.id, ...result }, 200, 'Answers submitted successfully.');
}

/**
 * GET /api/quiz/:quizId/results/:attemptId
 * Retrieve stored results for a previous attempt.
 */
async function getAttemptResult(req, res) {
  const { quizId, attemptId } = req.params;
  const attempt = store.getAttempt(quizId, attemptId);
  if (!attempt) return error(res, 'Attempt not found or has expired.', 404);

  return success(res, attempt);
}

/**
 * GET /api/quiz/:quizId/attempts
 * List all attempt summaries for a quiz.
 */
async function listAttempts(req, res) {
  const quiz = store.getQuiz(req.params.quizId);
  if (!quiz) return error(res, 'Quiz not found or has expired.', 404);

  const attempts = store.getAttemptsByQuiz(req.params.quizId);
  return success(res, { quizId: req.params.quizId, totalAttempts: attempts.length, attempts });
}

/**
 * DELETE /api/quiz/:quizId
 * Delete a quiz and all its attempts.
 */
async function deleteQuiz(req, res) {
  const deleted = store.deleteQuiz(req.params.quizId);
  if (!deleted) return error(res, 'Quiz not found.', 404);

  return success(res, null, 200, 'Quiz and all related attempts deleted.');
}

// ─── Utility ──────────────────────────────────────────────────────────────────

function randomBetween(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

module.exports = { generateQuiz, getQuiz, submitAnswers, getAttemptResult, listAttempts, deleteQuiz };
