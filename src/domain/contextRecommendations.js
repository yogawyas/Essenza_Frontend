import { fragranceById } from './catalog';
import { scentLabel } from './models';
import { matchesScent, recommend } from './recommendations';

const heat = {
  accords: ['fresh', 'citrus', 'green'],
  reason: 'Light, fresh scents for warm or humid weather.',
};
const cool = {
  accords: ['woody', 'spicy', 'sweet'],
  reason: 'Warm woods and spices for cooler weather.',
};
const rain = {
  accords: ['green', 'woody', 'fresh'],
  reason: 'Green and woody scents for a rainy day.',
};
const mild = {
  accords: ['floral', 'green', 'fresh'],
  reason: 'Soft florals and fresh greens for mild weather.',
};

export function weatherProfile({ temperature, humidity, code }) {
  if (temperature >= 29 || (temperature >= 26 && humidity >= 75)) return heat;
  if (temperature <= 19) return cool;
  if (code >= 51) return rain;
  return mild;
}

export function weatherPicks(state, profile, semanticScores) {
  const matching = source =>
    recommend(state, source, null, null)
      .filter(({ fragrance }) =>
        profile.accords.some(accord => fragrance.accords.includes(accord)),
      )
      .map(entry => {
        const id = entry.fragrance.id;
        const matches = profile.accords.filter(accord => entry.fragrance.accords.includes(accord));
        return {
          ...entry,
          score: entry.score + matches.length * 3 + (semanticScores?.get(id) ?? 0) * 10,
          fromShelf: source === 'owned',
        };
      });
  return [...matching('owned'), ...matching('discovery')]
    .sort((a, b) => Number(b.fromShelf) - Number(a.fromShelf) || b.score - a.score)
    .slice(0, 3);
}

export function shelfTaste(state) {
  const { likes, avoids } = state.profile;
  if (likes.length) return likes.filter(scent => !avoids.includes(scent));
  const likedPerfumes = [
    ...state.favorites,
    ...state.shelf.filter(item => item.status === 'have').map(item => item.fragranceId),
  ].slice(0, 8);
  return [...new Set(likedPerfumes.flatMap(id => fragranceById(id)?.accords ?? []))]
    .filter(scent => !avoids.includes(scent))
    .slice(0, 6);
}

export function shelfQuery(taste) {
  return taste.length ? 'Perfumes with ' + taste.map(scentLabel).join(', ') + ' scent notes' : '';
}

export function rankScentlists(lists, taste, avoids, semanticScores) {
  return lists.flatMap(list => {
    const perfumes = list.items.map(item => fragranceById(item.fragranceId)).filter(Boolean);
    if (perfumes.some(perfume => avoids.some(scent => matchesScent(perfume, scent)))) return [];
    const score = perfumes.reduce((sum, perfume) =>
      sum + taste.filter(scent => matchesScent(perfume, scent)).length +
      (semanticScores?.get(perfume.id) ?? 0) * 5,
    0);
    return [{ list, score: score / Math.max(perfumes.length, 1) }];
  }).sort((a, b) => b.score - a.score).map(entry => entry.list);
}

