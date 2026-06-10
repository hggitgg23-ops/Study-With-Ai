/**
 * ─── Gemini AI Service ─────────────────────────────────────────────────────────
 * Uses the NEW @google/genai SDK (replaces the old @google/generative-ai).
 * New client pattern: GoogleGenAI + ai.models.generateContent()
 *
 * Model priority chain (June 2026):
 *   gemini-3.5-flash  → fast, current default
 *   gemini-2.0-flash  → fallback if 3.5 unavailable
 */

const { GoogleGenAI } = require('@google/genai');
const pdfParse        = require('pdf-parse');
const fs              = require('fs');
const logger          = require('../utils/logger');

// ─── Model chain ─────────────────────────────────────────────────────────────
// First entry = primary. Falls to next only on 404/unavailable, NOT on 429.
const MODEL_CHAIN = [
  'gemini-3.5-flash',   // Current default — highest free tier
  'gemini-2.0-flash',   // Fallback
];

// ─── Prompt builder ───────────────────────────────────────────────────────────
function buildPrompt(count, difficulty, extra = '') {
  const diffGuide = {
    easy  : 'All questions are straightforward recall / basic comprehension.',
    medium: 'Questions require understanding and interpretation, not just memorisation.',
    hard  : 'Questions require deep comprehension, inference, and critical analysis.',
    mixed : 'Distribute difficulty: ~30% easy, ~50% medium, ~20% hard.',
  }[difficulty] || 'Distribute difficulty: ~30% easy, ~50% medium, ~20% hard.';

  return `You are an expert educational quiz creator.
Analyse the provided document and create EXACTLY ${count} multiple-choice questions (MCQs).

RULES:
1. Generate EXACTLY ${count} questions.
2. Every question must have EXACTLY four options: A, B, C, D.
3. Only ONE option per question is correct.
4. All questions must be based solely on the document content.
5. Difficulty: ${diffGuide}
6. Wrong options must be plausible but clearly incorrect per the document.
7. Explanations must reference the document.
${extra ? `8. Extra instructions: ${extra}` : ''}

RESPONSE FORMAT — return ONLY this raw JSON, no markdown fences, no extra text:
{
  "documentTopic": "Main topic or chapter title",
  "documentSummary": "2-3 sentence summary",
  "difficulty": "${difficulty}",
  "questions": [
    {
      "id": 1,
      "question": "Question text",
      "options": { "A": "...", "B": "...", "C": "...", "D": "..." },
      "correctAnswer": "A",
      "explanation": "Why this is correct, referencing the document",
      "difficulty": "easy|medium|hard",
      "subtopic": "Specific section or concept"
    }
  ]
}`;
}

// ─── Parse / validate helpers ─────────────────────────────────────────────────
function parseJSON(rawText) {
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const match   = cleaned.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('No JSON object found in Gemini response.');
  try   { return JSON.parse(match[0]); }
  catch (e) { throw new Error(`JSON parse failed: ${e.message}`); }
}

function normaliseQuiz(parsed, expectedCount) {
  if (!parsed || !Array.isArray(parsed.questions))
    throw new Error('Gemini response missing "questions" array.');

  const questions = parsed.questions
    .filter(q => q && q.question && q.options && q.correctAnswer)
    .map((q, i) => ({
      id           : i + 1,
      question     : String(q.question).trim(),
      options      : {
        A: String(q.options?.A || '').trim(),
        B: String(q.options?.B || '').trim(),
        C: String(q.options?.C || '').trim(),
        D: String(q.options?.D || '').trim(),
      },
      correctAnswer: String(q.correctAnswer).trim().toUpperCase(),
      explanation  : String(q.explanation  || '').trim(),
      difficulty   : ['easy','medium','hard'].includes(q.difficulty) ? q.difficulty : 'medium',
      subtopic     : String(q.subtopic || 'General').trim(),
    }))
    .filter(q => /^[ABCD]$/.test(q.correctAnswer));

  if (questions.length < Math.floor(expectedCount * 0.8))
    throw new Error(`Only ${questions.length} valid questions returned (expected ${expectedCount}).`);

  return {
    documentTopic  : String(parsed.documentTopic   || 'Unknown Topic').trim(),
    documentSummary: String(parsed.documentSummary || '').trim(),
    difficulty     : parsed.difficulty || 'mixed',
    questions,
  };
}

function isQuotaError(err) {
  return err.message?.includes('429') || err.message?.includes('Too Many Requests') || err.message?.includes('quota');
}

