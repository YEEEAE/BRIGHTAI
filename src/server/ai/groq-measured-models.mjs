// GENERATED from groq-measured-models.json (probe evidence in Audit/R12.6.1).
export const MEASURED_GROQ_DATA = Object.freeze({
  "contract": "aigas-groq-measured-models-v1",
  "source": "Account probe recorded in Audit/R12.6.1/raw/groq-probe.json (GET /openai/v1/models on 2026-12-16).",
  "note": "Selection of the active model is env.GROQ_MODEL only. This file records measured bounds/pricing for already-observed models so the gateway can enforce fail-closed bounds; it is never a default or fallback model.",
  "models": [
    {
      "providerModel": "qwen/qwen3.8-27b",
      "label": "Qwen3.8 27B · Groq",
      "region": "groq-eu-fra-observed (retention: us-gcp)",
      "contextWindow": 131072,
      "maxCompletionTokens": 16384,
      "supportedFeatures": [
        "tools",
        "json_mode",
        "reasoning"
      ],
      "promptUsdPerToken": 8e-7,
      "completionUsdPerToken": 0.000004,
      "maxRequestTokens": 16384,
      "maxOutputTokens": 768,
      "inputOverheadTokens": 512,
      "maxInputBytes": 16384,
      "timeoutMs": 30000
    }
  ]
});
