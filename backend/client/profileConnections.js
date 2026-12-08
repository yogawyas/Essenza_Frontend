import { getSupabase } from './supabase';

async function profileRequest(method, args) {
  const { data, error } = await getSupabase().rpc(method, args);
  if (error || data == null) {
    throw new Error('Profile information is unavailable.');
  }
  return data;
}

export function getFollowSummary(userId) {
  return profileRequest('get_essenza_follow_summary', { p_user_id: userId });
}

export function setFollow(userId, following) {
  return profileRequest('set_essenza_follow', {
    p_user_id: userId,
    p_follow: following,
  });
}

export const CONNECTION_PAGE_SIZE = 25;

export function listConnections(userId, section, offset) {
  return profileRequest('list_essenza_connections', {
    p_user_id: userId,
    p_followers: section === 'followers',
    p_offset: offset,
  });
}