function isNotFoundError(err) {
  return err.message?.includes('404') || err.message?.includes('not found');
}

function parseRetryDelay(errMsg) {
  const match = errMsg.match(/retry[^\d]*(\d+(?:\.\d+)?)\s*s/i);
  return match ? Math.ceil(parseFloat(match[1]) * 1000) : 0;
}

// ─── Core API call (new SDK syntax) ──────────────────────────────────────────
async function callGemini(apiKey, modelName, contents) {
  const ai = new GoogleGenAI({ apiKey });

  const response = await ai.models.generateContent({
    model   : modelName,
    contents,
  });

  // New SDK exposes response.text directly
  return response.text;
}

// ─── Main service ─────────────────────────────────────────────────────────────
class GeminiService {

  async generateQuiz(pdfPath, options = {}) {
    const {
      apiKey,
      questionCount      = 20,
      difficulty         = 'mixed',
      customInstructions = '',
    } = options;

    if (!apiKey) throw new Error('Gemini API key is required.');

    const requestedModel = options.modelName || process.env.GEMINI_MODEL || MODEL_CHAIN[0];
    const pdfBuffer      = fs.readFileSync(pdfPath);
    const fileSizeMB     = pdfBuffer.length / 1024 / 1024;
    const useInline      = fileSizeMB < 14;
    const prompt         = buildPrompt(questionCount, difficulty, customInstructions);

    logger.info(`Generating quiz | model=${requestedModel} | questions=${questionCount} | PDF=${fileSizeMB.toFixed(2)}MB`);

    // Put requested model first, then rest of chain as fallbacks
    const chain = [requestedModel, ...MODEL_CHAIN.filter(m => m !== requestedModel)];

    for (const modelName of chain) {
      const outcome = await this._tryModel(apiKey, modelName, pdfBuffer, prompt, useInline, questionCount);

      if (outcome.success) return outcome.data;

      if (outcome.isQuota) {
        const waitSec = Math.round(outcome.retryAfterMs / 1000);
        throw new Error(
          `Gemini quota exceeded for "${modelName}". ` +
          `Free tier limit reached. ` +
          (waitSec ? `Google says retry in ${waitSec}s. ` : '') +
          `Solutions: (1) wait for reset at midnight PT, ` +
          `(2) enable billing at https://console.cloud.google.com/billing`
        );
      }

      logger.info(`[${modelName}] Unavailable — trying next model in chain…`);
    }

    throw new Error(
      'All Gemini models are unavailable. ' +
      'Check your API key at https://aistudio.google.com/apikey and ensure it is valid.'
    );
  }

  async _tryModel(apiKey, modelName, pdfBuffer, prompt, useInline, questionCount) {
    const MAX_ATTEMPTS = 2;

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        let contents;

        if (useInline) {
          // ── Inline PDF (new SDK format) ──────────────────────────────────
          logger.info(`Attempt ${attempt}: model=${modelName} | inline PDF`);
          contents = [
            {
              role : 'user',
              parts: [
                { inlineData: { mimeType: 'application/pdf', data: pdfBuffer.toString('base64') } },
                { text: prompt },
              ],
            },
          ];
        } else {
          // ── Text extraction fallback for large PDFs ───────────────────────
          logger.info(`Attempt ${attempt}: model=${modelName} | text extraction (PDF > 14 MB)`);
          const { text: pdfText } = await pdfParse(pdfBuffer);
          contents = [
            {
              role : 'user',
              parts: [{ text: `${prompt}\n\n--- DOCUMENT TEXT ---\n${pdfText.slice(0, 120_000)}` }],
            },
          ];
        }

        const rawText  = await callGemini(apiKey, modelName, contents);
        const parsed   = parseJSON(rawText);
        const quizData = normaliseQuiz(parsed, questionCount);

        logger.info(`✅ Quiz generated with ${modelName}: ${quizData.questions.length} questions`);
        return { success: true, data: quizData };

      } catch (err) {
        logger.warn(`[${modelName}] Attempt ${attempt} failed: ${err.message.split('\n')[0]}`);

        if (isQuotaError(err))    return { success: false, isQuota: true,  retryAfterMs: parseRetryDelay(err.message) };
        if (isNotFoundError(err)) return { success: false, isQuota: false };

        // Other error (network blip, bad JSON) — retry once with back-off
        if (attempt < MAX_ATTEMPTS) await new Promise(r => setTimeout(r, 2000));
      }
    }

    return { success: false, isQuota: false };
  }
}

module.exports = new GeminiService();