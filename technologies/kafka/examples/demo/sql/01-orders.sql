\connect orders
create table orders (
  id text primary key,
  amount numeric(12, 2) not null check (amount > 0),
  currency text not null,
  state text not null default 'placed' check (state in ('placed', 'cancelled'))
);

-- The columns that the event router of Debezium expects.
create table outbox (
  id uuid primary key default gen_random_uuid(),
  aggregatetype text not null,
  aggregateid text not null,
  type text not null,
  payload jsonb not null
);

-- An order that existed before the first event, as in a real shop.
insert into orders (id, amount, currency) values ('seed-1', 10, 'EUR');
