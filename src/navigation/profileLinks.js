import { Share } from 'react-native';

const prefix = 'com.essenza.app://profile/';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function profileIdFromUrl(url) {
  if (typeof url !== 'string' || !url.startsWith(prefix)) {
    return null;
  }
  const id = url.slice(prefix.length);
  return uuid.test(id) ? id.toLowerCase() : null;
}

export async function shareProfile(name, userId) {
  const link = prefix + userId;
  if (!profileIdFromUrl(link)) {
    throw new Error('Only Essenza accounts can share their profile.');
  }
  const title = name + ' on Essenza';
  await Share.share({ title, message: title + '\n' + link });
}
