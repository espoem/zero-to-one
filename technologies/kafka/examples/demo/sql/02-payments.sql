create database payments;
\connect payments

-- Events that took effect. A repeated event finds its ID here.
create table processed_events (event_id uuid primary key);

-- Orders cancelled so far. A cancellation can come before the order itself.
create table cancelled_orders (order_id text primary key);

-- Events that wait for the payment provider, and all later events of the same order.
create table waiting_events (
  position bigint generated always as identity primary key,
  event_id uuid not null unique,
  order_id text not null,
  type text not null,
  payload text not null,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  since timestamptz not null default now()
);
create index on waiting_events (order_id, position);

create table payments (
  order_id text primary key,
  amount numeric(12, 2) not null,
  currency text not null,
  state text not null default 'taken' check (state in ('taken', 'returned'))
);
