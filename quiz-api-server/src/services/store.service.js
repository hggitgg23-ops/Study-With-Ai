/**
 * ─── In-Memory Store Service ─────────────────────────────────────────────────
 * Stores quizzes and attempt results in memory.
 * Auto-expires entries after the configured TTL.
 *
 * For production: swap the Maps for Redis / a database.
 */

const logger = require('../utils/logger');

const QUIZ_TTL_MS    = (parseInt(process.env.QUIZ_TTL_HOURS, 10)    || 24) * 60 * 60 * 1000;
const ATTEMPT_TTL_MS = (parseInt(process.env.ATTEMPT_TTL_HOURS, 10) || 48) * 60 * 60 * 1000;

class Store {
  constructor() {
    /** @type {Map<string, Object>} */
    this._quizzes  = new Map();
    /** @type {Map<string, Object>} */
    this._attempts = new Map();

    // Run cleanup every 30 min
    setInterval(() => this._cleanup(), 30 * 60 * 1000);
  }

  // ── Quiz CRUD ───────────────────────────────────────────────────────────────

  saveQuiz(id, quiz) {
    const record = {
      ...quiz,
      id,
      createdAt : new Date().toISOString(),
      expiresAt : new Date(Date.now() + QUIZ_TTL_MS).toISOString(),
      attemptIds: [],
    };
    this._quizzes.set(id, record);
    logger.debug(`Quiz saved: ${id}`);
    return record;
  }

  getQuiz(id) {
    const q = this._quizzes.get(id);
    if (!q) return null;
    if (new Date() > new Date(q.expiresAt)) {
      this._quizzes.delete(id);
      return null;
    }
    return q;
  }

  deleteQuiz(id) {
    const existed = this._quizzes.has(id);
    this._quizzes.delete(id);
    // Also purge related attempts
    for (const [k] of this._attempts) {
      if (k.startsWith(`${id}::`)) this._attempts.delete(k);
    }
    return existed;
  }

  quizCount() { return this._quizzes.size; }

  // ── Attempt CRUD ────────────────────────────────────────────────────────────

  saveAttempt(quizId, attemptId, result) {
    const key = `${quizId}::${attemptId}`;
    const record = {
      ...result,
      quizId,
      attemptId,
      submittedAt: new Date().toISOString(),
      expiresAt  : new Date(Date.now() + ATTEMPT_TTL_MS).toISOString(),
    };
    this._attempts.set(key, record);

    // Register the attempt on the quiz record
    const quiz = this._quizzes.get(quizId);
    if (quiz) quiz.attemptIds.push(attemptId);

    logger.debug(`Attempt saved: ${key}`);
    return record;
  }

  getAttempt(quizId, attemptId) {
    const key = `${quizId}::${attemptId}`;
    const a = this._attempts.get(key);
    if (!a) return null;
    if (new Date() > new Date(a.expiresAt)) {
      this._attempts.delete(key);
      return null;
    }
    return a;
  }

  getAttemptsByQuiz(quizId) {
    const results = [];
    for (const [k, v] of this._attempts) {
      if (k.startsWith(`${quizId}::`) && new Date() <= new Date(v.expiresAt)) {
        results.push({
          attemptId  : v.attemptId,
          submittedAt: v.submittedAt,
          score      : v.summary?.score,
          grade      : v.summary?.grade,
        });
      }
    }
    return results.sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
  }

  // ── Stats & cleanup ─────────────────────────────────────────────────────────

  getStats() {
    return {
      activeQuizzes : this.quizCount(),
      activeAttempts: this._attempts.size,
      uptime        : process.uptime(),
    };
  }

  _cleanup() {
    const now = new Date();
    let qRemoved = 0, aRemoved = 0;

    for (const [id, q] of this._quizzes) {
      if (now > new Date(q.expiresAt)) { this._quizzes.delete(id); qRemoved++; }
    }
    for (const [k, a] of this._attempts) {
      if (now > new Date(a.expiresAt)) { this._attempts.delete(k); aRemoved++; }
    }

    if (qRemoved || aRemoved) {
      logger.info(`Store cleanup: removed ${qRemoved} quizzes, ${aRemoved} attempts`);
    }
  }
}

module.exports = new Store();
