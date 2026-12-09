const mockRpc = jest.fn();
jest.mock('../backend/client/supabase', () => ({ getSupabase: () => ({ rpc: mockRpc }) }));

const {
  addScentlistComment,
  deleteScentlistComment,
  getScentlistSocial,
  listNotifications,
  setScentlistLike,
} = require('../backend/client/scentlistSocial');
const { describeNotification } = require('../src/screens/NotificationsScreen');
const { timeAgo } = require('../src/ui/ScentlistComments');

beforeEach(() => mockRpc.mockReset());

test('scentlist activity calls the Supabase functions with the list address', async () => {
  mockRpc.mockResolvedValue({ data: { likes: 1 }, error: null });
  await getScentlistSocial('owner', 'list-1');
  await setScentlistLike('owner', 'list-1', true);
  await addScentlistComment('owner', 'list-1', 'Nice');
  await deleteScentlistComment('comment-1');
  await listNotifications(30);
  expect(mockRpc.mock.calls).toEqual([
    ['get_essenza_scentlist_social', { p_owner_id: 'owner', p_list_id: 'list-1' }],
    ['set_essenza_scentlist_like', { p_owner_id: 'owner', p_list_id: 'list-1', p_like: true }],
    ['add_essenza_scentlist_comment', { p_owner_id: 'owner', p_list_id: 'list-1', p_body: 'Nice' }],
    ['delete_essenza_scentlist_comment', { p_comment_id: 'comment-1' }],
    ['list_essenza_notifications', { p_offset: 30 }],
  ]);
});

test('a Supabase error keeps its code so rate limits can be explained', async () => {
  mockRpc.mockResolvedValue({ data: null, error: { code: '54000', message: 'Too many comments.' } });
  await expect(addScentlistComment('owner', 'list-1', 'Hi')).rejects.toMatchObject({
    code: '54000',
    message: 'Too many comments.',
  });
});

test('notifications describe follows, likes and comments', () => {
  expect(describeNotification({ kind: 'follow' })).toBe('started following you');
  expect(describeNotification({ kind: 'like', listTitle: 'Holiday' })).toBe('liked “Holiday”');
  expect(describeNotification({ kind: 'comment', listTitle: null })).toBe('commented on your scentlist');
});

test('relative times stay short', () => {
  const now = Date.parse('2026-12-09T12:00:00Z');
  expect(timeAgo('2026-12-09T11:59:30Z', now)).toBe('just now');
  expect(timeAgo('2026-12-09T11:15:00Z', now)).toBe('45m');
  expect(timeAgo('2026-12-09T07:00:00Z', now)).toBe('5h');
  expect(timeAgo('2026-12-07T12:00:00Z', now)).toBe('2d');
});
