/** Longer than this, some browsers and proxies refuse an address. */
export const ADDRESS_MAX = 8000;

const mailto = (subject: string, body?: string) =>
  `mailto:?subject=${encodeURIComponent(subject)}${
    body === undefined ? '' : `&body=${encodeURIComponent(body)}`
  }`;

/**
 * The core's page opening the message. `copy`: the text doesn't fit in an address, so the
 * message holds its subject only and the text is to be copied.
 */
export function emailAddress(
  coreUrl: string,
  subject: string,
  body: string,
): { url: string; copy: boolean } {
  const open = (address: string) => {
    const url = new URL('open', coreUrl);
    url.searchParams.set('url', address);
    return url.href;
  };
  const whole = open(mailto(subject, body));
  return whole.length <= ADDRESS_MAX
    ? { url: whole, copy: false }
    : { url: open(mailto(subject)), copy: true };
}
