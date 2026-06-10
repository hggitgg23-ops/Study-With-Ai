# 📚 Quiz Generator API

AI-powered MCQ quiz generation from PDF chapters using **Google Gemini**.  
Upload any chapter PDF → get 15–40 multiple-choice questions + full scoring analytics.

---

## ✨ Features

| Feature | Details |
|---------|---------|
| 🤖 AI Generation | Google Gemini 1.5 Flash/Pro — understands tables, diagrams, code in PDFs |
| 📄 Native PDF | Inline PDF mode (≤14 MB) + text-extraction fallback for larger files |
| 🎲 Random count | 15–40 questions per quiz (configurable) |
| 🎯 Difficulty | Easy / Medium / Hard / Mixed — per-question labelled |
| 📊 Rich scoring | Score %, grade, badge, per-difficulty & per-subtopic breakdown |
| 💡 Recommendations | AI suggests which subtopics to revise |
| 🔐 Flexible auth | API key per-request header **or** server env variable |
| ⚡ Rate limiting | 10 generations / hour; 30 submissions / 15 min per IP |
| 📖 Swagger UI | Interactive docs at `/api/docs` |
| 🔄 Retry logic | 3 automatic retries with exponential back-off |

---

## 🚀 Quick Start

```bash
# 1. Clone / download the project
cd quiz-api-server

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env
# Edit .env — set GEMINI_API_KEY to your Google Gemini key

# 4. Start the server
npm run dev        # development (nodemon)
npm start          # production
```

Open **http://localhost:3000/api/docs** for the interactive Swagger UI.

---

## 🔑 Getting a Gemini API Key

