/**
 * ─── Scoring Engine ───────────────────────────────────────────────────────────
 * Computes score, grade, per-difficulty breakdown, subtopic analysis,
 * performance badge, and personalised feedback for a quiz attempt.
 */

const GRADE_THRESHOLDS = [
  { min: 95, grade: 'A+', badge: '🏆 Outstanding', color: '#22c55e' },
  { min: 85, grade: 'A',  badge: '⭐ Excellent',   color: '#16a34a' },
  { min: 75, grade: 'B+', badge: '🎯 Great',        color: '#3b82f6' },
  { min: 65, grade: 'B',  badge: '👍 Good',         color: '#2563eb' },
  { min: 55, grade: 'C',  badge: '📚 Average',      color: '#f59e0b' },
  { min: 45, grade: 'D',  badge: '⚠️ Below Average', color: '#f97316' },
  { min: 0,  grade: 'F',  badge: '❌ Needs Work',   color: '#ef4444' },
];

const FEEDBACK_MESSAGES = [
  { min: 95, message: 'Outstanding! You have mastered this material. Exceptional work!' },
  { min: 85, message: 'Excellent performance! You have a strong grasp of the content.' },
  { min: 75, message: 'Great job! You understand the material well with minor gaps.' },
  { min: 65, message: 'Good effort! Review the topics you missed to strengthen your knowledge.' },
  { min: 55, message: 'Fair performance. Dedicate more time to the challenging sections.' },
  { min: 45, message: 'Keep going! Focus on the core concepts and re-read the material.' },
  { min: 0,  message: 'Don\'t give up! Review the entire chapter carefully and try again.' },
];

/**
 * Resolve grade info from score percentage.
 * @param {number} pct - 0–100
 */
function resolveGrade(pct) {
  return GRADE_THRESHOLDS.find(t => pct >= t.min) || GRADE_THRESHOLDS[GRADE_THRESHOLDS.length - 1];
}

/**
 * Resolve feedback message from score percentage.
 * @param {number} pct - 0–100
 */
function resolveFeedback(pct) {
  const entry = FEEDBACK_MESSAGES.find(t => pct >= t.min);
  return entry ? entry.message : FEEDBACK_MESSAGES[FEEDBACK_MESSAGES.length - 1].message;
}

/**
 * Build per-question result objects.
 * @param {Array}  questions  - Quiz question objects (include correctAnswer)
 * @param {Object} userAnswers - { "1": "A", "2": "C", … }
 */
function buildQuestionResults(questions, userAnswers) {
  return questions.map(q => {
    const submitted = userAnswers[String(q.id)] || null;
    const isCorrect = submitted !== null && submitted.toUpperCase() === q.correctAnswer.toUpperCase();

    return {
      questionId    : q.id,
      question      : q.question,
      difficulty    : q.difficulty || 'medium',
      subtopic      : q.subtopic   || '',
      yourAnswer    : submitted,
      correctAnswer : q.correctAnswer,
      isCorrect,
      isSkipped     : submitted === null,
      explanation   : q.explanation || '',
      options       : q.options,
    };
  });
}

/**
 * Aggregate difficulty-level stats from question results.
 */
function buildDifficultyBreakdown(results) {
  const acc = { easy: { total:0, correct:0 }, medium: { total:0, correct:0 }, hard: { total:0, correct:0 } };
  results.forEach(r => {
    const d = acc[r.difficulty] || acc.medium;
    d.total++;
    if (r.isCorrect) d.correct++;
  });

  return Object.fromEntries(
    Object.entries(acc).map(([d, s]) => [
      d,
      {
        total  : s.total,
        correct: s.correct,
        wrong  : s.total - s.correct,
        score  : s.total ? Math.round((s.correct / s.total) * 100) : null,
      },
    ])
  );
}

/**
 * Aggregate subtopic-level stats from question results.
 */
function buildSubtopicBreakdown(results) {
  const map = {};
  results.forEach(r => {
    const key = r.subtopic || 'General';
    if (!map[key]) map[key] = { total: 0, correct: 0 };
    map[key].total++;
    if (r.isCorrect) map[key].correct++;
  });

  return Object.entries(map).map(([subtopic, s]) => ({
    subtopic,
    total  : s.total,
    correct: s.correct,
    score  : Math.round((s.correct / s.total) * 100),
    status : s.correct / s.total >= 0.7 ? 'strong' : s.correct / s.total >= 0.4 ? 'moderate' : 'weak',
  })).sort((a, b) => a.score - b.score);   // weakest first
}

/**
 * Generate improvement recommendations based on weak subtopics.
 */
function buildRecommendations(subtopicBreakdown, documentTopic) {
  const weak = subtopicBreakdown.filter(s => s.status === 'weak');
  const moderate = subtopicBreakdown.filter(s => s.status === 'moderate');

  const recs = [];
  if (weak.length)     recs.push(`📖 Focus on: ${weak.map(s => s.subtopic).join(', ')}`);
  if (moderate.length) recs.push(`🔍 Review: ${moderate.map(s => s.subtopic).join(', ')}`);
  if (!weak.length && !moderate.length) recs.push(`✅ Great command of all topics in "${documentTopic}"!`);

  return recs;
}

/**
 * Master scoring function.
 * @param {Object} quiz       - Full quiz object (with correctAnswer per question)
 * @param {Object} userAnswers - { "1": "A", "2": "C", … }
 * @param {Object} [meta]     - Optional metadata (timeTakenSeconds, etc.)
 * @returns {Object}          - Complete result payload
 */
function calculateScore(quiz, userAnswers, meta = {}) {
  const results    = buildQuestionResults(quiz.questions, userAnswers);
  const correct    = results.filter(r => r.isCorrect).length;
  const wrong      = results.filter(r => !r.isCorrect && !r.isSkipped).length;
  const skipped    = results.filter(r => r.isSkipped).length;
  const total      = quiz.questions.length;
  const pct        = Math.round((correct / total) * 100);
  const gradeInfo  = resolveGrade(pct);
  const feedback   = resolveFeedback(pct);

  const diffBreakdown    = buildDifficultyBreakdown(results);
  const subtopicBreakdown = buildSubtopicBreakdown(results);
  const recommendations  = buildRecommendations(subtopicBreakdown, quiz.documentTopic);

  return {
    summary: {
      score          : pct,
      grade          : gradeInfo.grade,
      badge          : gradeInfo.badge,
      gradeColor     : gradeInfo.color,
      totalQuestions : total,
      correctAnswers : correct,
      wrongAnswers   : wrong,
      skipped,
      feedback,
      timeTakenSeconds: meta.timeTakenSeconds || null,
    },
    analysis: {
      difficultyBreakdown : diffBreakdown,
      subtopicBreakdown,
      recommendations,
      strongestSubtopics : subtopicBreakdown.filter(s => s.status === 'strong').map(s => s.subtopic),
      weakestSubtopics   : subtopicBreakdown.filter(s => s.status === 'weak').map(s => s.subtopic),
    },
    questionResults: results,
    quizMeta: {
      documentTopic  : quiz.documentTopic,
      documentSummary: quiz.documentSummary,
      difficulty     : quiz.difficulty,
    },
  };
}

module.exports = { calculateScore, resolveGrade, resolveFeedback };
