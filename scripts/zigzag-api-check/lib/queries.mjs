const MUTATION_RE = /\bmutation\b/i;

export const HELLO_QUERY = `query AuthCheck { hello { message } }`;

export const REQUESTED_ORDER_ITEM_LIST_QUERY = `query RequestedOrderItemList(
  $from: Int!
  $to: Int!
  $requestType: OrderItemRequestType
  $limit: Int
  $skip: Int
) {
  requested_order_item_list(
    date_requested_ymd_from: $from
    date_requested_ymd_to: $to
    request_type: $requestType
    limit_count: $limit
    skip_count: $skip
  ) {
    total_count
    item_list {
      order_item_number
      quantity
      status
      shipping_company
      invoice_number
      order {
        order_number
        orderer { name mobile_tel }
        receiver { name mobile_tel postcode address1 address2 }
      }
      order_item_product {
        kr_name
        kr_options
        name
        options
      }
      order_item_receiver {
        name
        contract_number
        postcode
        address
        detail_address
      }
      active_request_list {
        order_item_request_number
        date_requested
        type
        status
        requested_reason
        collecting_type
        shipping_company
        invoice_number
        pickup_address {
          name
          contact_number
          postcode
          address
          detail_address
        }
      }
    }
  }
}`;

export const EXCHANGE_NEW_ORDER_ITEM_LIST_QUERY = `query ExchangeNewOrderItemList(
  $from: Int!
  $to: Int!
  $limit: Int
  $skip: Int
) {
  exchange_new_order_item_list(
    date_requested_ymd_from: $from
    date_requested_ymd_to: $to
    limit_count: $limit
    skip_count: $skip
  ) {
    total_count
    item_list {
      exchange_new_order_item {
        order_item_number
        status
        date_created
        shipping_company
        invoice_number
        order {
          order_number
          orderer { name mobile_tel }
        }
        order_item_product {
          kr_name
          kr_options
          name
          options
        }
        order_item_receiver {
          name
          contract_number
          postcode
          address
          detail_address
        }
        exchange_previous_order_item {
          order_item_number
          shipping_company
          invoice_number
        }
      }
    }
  }
}`;

export function assertQueryOnly(query) {
  if (MUTATION_RE.test(query)) {
    throw new Error('Mutation GraphQL is blocked in this verification tool.');
  }
}

export function kstYmd(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return Number(`${map.year}${map.month}${map.day}`);
}

export function lastSevenDaysKst(now = new Date()) {
  const to = kstYmd(now);
  const fromDate = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000);
  const from = kstYmd(fromDate);
  return { from, to };
}
