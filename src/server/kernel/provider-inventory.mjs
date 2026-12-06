// Provider inventory for the account settings page.
//
// Better Auth lists every sign-in method linked to the current user. The raw
// records also carry provider tokens and external account identifiers; the
// browser only needs to know which methods exist so it can stop showing a
// password form to an account that never had a local password.
const PROVIDER = /^[a-z0-9_-]{1,32}$/i;
const MAX_ACCOUNTS = 20;

export function providerInventory(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_ACCOUNTS) return null;
  const rows = raw.flatMap(account => {
    const providerId = typeof account?.providerId === 'string' ? account.providerId : '';
    const createdAt = typeof account?.createdAt === 'string' && !Number.isNaN(Date.parse(account.createdAt))
      ? account.createdAt
      : '';
    return PROVIDER.test(providerId) && createdAt ? [{ providerId, createdAt }] : [];
  });
  return rows.length ? rows : null;
}
