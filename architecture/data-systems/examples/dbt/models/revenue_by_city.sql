select
    customers.city,
    cast(sum(orders.amount) as integer) as revenue
from {{ ref('fct_orders') }} as orders
inner join {{ ref('customers_history') }} as customers
    on orders.customer_id = customers.id
    and orders.ordered_on >= customers.dbt_valid_from
    and (orders.ordered_on < customers.dbt_valid_to or customers.dbt_valid_to is null)
group by customers.city
