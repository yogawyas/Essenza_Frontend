const imageBase =
  'https://axoltjflgfycfathqued.supabase.co/storage/v1/object/public/essenza-catalog/v1';

export function catalogImage(path) {
  const objectPath = path.split('/').map(encodeURIComponent).join('/');
  return { uri: imageBase + '/' + objectPath };
}
