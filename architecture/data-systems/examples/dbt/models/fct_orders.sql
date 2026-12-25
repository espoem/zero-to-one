{{ config(materialized='incremental', unique_key='order_id', incremental_strategy='delete+insert') }}

select id as order_id, customer_id, ordered_on, amount
from {{ ref('raw_orders') }}
{% if is_incremental() %}
-- Read three days again, because orders can arrive late.
where ordered_on >= (select max(ordered_on) - 3 from {{ this }})
{% endif %}
