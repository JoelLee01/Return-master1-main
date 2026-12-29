export function getSupabaseConfig(): { url: string; anonKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || '';
  if (!url || !anonKey) return null;
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function isProductionBuild(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function getAdminAuthEmail(): string {
  return process.env.NEXT_PUBLIC_SUPABASE_ADMIN_EMAIL?.trim() || '';
}
