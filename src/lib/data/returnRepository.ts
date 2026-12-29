import type { ProductInfo, ReturnItem, ReturnState, SmartStoreProductInfo } from '@/types/returns';
import { getSupabaseClient } from '@/lib/supabase/client';
import {
  productToRow,
  returnToRow,
  rowToProduct,
  rowToReturn,
  rowToSmartStore,
  smartStoreToRow,
  type ProductRow,
  type ReturnRow,
  type SmartStoreRow,
} from '@/lib/data/mappers';
import { PersistStageError, formatPersistError } from '@/lib/data/persistError';
import { sanitizeBusinessSnapshot } from '@/lib/data/sanitizeIds';
import { containsUnpairedSurrogatesDeep } from '@/lib/data/unicodeId';
import { chunkIdsForInFilter } from '@/lib/data/inFilter';

export interface DataSnapshot extends ReturnState {
  smartStoreProducts: SmartStoreProductInfo[];
}

export const PAGE_SIZE = 1000;
export const CHUNK_SIZE = 200;

export interface SnapshotWriter {
  upsertChunk(table: string, rows: object[]): Promise<void>;
  listIds(table: string): Promise<string[]>;
  markDeleted(table: string, ids: string[], deletedAt: string): Promise<void>;
  insertDeletionLogs(logs: object[]): Promise<void>;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size));
  }
  return groups;
}

