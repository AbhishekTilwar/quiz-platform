import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { applicationDefault, cert, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { z } from "zod";

const app = express();
app.use(express.json({ limit: "100kb" }));

const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
const credential = serviceAccountJson
  ? cert(JSON.parse(serviceAccountJson))
  : applicationDefault();

initializeApp({
  credential,
  projectId: process.env.FIREBASE_PROJECT_ID || "quiz-akash",
});

const db = getFirestore();

const createServer = () => {
  const server = new McpServer({
    name: "quizora-firebase-mcp",
    version: "1.0.0",
  });

  server.registerTool(
    "add_quiz",
    {
      description: "Add a quiz to the Quizora Firebase database.",
      inputSchema: {
        title: z.string().min(1),
        category: z.string().min(1),
        description: z.string().min(1),
        durationMinutes: z.number().int().positive(),
        questionCount: z.number().int().positive(),
        icon: z.string().optional(),
      },
    },
    async ({ title, category, description, durationMinutes, questionCount, icon }) => {
      const quiz = {
        title,
        category,
        description,
        durationMinutes,
        questionCount,
        icon: icon || "🧩",
        createdAt: Timestamp.now(),
      };
      const ref = await db.collection("quizzes").add(quiz);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ quizId: ref.id, title }),
          },
        ],
      };
    }
  );

  server.registerTool(
    "add_question",
    {
      description: "Add a question to an existing Quizora Firebase quiz.",
      inputSchema: {
        quizId: z.string().min(1),
        question: z.string().min(1),
        options: z.array(z.string().min(1)).min(2).max(6),
        correctAnswer: z.string().min(1),
        imageUrl: z.string().url().optional(),
      },
    },
    async ({ quizId, question, options, correctAnswer, imageUrl }) => {
      if (!options.includes(correctAnswer)) {
        throw new Error("correctAnswer must match one of the options.");
      }
      const quizRef = db.collection("quizzes").doc(quizId);
      const quizDoc = await quizRef.get();
      if (!quizDoc.exists) {
        throw new Error(`Quiz ${quizId} does not exist.`);
      }
      const ref = await quizRef.collection("questions").add({
        question,
        options,
        correctAnswer,
        ...(imageUrl ? { imageUrl } : {}),
        createdAt: Timestamp.now(),
      });
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ questionId: ref.id, quizId }),
          },
        ],
      };
    }
  );

  return server;
};

const handleMcp = async (req, res) => {
  const server = createServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });
  res.on("close", () => transport.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
};

app.all("/mcp", handleMcp);
app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "quizora-mcp" });
});
app.get("/ping", (_req, res) => {
  res.json({ pong: true, timestamp: new Date().toISOString() });
});

const port = Number(process.env.PORT) || 10000;
app.listen(port, () => {
  console.log(`Quizora MCP listening on port ${port}`);
});

const publicUrl = process.env.MCP_PUBLIC_URL || process.env.RENDER_EXTERNAL_URL;
if (publicUrl) {
  const pingUrl = `${publicUrl.replace(/\/$/, "")}/ping`;
  const ping = async () => {
    try {
      await fetch(pingUrl);
    } catch (error) {
      console.error(`Self-ping failed: ${error.message}`);
    }
  };
  const timer = setInterval(ping, 4 * 60 * 1000);
  timer.unref();
  setTimeout(ping, 10 * 1000);
}