1. Go to [Google AI Studio](https://aistudio.google.com/app/apikey)
2. Click **"Create API key"**
3. Copy and paste it into your `.env` as `GEMINI_API_KEY=…`

> The key can also be passed per-request via the `x-gemini-api-key` header  
> (useful for multi-tenant setups where each user has their own key).

---

## 📡 API Endpoints

### Base URL
```
http://localhost:3000/api
```

---

### `POST /quiz/generate`

Generate a quiz from a PDF upload.

**Headers**

| Header | Required | Description |
|--------|----------|-------------|
| `x-gemini-api-key` | Optional* | Gemini API key (*required if not set in env) |
| `Content-Type` | Required | `multipart/form-data` |

**Form fields**

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `pdf` | File | — | The PDF to analyse (**required**, max 50 MB) |
| `questionCount` | Integer | random 15–40 | Exact question count (15–40) |
| `difficulty` | String | `mixed` | `easy` \| `medium` \| `hard` \| `mixed` |
| `customInstructions` | String | — | Optional extra AI instructions (max 500 chars) |
| `modelName` | String | `gemini-1.5-flash` | Override the Gemini model |

**Example (curl)**
```bash
curl -X POST http://localhost:3000/api/quiz/generate \
  -H "x-gemini-api-key: YOUR_KEY" \
  -F "pdf=@chapter3.pdf" \
  -F "questionCount=20" \
  -F "difficulty=mixed"
```

**Success response `201`**
```json
{
  "success": true,
  "message": "Quiz generated successfully.",
  "data": {
    "quizId": "a1b2c3d4-...",
    "metadata": {
      "documentTopic": "Photosynthesis and Cellular Respiration",
      "documentSummary": "This chapter covers the light and dark reactions of photosynthesis...",
      "totalQuestions": 20,
      "difficulty": "mixed",
      "sourceFile": "chapter3.pdf",
      "createdAt": "2024-11-01T10:00:00.000Z",
      "expiresAt": "2024-11-02T10:00:00.000Z"
    },
    "questions": [
      {
        "id": 1,
        "question": "Where does the light-dependent reaction of photosynthesis occur?",
        "options": {
          "A": "Stroma",
          "B": "Thylakoid membrane",
          "C": "Cytoplasm",
          "D": "Mitochondrial matrix"
        },
        "difficulty": "easy",
        "subtopic": "Light Reactions"
      }
    ]
  }
}
```

> **Note:** Correct answers are NOT returned here. They are revealed only after submitting answers.

---

### `GET /quiz/:quizId`

Retrieve a saved quiz (questions only, no answers).

```bash
curl http://localhost:3000/api/quiz/a1b2c3d4-...
```

---

### `POST /quiz/:quizId/submit`

Submit answers and receive full scored results.

**Body (JSON)**
```json
{
  "answers": {
    "1": "B",
    "2": "A",
    "3": "D"
  },
  "timeTakenSeconds": 420
}
```

**Success response `200`**
```json
{
  "success": true,
  "data": {
    "attemptId": "e5f6g7h8-...",
    "quizId": "a1b2c3d4-...",
    "summary": {
      "score": 75,
      "grade": "B+",
      "badge": "🎯 Great",
      "gradeColor": "#3b82f6",
      "totalQuestions": 20,
      "correctAnswers": 15,
      "wrongAnswers": 4,
      "skipped": 1,
      "feedback": "Great job! You understand the material well with minor gaps.",
      "timeTakenSeconds": 420
    },
    "analysis": {
      "difficultyBreakdown": {
        "easy":   { "total": 6,  "correct": 6,  "wrong": 0, "score": 100 },
        "medium": { "total": 10, "correct": 7,  "wrong": 3, "score": 70  },
        "hard":   { "total": 4,  "correct": 2,  "wrong": 2, "score": 50  }
      },
      "subtopicBreakdown": [
        { "subtopic": "Electron Transport Chain", "total": 3, "correct": 1, "score": 33, "status": "weak" },
        { "subtopic": "Light Reactions",          "total": 5, "correct": 5, "score": 100,"status": "strong" }
      ],
      "recommendations": [
        "📖 Focus on: Electron Transport Chain",
        "🔍 Review: Calvin Cycle"
      ],
      "strongestSubtopics": ["Light Reactions"],
      "weakestSubtopics": ["Electron Transport Chain"]
    },
    "questionResults": [
      {
        "questionId": 1,
        "question": "Where does the light-dependent reaction of photosynthesis occur?",
        "isCorrect": true,
        "yourAnswer": "B",
        "correctAnswer": "B",
        "explanation": "The light-dependent reactions occur in the thylakoid membranes...",
        "difficulty": "easy",
        "subtopic": "Light Reactions"
      }
    ]
  }
}
```

---

### `GET /quiz/:quizId/results/:attemptId`

Retrieve results for a previously submitted attempt.

```bash
curl http://localhost:3000/api/quiz/a1b2c3d4-.../results/e5f6g7h8-...
```

---

### `GET /quiz/:quizId/attempts`

List all attempt summaries for a quiz.

---

### `DELETE /quiz/:quizId`

Delete a quiz and all its attempts from memory.

---

### `GET /health`

Basic liveness check.

### `GET /health/detailed`

Detailed status: memory usage, active quizzes, config.

---

## 🌐 Frontend Integration Example

```javascript
// 1. Generate a quiz
async function generateQuiz(pdfFile, geminiApiKey) {
  const form = new FormData();
  form.append('pdf', pdfFile);
  form.append('questionCount', '20');
  form.append('difficulty', 'mixed');

  const res = await fetch('/api/quiz/generate', {
    method : 'POST',
    headers: { 'x-gemini-api-key': geminiApiKey },
    body   : form,
  });

  return res.json(); // contains { data: { quizId, questions, metadata } }
}

// 2. Submit answers
async function submitAnswers(quizId, answers, timeTakenSeconds) {
  const res = await fetch(`/api/quiz/${quizId}/submit`, {
    method : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body   : JSON.stringify({ answers, timeTakenSeconds }),
  });

  return res.json(); // contains { data: { summary, analysis, questionResults } }
}

// Usage
const { data } = await generateQuiz(myPdfFile, 'AIza...');
const quizId   = data.quizId;
const questions = data.questions;

// ... show questions to user, collect answers ...

const result = await submitAnswers(quizId, { '1':'A', '2':'C' }, 300);
console.log(`Score: ${result.data.summary.score}% | Grade: ${result.data.summary.grade}`);
```

---

## ⚙️ Configuration Reference

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | Server port |
| `GEMINI_API_KEY` | — | Google Gemini API key |
| `GEMINI_MODEL` | `gemini-1.5-flash` | Model to use |
| `MAX_UPLOAD_MB` | `50` | Max PDF size |
| `CLEANUP_DELAY_MS` | `300000` | Temp file cleanup delay (ms) |
| `QUIZ_TTL_HOURS` | `24` | Hours until quiz expires |
| `ATTEMPT_TTL_HOURS` | `48` | Hours until attempt expires |
| `ALLOWED_ORIGINS` | `*` | Comma-separated CORS origins |
| `LOG_LEVEL` | `info` | Winston log level |

---

## 🗂 Project Structure

```
quiz-api-server/
├── server.js                     # Entry point
├── package.json
├── .env.example
├── uploads/                      # Temp PDF storage (auto-cleaned)
├── logs/                         # Log files
└── src/
    ├── config/swagger.js         # OpenAPI spec
    ├── routes/
    │   ├── index.js
    │   ├── quiz.routes.js        # Annotated with Swagger JSDoc
    │   └── health.routes.js
    ├── controllers/
    │   └── quiz.controller.js    # Business logic
    ├── services/
    │   ├── gemini.service.js     # Gemini AI integration
    │   └── store.service.js      # In-memory quiz/attempt store
    ├── middleware/
    │   ├── upload.middleware.js  # Multer + cleanup
    │   ├── error.middleware.js   # Global error handler
    │   ├── validate.middleware.js# express-validator chains
    │   └── rateLimit.middleware.js
    └── utils/
        ├── scoring.js            # Score + analytics engine
        ├── response.js           # Uniform response helpers
        └── logger.js             # Winston logger
```

---

## 📊 Grade Scale

| Score | Grade | Badge |
|-------|-------|-------|
| 95–100 | A+ | 🏆 Outstanding |
| 85–94 | A | ⭐ Excellent |
| 75–84 | B+ | 🎯 Great |
| 65–74 | B | 👍 Good |
| 55–64 | C | 📚 Average |
| 45–54 | D | ⚠️ Below Average |
| 0–44 | F | ❌ Needs Work |

---

## 🔒 Rate Limits

| Endpoint | Limit |
|----------|-------|
| All routes (global) | 100 req / 15 min |
| `POST /quiz/generate` | 10 req / hour |
| `POST /quiz/:id/submit` | 30 req / 15 min |

---

## 📝 License

MIT