export function createSupabaseWriter(): SnapshotWriter {
  const supabase = getSupabaseClient();
  return {
    async upsertChunk(table, rows) {
      const { error } = await supabase.from(table).upsert(rows, { onConflict: 'id' });
      if (error) throw new Error(error.message);
    },
    async listIds(table) {
      const rows: { id: string }[] = [];
      let from = 0;
      while (true) {
        const { data, error } = await supabase
          .from(table)
          .select('id')
          .is('deleted_at', null)
          .range(from, from + PAGE_SIZE - 1);
        if (error) throw new Error(error.message);
        const page = (data || []) as { id: string }[];
        rows.push(...page);
        if (page.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }
      return rows.map((row) => row.id);
    },
    async markDeleted(table, ids, deletedAt) {
      const { error } = await supabase.from(table).update({ deleted_at: deletedAt }).in('id', ids);
      if (error) throw new Error(error.message);
    },
    async insertDeletionLogs(logs) {
      const { error } = await supabase.from('deletion_logs').insert(logs);
      if (error) throw new Error(error.message);
    },
  };
}

async function fetchAll<T>(table: string): Promise<T[]> {
  const supabase = getSupabaseClient();
  const rows: T[] = [];
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .is('deleted_at', null)
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw new Error(error.message);
    const page = (data || []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return rows;
}

async function upsertRows(table: string, rows: object[], writer: SnapshotWriter) {
  if (rows.length === 0) return;
  if (containsUnpairedSurrogatesDeep(rows)) {
    throw new PersistStageError(
      `${table} UPSERT 준비`,
      '잘못된 Unicode 서로게이트가 남아 있어 PostgreSQL이 거절합니다.'
    );
  }
  const groups = chunk(rows, CHUNK_SIZE);
  for (let index = 0; index < groups.length; index += 1) {
    try {
      await writer.upsertChunk(table, groups[index]);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new PersistStageError(`${table} UPSERT 청크 ${index + 1}/${groups.length}`, message);
    }
  }
}

async function softDeleteMissing(table: string, keepIds: Set<string>, writer: SnapshotWriter) {
  let existing: string[];
  try {
    existing = await writer.listIds(table);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new PersistStageError(`${table} 기존 ID 조회`, message);
  }
  const removed = existing.filter((id) => !keepIds.has(id));
  if (removed.length === 0) return;

  const deletedAt = new Date().toISOString();
  const groups = chunkIdsForInFilter(removed);
  for (let index = 0; index < groups.length; index += 1) {
    const group = groups[index];
    try {
      await writer.markDeleted(table, group, deletedAt);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new PersistStageError(`${table} soft-delete 청크 ${index + 1}/${groups.length}`, message);
    }

    const logs = group.map((id) => ({
      target_table: table,
      target_id: id,
      snapshot: { id },
    }));
    try {
      await writer.insertDeletionLogs(logs);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new PersistStageError(`${table} deletion_logs 청크 ${index + 1}/${groups.length}`, message);
    }
  }
}

export async function loadRemoteSnapshot(): Promise<DataSnapshot> {
  const [returnRows, productRows, smartStoreRows] = await Promise.all([
    fetchAll<ReturnRow>('returns'),
    fetchAll<ProductRow>('products'),
    fetchAll<SmartStoreRow>('smartstore_products'),
  ]);

  const returns = returnRows.map(rowToReturn);
  return {
    pendingReturns: returns.filter((item) => item.status !== 'COMPLETED'),
    completedReturns: returns.filter((item) => item.status === 'COMPLETED'),
    products: productRows.map(rowToProduct),
    smartStoreProducts: smartStoreRows.map(rowToSmartStore),
  };
}

export async function saveRemoteSnapshot(
  snapshot: DataSnapshot,
  writer: SnapshotWriter = createSupabaseWriter()
): Promise<DataSnapshot> {
  const { snapshot: safe } = sanitizeBusinessSnapshot(snapshot);
  const returns = [...safe.pendingReturns, ...safe.completedReturns];
  await upsertRows('returns', returns.map((item) => ({
    ...returnToRow(item),
    deleted_at: null,
    updated_at: new Date().toISOString(),
  })), writer);
  await upsertRows('products', safe.products.map((item) => ({
    ...productToRow(item),
    deleted_at: null,
    updated_at: new Date().toISOString(),
  })), writer);
  await upsertRows('smartstore_products', safe.smartStoreProducts.map((item) => ({
    ...smartStoreToRow(item),
    deleted_at: null,
    updated_at: new Date().toISOString(),
  })), writer);

  await softDeleteMissing('returns', new Set(returns.map((item) => item.id)), writer);
  await softDeleteMissing('products', new Set(safe.products.map((item) => item.id)), writer);
  await softDeleteMissing('smartstore_products', new Set(safe.smartStoreProducts.map((item) => item.id)), writer);
  return safe;
}

export type ReplaceRemoteResult =
  | { ok: true; snapshot: DataSnapshot }
  | { ok: false; error: string; stage: string; recovered: boolean; recoverError?: string };

export async function replaceRemoteSnapshot(
  incoming: DataSnapshot,
  previous: DataSnapshot,
  writer: SnapshotWriter = createSupabaseWriter()
): Promise<ReplaceRemoteResult> {
  try {
    const snapshot = await saveRemoteSnapshot(incoming, writer);
    return { ok: true, snapshot };
  } catch (error) {
    const formatted = formatPersistError(error);
    try {
      await saveRemoteSnapshot(previous, writer);
      return {
        ok: false,
        error: formatted.message,
        stage: formatted.stage,
        recovered: true,
      };
    } catch (recoverError) {
      return {
        ok: false,
        error: formatted.message,
        stage: formatted.stage,
        recovered: false,
        recoverError: formatPersistError(recoverError).message,
      };
    }
  }
}

export async function receiveReturns(items: ReturnItem[], completedAt: Date, trackingNumber: string): Promise<void> {
  const sanitized = sanitizeBusinessSnapshot({
    pendingReturns: items,
    completedReturns: [],
    products: [],
    smartStoreProducts: [],
  }).snapshot.pendingReturns;
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc('receive_returns', {
    p_ids: sanitized.map((item) => item.id),
    p_completed_at: completedAt.toISOString(),
    p_tracking_number: trackingNumber,
    p_items: sanitized.map(returnToRow),
  });
  if (error) throw new PersistStageError('receive_returns', error.message);
}

export async function restoreRemoteSnapshot(snapshot: DataSnapshot): Promise<void> {
  await saveRemoteSnapshot(snapshot);
}

export type { ProductInfo };
