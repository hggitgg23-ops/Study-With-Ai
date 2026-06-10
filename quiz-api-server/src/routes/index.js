const express      = require('express');
const router       = express.Router();
const quizRoutes   = require('./quiz.routes');
const healthRoutes = require('./health.routes');

router.use('/health', healthRoutes);
router.use('/quiz',   quizRoutes);

module.exports = router;
