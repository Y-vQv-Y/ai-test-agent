// src/agent/rag.js
// Retrieval-Augmented Generation: ingest and retrieve spec/API/PRD context

import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync } from 'fs';
import { resolve, extname, basename } from 'path';
import yaml from 'yaml';
import { createLogger } from '../utils/logger.js';
import { callAI } from '../utils/ai-client.js';
import { config } from '../config/index.js';

const log = createLogger('RAG');

// In-memory vector store (chunk -> embedding-like keyword index)
// For production: replace with a real vector DB (pgvector, Chroma, etc.)
let chunkStore = [];

/**
 * Ingest a directory of spec files (OpenAPI YAML, markdown PRD, JSON schema).
 */
export async function ingestSpecs(specDir = config.paths.specs) {
  if (!existsSync(specDir)) {
    log.warn('Spec directory not found, creating empty', { specDir });
    mkdirSync(specDir, { recursive: true });
    return [];
  }

  const files = readdirSync(specDir).filter(f =>
    ['.yaml', '.yml', '.json', '.md', '.txt'].includes(extname(f))
  );

  log.info(`Ingesting ${files.length} spec files`, { specDir });
  chunkStore = [];

  for (const file of files) {
    const fullPath = resolve(specDir, file);
    const raw = readFileSync(fullPath, 'utf8');
    const chunks = chunkFile(file, raw);
    chunkStore.push(...chunks);
    log.debug(`Ingested ${chunks.length} chunks from ${file}`);
  }

  log.info(`RAG store ready: ${chunkStore.length} chunks total`);
  return chunkStore;
}

/**
 * Retrieve top-k relevant chunks for a query.
 */
export function retrieve(query, topK = 5) {
  if (chunkStore.length === 0) {
    log.warn('RAG store is empty - no specs loaded');
    return [];
  }

  const queryWords = tokenize(query);

  const scored = chunkStore.map(chunk => ({
    chunk,
    score: scoreChunk(chunk, queryWords),
  }));

  scored.sort((a, b) => b.score - a.score);
  const results = scored.slice(0, topK).filter(r => r.score > 0).map(r => r.chunk);
  log.debug(`RAG retrieved ${results.length} chunks for query`, { query: query.slice(0, 50) });
  return results;
}

/**
 * Build a context string from retrieved chunks for AI prompt injection.
 */
export function buildContext(query, topK = 8) {
  const chunks = retrieve(query, topK);
  if (chunks.length === 0) return '(No relevant spec context found)';

  return chunks.map(c =>
    `### [${c.source}] ${c.section}\n${c.content}`
  ).join('\n\n---\n\n');
}

/**
 * Ingest a raw spec string (for runtime ingestion from URL/upload).
 */
export function ingestRaw(name, content, type = 'text') {
  const chunks = chunkFile(name, content);
  chunkStore.push(...chunks);
  log.info(`Ingested raw spec "${name}": ${chunks.length} chunks`);
  return chunks;
}

// ─── Internal helpers ──────────────────────────────────────────────────────────

function chunkFile(filename, raw) {
  const ext = extname(filename).toLowerCase();

  if (ext === '.yaml' || ext === '.yml') {
    return chunkOpenAPI(filename, raw);
  } else if (ext === '.json') {
    return chunkJSON(filename, raw);
  } else {
    return chunkMarkdown(filename, raw);
  }
}

function chunkOpenAPI(source, raw) {
  const chunks = [];
  try {
    const spec = yaml.parse(raw);
    const paths = spec.paths || {};

    for (const [path, methods] of Object.entries(paths)) {
      for (const [method, op] of Object.entries(methods)) {
        if (typeof op !== 'object') continue;
        const content = JSON.stringify({
          path, method: method.toUpperCase(),
          summary: op.summary,
          description: op.description,
          parameters: op.parameters,
          requestBody: op.requestBody,
          responses: op.responses,
          tags: op.tags,
        }, null, 2);

        chunks.push({
          source,
          section: `${method.toUpperCase()} ${path}`,
          content,
          type: 'api_endpoint',
          keywords: tokenize(`${path} ${method} ${op.summary || ''} ${op.description || ''}`),
        });
      }
    }

    // Also ingest schemas
    const schemas = spec.components?.schemas || spec.definitions || {};
    for (const [name, schema] of Object.entries(schemas)) {
      chunks.push({
        source,
        section: `Schema: ${name}`,
        content: JSON.stringify(schema, null, 2),
        type: 'schema',
        keywords: tokenize(name + ' ' + JSON.stringify(schema)),
      });
    }

  } catch (e) {
    log.warn(`Failed to parse OpenAPI YAML ${source}`, { error: e.message });
    chunks.push(...chunkMarkdown(source, raw));
  }
  return chunks;
}

function chunkJSON(source, raw) {
  try {
    const obj = JSON.parse(raw);
    return [{
      source, section: 'root', content: JSON.stringify(obj, null, 2),
      type: 'json', keywords: tokenize(JSON.stringify(obj)),
    }];
  } catch {
    return chunkMarkdown(source, raw);
  }
}

function chunkMarkdown(source, raw) {
  // Split on H2/H3 headers
  const sections = raw.split(/\n(?=#{1,3} )/);
  return sections.filter(s => s.trim().length > 20).map(section => {
    const firstLine = section.split('\n')[0].replace(/^#+\s*/, '');
    return {
      source,
      section: firstLine || 'content',
      content: section.trim().slice(0, 2000),
      type: 'doc',
      keywords: tokenize(section),
    };
  });
}

function tokenize(text) {
  return text.toLowerCase()
    .replace(/[^a-z0-9\s_-]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2);
}

function scoreChunk(chunk, queryWords) {
  let score = 0;
  for (const word of queryWords) {
    if (chunk.keywords.includes(word)) score += 1;
    if (chunk.section.toLowerCase().includes(word)) score += 2;
    if (chunk.type === 'api_endpoint' && queryWords.includes(chunk.section.toLowerCase())) score += 3;
  }
  return score;
}

export default { ingestSpecs, retrieve, buildContext, ingestRaw };
