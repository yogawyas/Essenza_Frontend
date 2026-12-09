import { getSupabase } from './supabase';

async function socialRequest(method, args) {
  const { data, error } = await getSupabase().rpc(method, args);
  if (error || data == null) {
    const failure = new Error(error?.message || 'Scentlist activity is unavailable.');
    failure.code = error?.code;
    throw failure;
  }
  return data;
}

export function getScentlistSocial(ownerId, listId) {
  return socialRequest('get_essenza_scentlist_social', {
    p_owner_id: ownerId,
    p_list_id: listId,
  });
}

export function setScentlistLike(ownerId, listId, liked) {
  return socialRequest('set_essenza_scentlist_like', {
    p_owner_id: ownerId,
    p_list_id: listId,
    p_like: liked,
  });
}

export function getScentlistSaved(ownerId, listId) {
  return socialRequest('get_essenza_scentlist_saved', { p_owner_id: ownerId, p_list_id: listId });
}

export function setScentlistSaved(ownerId, listId, saved) {
  return socialRequest('set_essenza_scentlist_saved', { p_owner_id: ownerId, p_list_id: listId, p_saved: saved });
}

export function listSavedScentlists() {
  return socialRequest('list_essenza_saved_scentlists', {});
}

export function listDeviceNotifications() {
  return socialRequest('list_essenza_device_notifications', {});
}

export function addScentlistComment(ownerId, listId, body) {
  return socialRequest('add_essenza_scentlist_comment', {
    p_owner_id: ownerId,
    p_list_id: listId,
    p_body: body,
  });
}

export function deleteScentlistComment(commentId) {
  return socialRequest('delete_essenza_scentlist_comment', {
    p_comment_id: commentId,
  });
}

export const NOTIFICATION_PAGE_SIZE = 30;

export function listNotifications(offset = 0) {
  return socialRequest('list_essenza_notifications', { p_offset: offset });
}

export function countUnreadNotifications() {
  return socialRequest('count_essenza_unread_notifications', {});
}

export function markNotificationsSeen() {
  return socialRequest('mark_essenza_notifications_seen', {});
}
