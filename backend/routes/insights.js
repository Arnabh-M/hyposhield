import express from "express";
import { z } from "zod";
import { insightsExplainPostLimiter } from "../rate-limit.js";
import { envConfig } from "../env-config.js";

const router = express.Router();
const ML_API_BASE = envConfig.ML_API_BASE_URL.replace(/\/$/, "");

function toAbsoluteMlPath(path) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${ML_API_BASE}${normalizedPath}`;
}

async function callMlApi(path, options = {}) {
  const response = await fetch(toAbsoluteMlPath(path), {
    method: options.method || "GET",
    headers: {
      "Content-Type": "application/json",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    const errorPayload = await response.json().catch(() => null);
    const providerMessage = errorPayload?.detail || errorPayload?.error;
    const error = new Error(
      `ML API request failed (${response.status})${providerMessage ? `: ${providerMessage}` : ""}`
    );
    error.status = 502;
    throw error;
  }

  return response.json();
}

// Groq API client helper
async function generateExplanationFromGroq(input) {
  const GROQ_API_KEY = envConfig.GROQ_API_KEY;
  if (!GROQ_API_KEY) {
    const error = new Error("GROQ_API_KEY is not configured on the backend");
    error.status = 503;
    throw error;
  }

  try {
    const prompt = `You are an AI health assistant helping diabetic patients understand hypoglycemia risk.

  Based on the following prediction factors, explain the situation clearly and safely.

  Prediction Data:

  * Current glucose level: ${input.glucose ?? "not provided"}
  * Glucose trend: ${input.factors?.trend_factor ?? 0}
  * Activity factor: ${input.factors?.activity_factor ?? 0}
  * Time since last meal: ${input.factors?.meal_gap_factor ?? 0}
  * Risk level: ${input.riskLevel}
  * Risk score: ${input.riskScore}
  * Model confidence: ${input.confidence}
  * Predicted glucose before (next 30 min): ${input.mlContext?.predicted_glucose_before ?? "not provided"}
  * Predicted glucose after (next 30 min): ${input.mlContext?.predicted_glucose_after ?? "not provided"}
  * Risk before: ${input.mlContext?.risk_before ?? "not provided"}
  * Risk after: ${input.mlContext?.risk_after ?? "not provided"}

  Instructions for the explanation:

  1. Briefly explain what the current glucose situation means.
  2. Identify the likely contributing factors.
  3. Provide one short practical suggestion for the patient.

  Keep the explanation:

  * under 120 words
  * clear and easy to understand
  * medically cautious (do not give medical diagnoses)

  Return only the explanation text.`;

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${GROQ_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "llama-3.1-8b-instant",
        messages: [
          {
            role: "system",
            content:
              "You are a clinical assistant explaining hypoglycemia risk to a diabetic patient in clear, concise language.",
          },
          {
            role: "user",
            content: prompt,
          },
        ],
        max_tokens: 180,
        temperature: 0.3,
      }),
    });

    if (!response.ok) {
      const errorPayload = await response.json().catch(() => null);
      const providerMessage = errorPayload?.error?.message;
      const error = new Error(
        `Groq API request failed (${response.status})${
          providerMessage ? `: ${providerMessage}` : ""
        }`
      );
      error.status = 502;
      throw error;
    }

    const data = await response.json();
    const explanation = data?.choices?.[0]?.message?.content?.trim();
    if (!explanation) {
      const error = new Error("Groq API returned an empty explanation");
      error.status = 502;
      throw error;
    }

    return explanation;
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }

    const wrappedError = new Error("Failed to call Groq API");
    wrappedError.status = 502;
    throw wrappedError;
  }
}

async function generateWhatIfExplanationFromGroq(simulation, parameterChanges) {
  const GROQ_API_KEY = envConfig.GROQ_API_KEY;
  if (!GROQ_API_KEY) {
    const error = new Error("GROQ_API_KEY is not configured on the backend");
    error.status = 503;
    throw error;
  }

  const prompt = `You are an AI health assistant helping diabetic patients interpret a what-if simulation.

ML model output:
- Predicted glucose before: ${simulation.before.glucose}
- Predicted glucose after: ${simulation.after.glucose}
- Risk before: ${simulation.before.risk_level} (${simulation.before.risk_score})
- Risk after: ${simulation.after.risk_level} (${simulation.after.risk_score})
- Delta glucose: ${simulation.delta.glucose_change}
- Delta risk score: ${simulation.delta.risk_change}
- User parameter changes: ${JSON.stringify(parameterChanges)}

