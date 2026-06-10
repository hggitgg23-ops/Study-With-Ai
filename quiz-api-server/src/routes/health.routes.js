/**
 * @swagger
 * tags:
 *   name: Health
 *   description: Server health & status checks
 */

const express = require('express');
const router  = express.Router();
const store   = require('../services/store.service');

/**
 * @swagger
 * /health:
 *   get:
 *     summary: Basic health check
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: Server is running
 *         content:
 *           application/json:
 *             example:
 *               status: ok
 *               timestamp: "2024-11-01T12:00:00.000Z"
 */
router.get('/', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

/**
 * @swagger
 * /health/detailed:
 *   get:
 *     summary: Detailed health check with runtime stats
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: Detailed status
 *         content:
 *           application/json:
 *             example:
 *               status: ok
 *               version: "1.0.0"
 *               environment: development
 *               node: "v20.0.0"
 *               uptime: 3600
 *               memory:
 *                 heapUsedMB: 42.5
 *                 heapTotalMB: 100.0
 *               store:
 *                 activeQuizzes: 3
 *                 activeAttempts: 7
 *               geminiModel: gemini-1.5-flash
 */
router.get('/detailed', (_req, res) => {
  const mem   = process.memoryUsage();
  const stats = store.getStats();

  res.json({
    status     : 'ok',
    version    : '1.0.0',
    environment: process.env.NODE_ENV || 'development',
    node       : process.version,
    uptime     : Math.round(process.uptime()),
    memory     : {
      heapUsedMB : parseFloat((mem.heapUsed  / 1024 / 1024).toFixed(2)),
      heapTotalMB: parseFloat((mem.heapTotal / 1024 / 1024).toFixed(2)),
      rssUsedMB  : parseFloat((mem.rss       / 1024 / 1024).toFixed(2)),
    },
    store: {
      activeQuizzes : stats.activeQuizzes,
      activeAttempts: stats.activeAttempts,
    },
    config: {
      geminiModel   : process.env.GEMINI_MODEL    || 'gemini-1.5-flash',
      maxUploadMB   : process.env.MAX_UPLOAD_MB   || 50,
      quizTTLHours  : process.env.QUIZ_TTL_HOURS  || 24,
      geminiKeySet  : !!process.env.GEMINI_API_KEY,
    },
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
