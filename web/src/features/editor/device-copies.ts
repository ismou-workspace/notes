/*
 * What this device keeps of notes opened here: one IndexedDB database a note and account.
 */

export const storePrefix = (accountId: string) => `ismou-notes/${accountId}/`;

/** Deletes the copy of one note; a page holding it keeps it until it closes. */
export function forgetCopy(accountId: string, { ownerId, id }: { ownerId: string; id: string }) {
  if (typeof indexedDB !== 'undefined') {
    indexedDB.deleteDatabase(`${storePrefix(accountId)}${ownerId}/${id}`);
  }
}

/** Deletes every copy of the account's notes. */
export async function forgetAllCopies(accountId: string) {
  if (typeof indexedDB === 'undefined' || !indexedDB.databases) return;
  for (const { name } of await indexedDB.databases()) {
    if (name?.startsWith(storePrefix(accountId))) indexedDB.deleteDatabase(name);
  }
}
