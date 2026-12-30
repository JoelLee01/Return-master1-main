export type StaffRole = 'admin' | 'viewer';

export interface StaffProfile {
  userId: string;
  email: string;
  displayName: string | null;
  role: StaffRole;
}

export function canEditData(role: StaffRole | null | undefined): boolean {
  return role === 'admin';
}
