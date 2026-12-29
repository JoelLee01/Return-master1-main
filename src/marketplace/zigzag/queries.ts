export const ZIGZAG_SHOP_QUERY = `query ShopAuthCheck { shop { shop_id } }`;

export const ZIGZAG_REQUESTED_QUERY = `query RequestedOrderItemList(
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
      invoice_number
      shipping_company
      order {
        order_number
        orderer { name mobile_tel }
      }
      order_item_product {
        kr_name
        kr_options
        custom_product_code
        custom_product_item_code
      }
      order_item_receiver {
        name
        contract_number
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
        requested_quantity
      }
    }
  }
}`;

export const ZIGZAG_EXCHANGE_NEW_QUERY = `query ExchangeNewOrderItemList(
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
        invoice_number
        exchange_previous_order_item {
          order_item_number
        }
      }
    }
  }
}`;
