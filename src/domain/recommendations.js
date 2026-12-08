import { CATALOG } from './catalog';
import { OCCASION_LABELS, scentLabel } from './models';
import { canonicalNoteId } from './noteArtwork';

const noteCache = new Map();
function noteIds(fragrance) {
  if (!noteCache.has(fragrance.id)) {
    const names = Object.values(fragrance.notes || {})
      .flat()
      .map(note => canonicalNoteId(note.name || note.id || ''));
    noteCache.set(fragrance.id, new Set(names));
  }
  return noteCache.get(fragrance.id);
}

export function matchesScent(fragrance, scent) {
  return fragrance.accords.includes(scent) || noteIds(fragrance).has(scent);
}

export function recommend(state, source, occasion, mood, now = new Date()) {
  const { likes, avoids } = state.profile;
  const owned = new Set(
    state.shelf
      .filter(item => item.status === 'have')
      .map(item => item.fragranceId),
  );
  return CATALOG.filter(
    item =>
      (source === 'owned' ? owned.has(item.id) : !owned.has(item.id)) &&
      !item.accords.some(accord => avoids.includes(accord)) &&
      !avoids.some(scent => noteIds(item).has(scent)),
  )
    .map(fragrance => {
      const matches = fragrance.accords.filter(accord =>
        likes.includes(accord),
      );
      const noteMatches = likes.filter(
        scent => !fragrance.accords.includes(scent) && noteIds(fragrance).has(scent),
      );
      let score = matches.length * 3 + noteMatches.length * 2;
      const reasons = [];
      if (matches.length || noteMatches.length) {
        const names = [
          ...matches,
          ...noteMatches.map(scent => scentLabel(scent).toLowerCase()),
        ];
        reasons.push(`Matches your preference for ${names.join(' and ')} scents.`);
      }
      if (fragrance.occasions.includes(occasion)) {
        score += 2;
        reasons.push(`Fits your plans for ${(OCCASION_LABELS[occasion] ?? occasion).toLowerCase()}.`);
      }
      if (mood && fragrance.accords.includes(mood)) {
        score += 3;
        reasons.push(`Matches the ${mood} scent you chose.`);
      }
      if (state.favorites.includes(fragrance.id)) {
        score += 1;
        reasons.push('One of your favorites.');
      }
      if (source === 'owned') {
        const latest = state.logs
          .filter(log => log.fragranceId === fragrance.id)
          .reduce(
            (timestamp, log) => Math.max(timestamp, Date.parse(log.wornAt)),
            0,
          );
        const days = latest ? (now.getTime() - latest) / 86400000 : Infinity;
        if (days >= 7) {
          score += 1;
          reasons.push(
            latest
              ? 'You have not logged this perfume in the past 7 days.'
              : 'You have not logged this perfume yet.',
          );
        }
        if (days < 1) {
          score -= 2;
        }
      }
      if (!reasons.length) {
        reasons.push(
          'Add scent preferences to personalize your recommendations.',
        );
      }
      return {
        fragrance,
        reasons,
        score,
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score || a.fragrance.id.localeCompare(b.fragrance.id),
    );
}
