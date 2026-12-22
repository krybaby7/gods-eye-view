import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { createProcessRunner } from '../../common/claude-process.js';
import {
  claudeProcessEnv,
  claudeStatus,
  parseClaudeStructured,
  structuredClaudeArgs,
} from '../../common/claude.js';

/**
 * How the model reader runs Claude: the way the digest does. Claude Code on
 * this machine, signed in to the owner's Claude plan, in restricted mode
 * with no tools, the instructions in a private file, the headlines on
 * standard input and the answer held to a fixed shape. Each call is one
 * Claude run on the plan, so nothing here is called unless the reader is
 * switched on.
 */

/** A round of 100 headlines takes well under a minute; this is the stop. */
export const READER_TIMEOUT_MS = 5 * 60_000;
/**
 * An answer for 100 headlines is about 2,000 tokens. The limit leaves room
 * for the model's own working and stops a run that will not end.
 */
export const READER_MAX_OUTPUT_TOKENS = 16_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;

/** Why a run failed, in plain words for the status. */
const REASONS = Object.freeze({
  SEARCH_AGENT_UNAVAILABLE: 'Claude Code could not be started on this machine.',
  SEARCH_AGENT_FAILED: 'Claude Code did not finish the round.',
  SEARCH_AGENT_TIMEOUT: 'Claude Code took too long and the round was stopped.',
  SEARCH_AGENT_CANCELED: 'The round was stopped.',
  SEARCH_MAP_INVALID: 'Claude Code answered in a form the app could not read.',
});

/**
 * Tokens Claude Code reports beside the two the shared code reads. A system
 * prompt is counted as cache tokens, so without these a round would look
 * smaller than it is.
 */
function cacheTokens(stdout) {
  const measured = (n) => (Number.isFinite(n) && n >= 0 ? n : null);
  try {
    const usage = JSON.parse(stdout)?.usage;
    return {
      cacheWriteTokens: measured(usage?.cache_creation_input_tokens),
      cacheReadTokens: measured(usage?.cache_read_input_tokens),
    };
  } catch {
    return {};
  }
}

/**
 * @param {{
 *   env?: Record<string, string|undefined>,
 *   executable?: string,
 *   executableArgs?: string[],
 *   timeoutMs?: number,
 * }} [options] `executable` and `executableArgs` let a test put a stand-in
 *   in the place of Claude Code.
 */
export function createClaudeGridReader({
  env = process.env,
  executable = 'claude',
  executableArgs = [],
  timeoutMs = READER_TIMEOUT_MS,
} = {}) {
  const run = createProcessRunner({
    executable,
    executableArgs,
    env: {
      ...claudeProcessEnv(env, { useProfileOverride: false }),
      CLAUDE_CODE_MAX_OUTPUT_TOKENS: String(READER_MAX_OUTPUT_TOKENS),
    },
    maxOutputBytes: MAX_OUTPUT_BYTES,
  });
  return {
    /** Whether Claude Code is installed and signed in. Starts no model run. */
    status({ signal } = {}) {
      return claudeStatus(run, { signal, restricted: true });
    },

    /**
     * One Claude run: read the headlines and answer in the fixed shape.
     * @param {{instructions: string, input: string, schema: object, model: string, signal?: AbortSignal}} request
     * @returns {Promise<{json: object, model: ?string, usage: ?object}>}
     */
    async read({ instructions, input, schema, model, signal }) {
      try {
        const stdout = await run(
          async (cwd) => {
            const systemPromptPath = path.join(cwd, 'instructions.txt');
            await writeFile(systemPromptPath, instructions, {
              mode: 0o600,
              flag: 'wx',
            });
            return structuredClaudeArgs({ model, schema, systemPromptPath });
          },
          {
            prompt: input,
            signal,
            timeoutMs,
            privateScratch: true,
            acceptExitFailure: true,
          },
        );
        const result = parseClaudeStructured(stdout);
        return {
          json: result.json,
          model: result.agentModel ?? model,
          usage: result.usage
            ? { ...result.usage, ...cacheTokens(stdout) }
            : null,
        };
      } catch (error) {
        throw Object.assign(new Error('The model reader did not finish.'), {
          code: error?.code,
          reason: REASONS[error?.code] ?? REASONS.SEARCH_AGENT_FAILED,
          ...(error?.usage && { usage: error.usage }),
        });
      }
    },
  };
}
