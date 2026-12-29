'use client';

import { ReactNode } from 'react';
import { ReturnProvider } from '@/hooks/useReturnState';
import { AuthProvider } from '@/lib/auth/AuthProvider';
import { AuthGate } from '@/components/AuthGate';

interface ProvidersProps {
  children: ReactNode;
}

export function Providers({ children }: ProvidersProps) {
  return (
    <AuthProvider>
      <ReturnProvider>
        <AuthGate>
          {children}
        </AuthGate>
      </ReturnProvider>
    </AuthProvider>
  );
}
