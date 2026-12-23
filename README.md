# Quizora

Quizora is a React/Vite quiz catalog with Firebase-backed quizzes, quiz play/results screens, Firebase Authentication admin access, and a remote MCP server for adding quizzes and questions.

## Frontend

```bash
npm install
npm run dev
```

The Firebase web configuration is in `firebase.js`. Firestore collections:

- `quizzes/{quizId}`: quiz metadata
- `quizzes/{quizId}/questions/{questionId}`: question data
- `admins/{uid}`: any document grants an authenticated Firebase user admin access

Create an Email/Password Firebase Auth user, then create `admins/{uid}` in Firestore to allow the admin portal.

Deploy the included rules:

```bash
firebase deploy --only firestore:rules
```

## MCP backend

The backend exposes a stateless Streamable HTTP MCP endpoint at `/mcp`. It provides only:

- `add_quiz`
- `add_question`

No MCP authentication is required.

```bash
cd backend
npm install
FIREBASE_PROJECT_ID=quiz-akash \
FIREBASE_SERVICE_ACCOUNT_JSON='{"type":"service_account",...}' \
MCP_PUBLIC_URL=http://localhost:10000 \
npm start
```

`GET /health` is a health check and `GET /ping` is used for keepalive. Set `MCP_PUBLIC_URL` to the public Render URL to self-ping every four minutes.

Connect ChatGPT or another MCP client to `https://your-service.onrender.com/mcp` using Streamable HTTP.

For Render, deploy with `render.yaml` and set `FIREBASE_SERVICE_ACCOUNT_JSON` as a secret environment variable. The JSON must be a Firebase Admin service account.
