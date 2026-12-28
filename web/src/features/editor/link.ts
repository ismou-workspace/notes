import { isAllowedLink } from '@ismou-workspace/notes-contracts/editor';

export type LinkAddress = { url: string } | { error: 'badProtocol' | 'incomplete' };

/** An address as typed, with `https://` when it has no scheme. */
export function linkAddress(typed: string): LinkAddress {
  const text = typed.trim();
  const scheme = /^([a-z][a-z0-9+.-]*):(?!\d)/i.exec(text)?.[1];
  const url = scheme ? text : `https://${text}`;
  if (scheme && !isAllowedLink(url)) {
    return { error: URL.canParse(url) ? 'badProtocol' : 'incomplete' };
  }
  if (!URL.canParse(url)) return { error: 'incomplete' };
  const { protocol, hostname, pathname } = new URL(url);
  const whole =
    protocol === 'mailto:' ? /^[^@\s]+@[^@\s]+$/.test(pathname) : /\.|^localhost$/.test(hostname);
  return whole ? { url } : { error: 'incomplete' };
}
