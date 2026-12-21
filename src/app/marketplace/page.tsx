'use client';

import MarketplaceSettings from '@/components/marketplace/MarketplaceSettings';

export default function MarketplaceSettingsPage() {
  return (
    <div className="space-y-4">
      <a href="/" className="text-sm text-blue-600 underline">
        반품 관리로 돌아가기
      </a>
      <MarketplaceSettings />
    </div>
  );
}
