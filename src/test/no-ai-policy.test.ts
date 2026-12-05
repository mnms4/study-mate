import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '@/i18n/en';
import { ar } from '@/i18n/ar';

/**
 * Permanent product policy: Study Mate has no AI of any kind and stays
 * local-only. These guards fail if an AI SDK, AI API usage or a network call is
 * ever introduced into the application code.
 */
// Vitest runs with the project root as its working directory.
const projectRoot = process.cwd();
const sourceRoot = join(projectRoot, 'src');

const AI_PACKAGE =
  /openai|anthropic|ollama|webllm|@xenova\/transformers|transformers\.js|langchain|huggingface|cohere|mistral|gemini|@google\/generative-ai/i;
const AI_PROVIDER_REFERENCE =
  /\b(openai|anthropic|ollama|webllm|huggingface|langchain|cohere|mistral|generative-ai)\b/i;
const NETWORK_API = /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/;
const AI_PROMISE = /\bAI[- ](assisted|powered|generated)\b/i;

function sourceFiles(directory: string = sourceRoot): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === 'test' ? [] : sourceFiles(fullPath);
    if (!/\.(ts|tsx)$/.test(entry.name) || /\.test\.(ts|tsx)$/.test(entry.name)) return [];
    return [fullPath];
  });
}

function read(filePath: string): string {
  return readFileSync(filePath, 'utf8');
}

function offenders(pattern: RegExp): string[] {
  return sourceFiles().filter((file) => pattern.test(read(file)));
}

describe('no-AI product policy', () => {
  it('has no AI or LLM packages installed', () => {
    const pkg = JSON.parse(read(join(projectRoot, 'package.json'))) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const packages = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    const matches = packages.filter((name) => AI_PACKAGE.test(name));
    expect(matches, matches.join(', ')).toEqual([]);
  });

  it('does not reference AI providers in application code', () => {
    const matches = offenders(AI_PROVIDER_REFERENCE);
    expect(matches, matches.join(', ')).toEqual([]);
  });

  it('does not make network requests from application code', () => {
    const matches = offenders(NETWORK_API);
    expect(matches, matches.join(', ')).toEqual([]);
  });

  it('never advertises AI-assisted features in either language', () => {
    const promised = [...Object.values(en), ...Object.values(ar)].filter((value) =>
      AI_PROMISE.test(value),
    );
    expect(promised).toEqual([]);
  });

  it('states the no-AI policy in the settings copy', () => {
    expect(en['settings.privacy.body']).toMatch(/no AI features/i);
    expect(ar['settings.privacy.body']).toContain('ميزات ذكاء اصطناعي');
    expect(en['settings.privacy.noAi']).toMatch(/No generative AI/);
  });
});
