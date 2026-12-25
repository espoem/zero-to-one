/**
 * The schema in small steps. A step that has run is never edited.
 * `sql` runs in one transaction. `batch` repeats, each time in a transaction of its own, until it
 * changes no row. `index` builds without blocking writes, which no transaction allows.
 */
export type Migration = { readonly name: string } & (
  | { readonly sql: string }
  | { readonly batch: string }
  | { readonly index: string; readonly on: string }
);

// `true` makes the setting NULL instead of an error when it is missing. After a transaction that
// set it, a pooled connection keeps an empty string, so NULLIF covers this case as well.
const tenant = `NULLIF(current_setting('app.tenant', true), '')::int`;
// Not FORCE: the owner would then see no rows, and step 003 would end without changing anything.
const isolate = (table: string): string => `
  ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;
  CREATE POLICY one_tenant ON ${table} TO ledger_app USING (tenant_id = ${tenant});`;

export const migrations: readonly Migration[] = [
  {
    name: '001 ledger',
    sql: `
      GRANT USAGE ON SCHEMA ledger TO ledger_app;

      CREATE TABLE tenants (id INT PRIMARY KEY, token_hash BYTEA NOT NULL UNIQUE);
      -- The app must find the tenant of a token before it can name a tenant. It gets this one
      -- question and no access to the table.
      CREATE FUNCTION tenant_of(token TEXT) RETURNS INT
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ledger, pg_temp
        RETURN (SELECT id FROM tenants WHERE token_hash = sha256(convert_to(token, 'UTF8')));
      REVOKE EXECUTE ON FUNCTION tenant_of FROM PUBLIC;
      GRANT EXECUTE ON FUNCTION tenant_of TO ledger_app;

      -- Every key starts with the tenant, so a foreign key cannot point to another tenant.
      -- Foreign keys do not obey policies; without tenant_id in them they would allow it.
      CREATE TABLE accounts (
        tenant_id INT NOT NULL REFERENCES tenants,
        id INT NOT NULL,
        balance BIGINT NOT NULL DEFAULT 0,
        may_go_negative BOOLEAN NOT NULL DEFAULT false,
        PRIMARY KEY (tenant_id, id),
        CONSTRAINT covered CHECK (may_go_negative OR balance >= 0)
      );
      CREATE TABLE transfers (
        tenant_id INT NOT NULL,
        id UUID NOT NULL DEFAULT uuidv7(),
        request_key TEXT NOT NULL,
        source INT NOT NULL,
        target INT NOT NULL CHECK (target <> source),
        amount BIGINT NOT NULL CHECK (amount > 0),
        note TEXT NOT NULL,
        PRIMARY KEY (tenant_id, id),
        UNIQUE (tenant_id, request_key),
        FOREIGN KEY (tenant_id, source) REFERENCES accounts,
        FOREIGN KEY (tenant_id, target) REFERENCES accounts
      );
      ${isolate('accounts')}
      ${isolate('transfers')}
      GRANT SELECT, UPDATE (balance) ON accounts TO ledger_app;
      -- No UPDATE and no DELETE: a mistake is corrected with a new transfer.
      GRANT SELECT, INSERT ON transfers TO ledger_app;`,
  },
  // The rename of "note" to "description". See the README for the order of the releases.
  { name: '002 add description', sql: 'ALTER TABLE transfers ADD description TEXT' },
  {
    name: '003 release 1 is gone: fill description',
    batch: `
      UPDATE transfers SET description = note
      WHERE (tenant_id, id) IN (
        SELECT tenant_id, id FROM transfers WHERE description IS NULL LIMIT 500
      )`,
  },
  {
    name: '004 index for the statement of an account',
    index: 'transfers_source',
    on: 'transfers (tenant_id, source, id)',
  },
  {
    name: '005 description is required',
    sql: 'ALTER TABLE transfers ADD CONSTRAINT described NOT NULL description NOT VALID',
  },
  { name: '006 check the old rows', sql: 'ALTER TABLE transfers VALIDATE CONSTRAINT described' },
  // From here on release 3 can write: it does not know the column any more.
  { name: '007 note may be empty', sql: 'ALTER TABLE transfers ALTER note DROP NOT NULL' },
  { name: '008 release 2 is gone: drop note', sql: 'ALTER TABLE transfers DROP COLUMN note' },
];
