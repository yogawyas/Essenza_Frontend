import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { fromByteArray, toByteArray } from 'base64-js';
import { EMBEDDING_SIZE } from './encoder';

const CACHE_KEY = '@essenza/semantic-index/v1';
const PROGRESS_INTERVAL = 10;
const yieldToUI = () => new Promise(resolve => setTimeout(resolve, 0));

function writeVector(matrix, offset, embedding) {
  const scale = 127 / Math.max(...embedding.map(Math.abs));
  for (let i = 0; i < EMBEDDING_SIZE; i += 1) {
    matrix[offset + i] = Math.round(embedding[i] * scale);
  }
}

export function scoreCatalog(catalog, matrix, query, accord) {
  const scores = new Map();
  catalog.forEach(({ id, fragrance }, index) => {
    if (accord && !fragrance.accords.includes(accord)) {
      return;
    }
    let dot = 0;
    let normSquared = 0;
    const offset = index * EMBEDDING_SIZE;
    for (let i = 0; i < EMBEDDING_SIZE; i += 1) {
      const value = matrix[offset + i];
      dot += value * query[i];
      normSquared += value * value;
    }
    if (normSquared > 0) {
      scores.set(id, Math.max(-1, Math.min(1, dot / Math.sqrt(normSquared))));
    }
  });
  return scores;
}

export async function prepareIndex({
  catalog,
  encode,
  modelVersion,
  bundledIndex,
  storage,
  report,
}) {
  const byteLength = catalog.length * EMBEDDING_SIZE;
  if (typeof TextEncoder === 'undefined') {
    require('fast-text-encoding');
  }
  const catalogDigest = bytesToHex(
    sha256(
      utf8ToBytes(
        JSON.stringify(catalog.map(({ id, passage }) => [id, passage])),
      ),
    ),
  );
  const version = modelVersion + ':' + catalogDigest;

  if (bundledIndex?.catalogDigest === catalogDigest) {
    const bundledVectors = readVectors(bundledIndex.vectors, byteLength);
    if (bundledVectors) {
      return bundledVectors;
    }
  }

  try {
    const cached = JSON.parse(await storage.getItem(CACHE_KEY));
    if (cached?.version === version) {
      const cachedVectors = readVectors(cached.vectors, byteLength);
      if (cachedVectors) {
        return cachedVectors;
      }
    }
  } catch {
    // An unavailable or malformed cache can be regenerated from the local catalog.
  }

  const vectors = new Int8Array(byteLength);
  for (const [index, { passage }] of catalog.entries()) {
    const embedding = await encode(passage, 'passage');
    writeVector(vectors, index * EMBEDDING_SIZE, embedding);
    const completed = index + 1;
    if (completed % PROGRESS_INTERVAL === 0 || completed === catalog.length) {
      report(completed, catalog.length);
      await yieldToUI();
    }
  }

  try {
    await storage.setItem(
      CACHE_KEY,
      JSON.stringify({
        version,
        vectors: fromByteArray(new Uint8Array(vectors.buffer)),
      }),
    );
  } catch {
    // Search can use the in-memory index if storage is full.
  }
  return vectors;
}

function readVectors(encoded, byteLength) {
  if (
    typeof encoded !== 'string' ||
    encoded.length !== 4 * Math.ceil(byteLength / 3)
  ) {
    return null;
  }
  try {
    const bytes = toByteArray(encoded);
    return bytes.byteLength === byteLength ? new Int8Array(bytes.buffer) : null;
  } catch {
    return null;
  }
}
