import { getPath, hasOwnPath, presenceOf } from './redact.mjs';

export const FIELD_CHECKS = [
  { id: 'order_number', label: '주문번호', paths: ['order.order_number'] },
  { id: 'product_name', label: '상품명', paths: ['order_item_product.kr_name', 'order_item_product.name'] },
  { id: 'product_option', label: '상품 옵션', paths: ['order_item_product.kr_options', 'order_item_product.options'] },
  { id: 'quantity', label: '수량', paths: ['quantity'] },
  { id: 'requested_date', label: '반품·교환 신청일', paths: ['active_request_list.0.date_requested', 'active_request.date_requested'] },
  { id: 'request_status', label: '요청 상태', paths: ['active_request_list.0.status', 'active_request.status', 'status'] },
  { id: 'customer_name', label: '고객 이름', paths: ['order.orderer.name'] },
  { id: 'customer_phone', label: '고객 연락처', paths: ['order.orderer.mobile_tel'] },
  { id: 'pickup_address', label: '수거지 주소', paths: ['active_request_list.0.pickup_address.address', 'order_item_receiver.address', 'order.receiver.address1'] },
  { id: 'item_shipping_company', label: '택배사(주문상품)', paths: ['shipping_company'] },
  { id: 'item_invoice_number', label: '운송장번호(주문상품)', paths: ['invoice_number'] },
  { id: 'request_shipping_company', label: '택배사(클레임/수거)', paths: ['active_request_list.0.shipping_company'] },
  { id: 'request_invoice_number', label: '수거송장번호(클레임)', paths: ['active_request_list.0.invoice_number'] },
];

function firstMatchingPath(item, paths) {
  for (const path of paths) {
    if (hasOwnPath(item, path)) {
      return { path, value: getPath(item, path), presence: presenceOf(getPath(item, path)) };
    }
  }
  return { path: null, value: undefined, presence: 'missing' };
}

export function inspectItemFields(item) {
  const out = {};
  for (const check of FIELD_CHECKS) {
    out[check.id] = firstMatchingPath(item, check.paths);
  }
  return out;
}

export function aggregateFieldReport(items) {
  const report = {};
  for (const check of FIELD_CHECKS) {
    const counts = { missing: 0, null: 0, empty_string: 0, empty_array: 0, has_value: 0 };
    let fieldPresent = false;
    for (const item of items) {
      const result = firstMatchingPath(item, check.paths);
      counts[result.presence] = (counts[result.presence] || 0) + 1;
      if (result.presence !== 'missing') fieldPresent = true;
    }
    report[check.id] = {
      label: check.label,
      fieldPresent,
      confirmed: fieldPresent ? '확인' : '미확인',
      hasValueCount: counts.has_value,
      counts,
    };
  }
  return report;
}

export function flattenRequestedItems(payload) {
  const list = payload?.requested_order_item_list;
  if (!list) return { totalCount: null, items: [] };
  return {
    totalCount: list.total_count,
    items: Array.isArray(list.item_list) ? list.item_list : [],
  };
}

export function flattenExchangeNewItems(payload) {
  const list = payload?.exchange_new_order_item_list;
  if (!list) return { totalCount: null, items: [] };
  const wrapped = Array.isArray(list.item_list) ? list.item_list : [];
  return {
    totalCount: list.total_count,
    items: wrapped.map((row) => row?.exchange_new_order_item || row),
  };
}
