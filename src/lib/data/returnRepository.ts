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

export interface DataSnapshot extends ReturnState {
  smartStoreProducts: SmartStoreProductInfo[];
}

const PAGE_SIZE = 1000;
const CHUNK_SIZE = 200;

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

function chunk<T>(items: T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size));
  }
  return groups;
}

async function upsertRows(table: string, rows: object[]) {
  if (rows.length === 0) return;
  const supabase = getSupabaseClient();
  for (const group of chunk(rows, CHUNK_SIZE)) {
    const { error } = await supabase.from(table).upsert(group, { onConflict: 'id' });
    if (error) throw new Error(error.message);
  }
}

async function softDeleteMissing(table: string, keepIds: Set<string>) {
  const existing = await fetchAll<{ id: string }>(table);
  const removed = existing.map((row) => row.id).filter((id) => !keepIds.has(id));
  if (removed.length === 0) return;

  const supabase = getSupabaseClient();
  const deletedAt = new Date().toISOString();
  for (const group of chunk(removed, CHUNK_SIZE)) {
    const { error } = await supabase
      .from(table)
      .update({ deleted_at: deletedAt })
      .in('id', group);
    if (error) throw new Error(error.message);

    const logs = group.map((id) => ({
      target_table: table,
      target_id: id,
      snapshot: { id },
    }));
    const { error: logError } = await supabase.from('deletion_logs').insert(logs);
    if (logError) throw new Error(logError.message);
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

export async function saveRemoteSnapshot(snapshot: DataSnapshot): Promise<void> {
  const returns = [...snapshot.pendingReturns, ...snapshot.completedReturns];
  await upsertRows('returns', returns.map((item) => ({
    ...returnToRow(item),
    deleted_at: null,
    updated_at: new Date().toISOString(),
  })));
  await upsertRows('products', snapshot.products.map((item) => ({
    ...productToRow(item),
    deleted_at: null,
    updated_at: new Date().toISOString(),
  })));
  await upsertRows('smartstore_products', snapshot.smartStoreProducts.map((item) => ({
    ...smartStoreToRow(item),
    deleted_at: null,
    updated_at: new Date().toISOString(),
  })));

  await softDeleteMissing('returns', new Set(returns.map((item) => item.id)));
  await softDeleteMissing('products', new Set(snapshot.products.map((item) => item.id)));
  await softDeleteMissing('smartstore_products', new Set(snapshot.smartStoreProducts.map((item) => item.id)));
}

export async function receiveReturns(items: ReturnItem[], completedAt: Date, trackingNumber: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc('receive_returns', {
    p_ids: items.map((item) => item.id),
    p_completed_at: completedAt.toISOString(),
    p_tracking_number: trackingNumber,
    p_items: items.map(returnToRow),
  });
  if (error) throw new Error(error.message);
}

export async function revertReturns(items: ReturnItem[]): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.rpc('revert_returns', {
    p_ids: items.map((item) => item.id),
  });
  if (error) throw new Error(error.message);
}

export async function restoreRemoteSnapshot(snapshot: DataSnapshot): Promise<void> {
  await saveRemoteSnapshot(snapshot);
}

export type { ProductInfo };
