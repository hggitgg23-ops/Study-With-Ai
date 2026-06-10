require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const helmet     = require('helmet');
const morgan     = require('morgan');
const swaggerUi  = require('swagger-ui-express');
const path       = require('path');
const fs         = require('fs');

const routes                        = require('./src/routes');
const swaggerSpec                   = require('./src/config/swagger');
const { errorHandler, notFoundHandler } = require('./src/middleware/error.middleware');
const { globalLimiter }             = require('./src/middleware/rateLimit.middleware');
const logger                        = require('./src/utils/logger');

const app  = express();
const PORT = process.env.PORT || 3000;
app.use(express.static('public'));

// ─── Ensure temp upload directory exists ─────────────────────────────────────
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

// ─── Security ─────────────────────────────────────────────────────────────────
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }));

// ─── CORS ─────────────────────────────────────────────────────────────────────
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(o => o.trim())
  : '*';

app.use(cors({
  origin      : allowedOrigins,
  methods     : ['GET', 'POST', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'x-gemini-api-key', 'x-api-key'],
  credentials : true,
}));

// ─── Global rate limiting ─────────────────────────────────────────────────────
app.use(globalLimiter);

// ─── Body parsing ─────────────────────────────────────────────────────────────
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ─── HTTP logging ─────────────────────────────────────────────────────────────
app.use(morgan('combined', { stream: { write: msg => logger.http(msg.trim()) } }));

// ─── Swagger / OpenAPI Docs ───────────────────────────────────────────────────
app.use(
  '/api/docs',
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    customCss: `
      .swagger-ui .topbar { background: linear-gradient(135deg,#1a1a2e,#16213e); }
      .swagger-ui .topbar-wrapper .link { display: none; }
      .swagger-ui .topbar-wrapper::before {
        content: '📚 Quiz Generator API'; color:#fff;
        font-size:1.3em; font-weight:700; letter-spacing:1px;
      }
    `,
    customSiteTitle  : 'Quiz Generator API – Docs',
    swaggerOptions   : { persistAuthorization: true, displayRequestDuration: true },
  })
);

// ─── All API routes ───────────────────────────────────────────────────────────
app.use('/api', routes);

// ─── Root landing ─────────────────────────────────────────────────────────────
app.get('/', (_req, res) => {
  res.json({
    name       : '📚 Quiz Generator API',
    version    : '1.0.0',
    description: 'AI-powered MCQ quiz generation from PDF documents using Google Gemini',
    docs       : `http://localhost:${PORT}/api/docs`,
    endpoints  : {
      health          : 'GET  /api/health',
      detailedHealth  : 'GET  /api/health/detailed',
      generateQuiz    : 'POST /api/quiz/generate',
      getQuiz         : 'GET  /api/quiz/:quizId',
      submitAnswers   : 'POST /api/quiz/:quizId/submit',
      getAttemptResult: 'GET  /api/quiz/:quizId/results/:attemptId',
      listAttempts    : 'GET  /api/quiz/:quizId/attempts',
      deleteQuiz      : 'DELETE /api/quiz/:quizId',
    },
  });
});

// ─── 404 + Error handlers ─────────────────────────────────────────────────────
app.use(notFoundHandler);
app.use(errorHandler);

// ─── Start ────────────────────────────────────────────────────────────────────
const server = app.listen(PORT, () => {
  logger.info(`🚀  Quiz API running  →  http://localhost:${PORT}`);
  logger.info(`📚  Docs             →  http://localhost:${PORT}/api/docs`);
  logger.info(`🌍  Environment      →  ${process.env.NODE_ENV || 'development'}`);
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    logger.error(`Port ${PORT} already in use. Another process may be listening on this port.`);
    logger.error('Try setting a different PORT in your .env or stopping the conflicting process.');
    process.exit(1);
  }
  logger.error('Server error:', err);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received – shutting down gracefully…');
  server.close(() => { logger.info('Server closed.'); process.exit(0); });
});

module.exports = app;
