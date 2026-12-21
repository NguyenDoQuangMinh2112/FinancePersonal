import { TransientLlmError } from './llm-errors';
import { llmInterpretResponseSchema, toInterpretResult, type InterpretResult } from './types';

export const GEMINI_MODEL = 'gemini-2.5-flash';

/** Calls Google's Gemini generateContent endpoint in JSON mode. Throws on any failure. */
export async function callGemini(
  apiKey: string,
  prompt: string,
  signal: AbortSignal,
): Promise<InterpretResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;
  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
    }),
  });

  if (!response.ok) {
    const message = `Gemini request failed with status ${response.status}`;
    if (response.status === 429 || response.status >= 500) throw new TransientLlmError(message);
    throw new Error(message);
  }

  const body = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini response had no content parts');

  const parsed = llmInterpretResponseSchema.parse(JSON.parse(text));
  return toInterpretResult(parsed);
}
