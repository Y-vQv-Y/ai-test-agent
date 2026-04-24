// src/utils/ai-client.js
// Thin wrapper around Anthropic SDK with retry, token tracking, structured output

import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config/index.js';
import { createLogger } from './logger.js';

const log = createLogger('AIClient');
const client = new Anthropic(); // API key from environment

let totalTokensUsed = 0;

/**
 * Call Claude with a system + user prompt, return text.
 * @param {string} system
 * @param {string} userPrompt
 * @param {object} opts  - { maxTokens, jsonMode, retries }
 * @returns {Promise<string>}
 */
export async function callAI(system, userPrompt, opts = {}) {
  const maxTokens = opts.maxTokens || config.ai.maxTokens;
  const retries = opts.retries ?? 2;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      log.debug('Calling AI', { attempt, promptLen: userPrompt.length });

      const resp = await client.messages.create({
        model: config.ai.model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: userPrompt }],
      });

      const usage = resp.usage;
      totalTokensUsed += (usage?.input_tokens || 0) + (usage?.output_tokens || 0);
      log.debug('AI response received', { tokens: usage, totalTokensUsed });

      const text = resp.content.filter(b => b.type === 'text').map(b => b.text).join('');

      if (opts.jsonMode) {
        return parseJSON(text);
      }
      return text;

    } catch (err) {
      log.warn(`AI call failed (attempt ${attempt + 1})`, { error: err.message });
      if (attempt === retries) throw err;
      await sleep(1000 * (attempt + 1));
    }
  }
}

/**
 * Parse JSON from AI response, stripping markdown fences.
 */
function parseJSON(text) {
  const clean = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  try {
    return JSON.parse(clean);
  } catch (e) {
    // Try to extract JSON object/array
    const match = clean.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (match) return JSON.parse(match[1]);
    throw new Error(`Failed to parse JSON from AI: ${clean.slice(0, 200)}`);
  }
}

export function getTotalTokensUsed() { return totalTokensUsed; }

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

export default { callAI, getTotalTokensUsed };
