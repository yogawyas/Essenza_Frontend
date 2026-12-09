/**
 * PURE SEMANTIC SEARCH - Tanpa hard-coded aliases atau stopwords
 * Mengandalkan 100% pada kemampuan multilingual semantic model
 */

function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').trim();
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
    
    // Buat passage yang rich untuk semantic understanding
    return {
      id,
      fragrance,
      // Identity untuk exact match (tetap perlu untuk UX)
      identity: [name, brand, [brand, name].join(' ')].map(normalize),
      // Passage lengkap untuk semantic embedding
      passage: [
        [brand, name, concentration].filter(Boolean).join(' '),
        accords.length && 'Accords: ' + accords.join(', '),
        noteNames.length && 'Notes: ' + noteNames.join(', '),
        occasions?.length && 'Occasions: ' + occasions.join(', '),
        embeddingDescription ?? description,
      ]
        .filter(Boolean)
        .join('. '),
    };
  });
}

/**
 * PURE SEMANTIC RANKING - Tanpa keyword matching
 */
export function rankFragrances(catalog, scores, query, threshold = 0.25) {
  const normalized = normalize(query);
  
  return catalog
    .map(({ id, fragrance, identity }) => {
      const score = scores?.get(id) ?? 0;
      
      // Priority hanya untuk EXACT name/brand match (UX improvement)
      // Ini bukan keyword matching, tapi exact match untuk user experience
      let priority = 0;
      if (normalized && identity.includes(normalized)) {
        priority = 1; // User mencari nama spesifik
      }
      
      return {
        fragrance,
        priority,
        similarity: score,
      };
    })
    // Filter berdasarkan threshold semantic score
    .filter(({ priority, similarity }) => priority > 0 || similarity >= threshold)
    // Sort: Exact match dulu, lalu semantic similarity
    .sort((a, b) => {
      if (a.priority !== b.priority) {
        return b.priority - a.priority;
      }
      return b.similarity - a.similarity;
    })
    // Top 20 results
    .slice(0, 20);
}

/**
 * ACCORD FILTER - Applied di level scoring
 */
export function filterByAccord(catalog, accord) {
  if (!accord) return catalog;
  return catalog.filter(({ fragrance }) => 
    fragrance.accords.includes(accord)
  );
}
