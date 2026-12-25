-- Runs once as superuser. Nothing else in the demo uses the superuser.
-- The owner changes the schema. The app can only do what the owner grants, and no policy
-- makes an exception for it, because it owns nothing and has no BYPASSRLS.
CREATE ROLE ledger_owner LOGIN PASSWORD 'owner';
CREATE ROLE ledger_app LOGIN PASSWORD 'app';
CREATE SCHEMA ledger AUTHORIZATION ledger_owner;
ALTER ROLE ledger_owner SET search_path = ledger;
ALTER ROLE ledger_app SET search_path = ledger;
-- No request of the app may hold a lock or an open transaction for long.
ALTER ROLE ledger_app SET statement_timeout = '5s';
ALTER ROLE ledger_app SET idle_in_transaction_session_timeout = '5s';
