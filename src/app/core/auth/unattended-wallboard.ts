export const UNATTENDED_WALLBOARD_PATH = '/wallboard';

export function isUnattendedWallboard(url: string): boolean {
  return /^\/wallboard\/?(?:[?#]|$)/.test(url);
}
