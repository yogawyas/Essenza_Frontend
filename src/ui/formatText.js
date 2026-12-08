export function formatCount(count, noun) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}
