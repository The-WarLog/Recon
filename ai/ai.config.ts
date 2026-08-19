import { createOpenRouter } from "@openrouter/ai-sdk-provider";

export function getAgentAI() {
  const provider = createOpenRouter({ apiKey: process.env.OPENROUTER });
  const model = "openrouter/free";
  return provider(model);
}
