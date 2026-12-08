const aliases = new Map([
  ['segar', 'fresh'],
  ['bunga', 'floral'],
  ['manis', 'sweet'],
  ['kayu', 'woody'],
  ['jeruk', 'citrus'],
  ['rempah', 'spicy'],
  ['vanili', 'vanilla'],
  ['mawar', 'rose'],
  ['melati', 'jasmine'],
  ['nilam', 'patchouli'],
  ['malam', 'evening'],
  ['kerja', 'work'],
  ['kuliah', 'college'],
  ['santai', 'casual'],
]);

const stopWords = new Set([
  'a',
  'an',
  'the',
  'and',
  'for',
  'with',
  'like',
  'yang',
  'dan',
  'dengan',
  'untuk',
  'buat',
  'seperti',
  'parfum',
  'perfume',
  'fragrance',
  'wangi',
  'aroma',
  'scent',
  'something',
  'that',
  'is',
  'i',
  'want',
  'looking',
  'smell',
  'smells',
]);

function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
}

function words(text) {
  return normalize(text).match(/[\p{L}\p{N}]+/gu) || [];
}

export function buildSearchCatalog(catalog) {
  return catalog.map(fragrance => {
    const {
      id,
      name,
      brand,
      concentration,
      description,
      embeddingDescription,
      accords,
      notes,
      occasions,
    } = fragrance;
    const noteNames = Object.values(notes || {})
      .flat()
      .map(note => note.name);
    const occasionNames = (occasions || []).map(
      occasion => aliases.get(normalize(occasion)) || occasion,
    );
    const fields = [
      name,
      brand,
      concentration,
      ...accords,
      ...noteNames,
      ...occasionNames,
      description,
      embeddingDescription,
    ];
    const keywordText = fields.filter(Boolean).join(' ');
    return {
      id,
      fragrance,
      identity: [name, brand, [brand, name].join(' ')].map(normalize),
      keywordText: normalize(keywordText),
      vocabulary: new Set(words(keywordText)),
      passage: [
        [brand, name, concentration].filter(Boolean).join(' '),
        accords.length && 'Accords: ' + accords.join(', '),
        noteNames.length && 'Notes: ' + noteNames.join(', '),
        occasionNames.length && 'Occasions: ' + occasionNames.join(', '),
        embeddingDescription ?? description,
      ]
        .filter(Boolean)
        .join('. '),
    };
  });
}

export function getKeywordMatches(catalog, query, accord) {
  const normalized = normalize(query);
  const terms = words(query.replace(/['’]s\b/gi, ''))
    .filter(term => !stopWords.has(term))
    .map(term => aliases.get(term) || term);

  return catalog
    .filter(({ fragrance }) => !accord || fragrance.accords.includes(accord))
    .map(entry => {
      let priority = 0;
      if (!normalized) {
        priority = 1;
      } else if (entry.identity.includes(normalized)) {
        priority = 3;
      } else if (entry.keywordText.includes(normalized)) {
        priority = 2;
      } else if (
        terms.length > 0 &&
        terms.every(term => entry.vocabulary.has(term))
      ) {
        priority = 1;
      }
      return { ...entry, priority };
    });
}

export function rankFragrances(candidates, scores, threshold = 0.3) {
  return candidates
    .map(({ id, fragrance, priority }) => ({
      fragrance,
      priority,
      similarity: scores?.get(id),
    }))
    .filter(
      ({ priority, similarity }) => priority > 0 || similarity >= threshold,
    )
    .sort(
      (a, b) =>
        b.priority - a.priority || (b.similarity ?? -1) - (a.similarity ?? -1),
    )
    .slice(0, scores ? 20 : undefined);
}
