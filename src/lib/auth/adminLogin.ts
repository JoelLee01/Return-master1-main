export const ADMIN_LOGIN_ID = 'ADMIN';

export function resolveAdminAuthEmail(loginId: string, configuredEmail: string): string | null {
  if (loginId.trim().toUpperCase() !== ADMIN_LOGIN_ID) return null;
  const email = configuredEmail.trim();
  return email || null;
}
