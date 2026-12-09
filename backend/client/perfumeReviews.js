import { getSupabase } from './supabase';

async function request(method, args) {
  const { data, error } = await getSupabase().rpc(method, args);
  if (error || !Array.isArray(data)) {
    const failure = new Error(error?.message || 'Reviews are unavailable.');
    failure.code = error?.code;
    throw failure;
  }
  return data;
}

export const listPerfumeReviews = perfumeId =>
  request('list_essenza_perfume_reviews', { p_perfume_id: perfumeId });
export const addPerfumeReview = (perfumeId, body, rating) =>
  request('add_essenza_perfume_review', { p_perfume_id: perfumeId, p_body: body, p_rating: rating });
export const deletePerfumeReview = id =>
  request('delete_essenza_perfume_review', { p_review_id: id });
