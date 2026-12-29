'use client';

import { useState } from 'react';
import { validateBackup, type BackupFile } from '@/lib/data/backup';
import { previewMerge } from '@/lib/data/migrationCompare';

export function MigrationPrepPanel() {
  const [leftName, setLeftName] = useState('');
  const [rightName, setRightName] = useState('');
  const [left, setLeft] = useState<BackupFile | null>(null);
  const [right, setRight] = useState<BackupFile | null>(null);
  const [message, setMessage] = useState('');

  const readFile = async (file: File, side: 'left' | 'right') => {
    try {
      const parsed = JSON.parse(await file.text());
      const checked = validateBackup(parsed);
      if (!checked.ok) {
        setMessage(checked.error);
        return;
      }
      if (side === 'left') {
        setLeft(checked.backup);
        setLeftName(file.name);
      } else {
        setRight(checked.backup);
        setRightName(file.name);
      }
      setMessage(`${file.name} 검증 완료: 입고전 ${checked.backup.counts.pendingReturns}건, 입고완료 ${checked.backup.counts.completedReturns}건, 상품 ${checked.backup.counts.products}건, 스마트스토어 ${checked.backup.counts.smartStoreProducts}건`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '백업 파일을 읽지 못했습니다.');
    }
  };

  const preview = left && right ? previewMerge(left, right) : null;

  return (
    <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-800">PC 백업 비교</h2>
      <p className="mt-1 text-xs text-slate-500">
        여러 PC 백업을 비교만 합니다. 자동 병합이나 중앙 DB 이전은 하지 않습니다.
      </p>
      <div className="mt-3 grid gap-2 md:grid-cols-2">
        <label className="text-xs text-slate-600">
          기준 백업 {leftName && `(${leftName})`}
          <input
            type="file"
            accept=".json"
            className="mt-1 block w-full text-xs"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void readFile(file, 'left');
            }}
          />
        </label>
        <label className="text-xs text-slate-600">
          비교 백업 {rightName && `(${rightName})`}
          <input
            type="file"
            accept=".json"
            className="mt-1 block w-full text-xs"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void readFile(file, 'right');
            }}
          />
        </label>
      </div>
      {message && <p className="mt-2 text-xs text-slate-700">{message}</p>}
      {preview && (
        <div className="mt-3 text-xs text-slate-700">
          <p>동일 {preview.exactCount}건, 검수 필요 {preview.reviewCount}건</p>
          <ul className="mt-2 max-h-40 space-y-1 overflow-auto">
            {preview.comparison.filter((item) => item.kind !== 'exact').slice(0, 30).map((item) => (
              <li key={`${item.kind}-${item.key}`}>{item.note} · {item.left?.customerName || ''} {item.left?.orderNumber || ''}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