Instructions:
1. Explain why this change happened based on insulin, carbs, trend, meal gap, and activity.
2. Suggest practical and safe actions.
3. Include safe zones for glucose and mention when to monitor sooner.
4. Keep it medically cautious, no diagnosis.
5. Keep under 150 words.

Return only the explanation text.`;

  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${GROQ_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "llama-3.1-8b-instant",
      messages: [
        {
          role: "system",
          content:
            "You are a clinical assistant explaining ML what-if glucose simulations in clear, concise, safe language.",
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      max_tokens: 220,
      temperature: 0.2,
    }),
  });

  if (!response.ok) {
    const errorPayload = await response.json().catch(() => null);
    const providerMessage = errorPayload?.error?.message;
    const error = new Error(
      `Groq API request failed (${response.status})${providerMessage ? `: ${providerMessage}` : ""}`
    );
    error.status = 502;
    throw error;
  }

  const data = await response.json();
  const explanation = data?.choices?.[0]?.message?.content?.trim();
  if (!explanation) {
    const error = new Error("Groq API returned an empty what-if explanation");
    error.status = 502;
    throw error;
  }

  return explanation;
}

const mlPredictionSchema = z.object({
  glucose: z.number().min(20).max(500),
  insulin: z.number().min(0).max(100),
  carbs: z.number().min(0).max(300),
  glucose_trend: z.number().min(-50).max(50),
  meal_gap: z.number().min(0).max(24),
  insulin_gap: z.number().min(0).max(24),
  activity_level: z.number().min(0).max(5),
});

const whatIfSimulationSchema = z.object({
  userState: mlPredictionSchema,
  parameterChanges: z.record(z.number()).default({}),
});

const insightSchema = z.object({
  glucose: z.number().optional(),
  riskScore: z.number().min(0).max(15),
  riskLevel: z.enum(["LOW", "MEDIUM", "HIGH"]),
  confidence: z.number().min(0).max(100),
  factors: z
    .object({
      glucose_factor: z.number().default(0),
      insulin_factor: z.number().default(0),
      meal_gap_factor: z.number().default(0),
      activity_factor: z.number().default(0),
      trend_factor: z.number().default(0),
      time_factor: z.number().default(0),
    })
    .strict()
    .optional(),
  mlContext: z
    .object({
      predicted_glucose_before: z.number().optional(),
      predicted_glucose_after: z.number().optional(),
      risk_before: z.string().optional(),
      risk_after: z.string().optional(),
    })
    .strict()
    .optional(),
});

router.post("/explain", insightsExplainPostLimiter, async (req, res, next) => {
  try {
    const parsed = insightSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid insight request",
        details: parsed.error.flatten(),
      });
    }

    const input = parsed.data;

    const explanation = await generateExplanationFromGroq(input);

    return res.status(200).json({ explanation });
  } catch (error) {
    const status = error?.status || 502;
    const message =
      error instanceof Error
        ? error.message
        : "Failed to generate explanation from Groq";

    return res.status(status).json({
      error: message,
    });
  }
});

router.post("/ml-predict", insightsExplainPostLimiter, async (req, res) => {
  try {
    const parsed = mlPredictionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid ML prediction payload",
        details: parsed.error.flatten(),
      });
    }

    const prediction = await callMlApi("/ml/predict", {
      method: "POST",
      body: parsed.data,
    });

    return res.status(200).json(prediction);
  } catch (error) {
    const status = error?.status || 502;
    const message = error instanceof Error ? error.message : "Failed to call ML prediction service";
    return res.status(status).json({ error: message });
  }
});

router.get("/ml-feature-importance", async (_req, res) => {
  try {
    const data = await callMlApi("/ml/feature-importance");
    return res.status(200).json(data);
  } catch (error) {
    const status = error?.status || 502;
    const message = error instanceof Error ? error.message : "Failed to fetch ML feature importance";
    return res.status(status).json({ error: message });
  }
});

router.post("/what-if-simulation", insightsExplainPostLimiter, async (req, res) => {
  try {
    const parsed = whatIfSimulationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid what-if payload",
        details: parsed.error.flatten(),
      });
    }

    const simulation = await callMlApi("/ml/what-if", {
      method: "POST",
      body: {
        user_state: parsed.data.userState,
        parameter_changes: parsed.data.parameterChanges,
      },
    });

    const explanation = await generateWhatIfExplanationFromGroq(
      simulation,
      parsed.data.parameterChanges
    );

    return res.status(200).json({
      ...simulation,
      explanation,
    });
  } catch (error) {
    const status = error?.status || 502;
    const message =
      error instanceof Error
        ? error.message
        : "Failed to run ML-powered what-if simulation";

    return res.status(status).json({
      error: message,
    });
  }
});

export default router;
