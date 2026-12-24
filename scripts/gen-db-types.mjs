// Generate packages/api/src/database.types.ts from a migrated database, in the same shape
// as `supabase gen types typescript`. Run through `DB_DUMP_TYPES=1 scripts/db-test.sh`
// (uses PGHOST/PGPORT from that script). Once a Supabase project exists you can switch to
// `supabase gen types typescript --linked`; the output is compatible.
import { execFileSync } from 'node:child_process';

// RPCs that make up the client API (helpers used by policies/triggers are left out).
const API_FUNCTIONS = [
  'account_movements',
  'email_for_identifier',
  'email_for_phone_login',
  'email_for_reset',
  'phone_available',
  'has_accounts',
  'log_login',
  'log_screen',
  'clear_must_change',
  'export_my_data',
  'erase_my_data',
  'restore_my_data',
  'undo_delete_spend',
  'record_debt_payment',
  'delete_debt_payment',
  'update_debt_payment',
  'undo_delete',
  'bpt_mark_seen',
  'bpt_save_order',
  'bpt_save_expense',
  'bpt_save_invoice',
  'bpt_save_project',
  'bpt_copy_project',
  'bill_pay',
  'bill_unpay',
  'split_save_group',
  'split_save_expense',
  'admin_dashboard',
  'admin_users',
  'admin_user_detail',
];

const sql = String.raw`
select json_build_object(
  'enums', (select json_object_agg(t.typname, (select json_agg(e.enumlabel order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid))
              from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typtype = 'e'),
  'relations', (select json_agg(json_build_object('name', c.relname, 'kind', c.relkind, 'columns', (
       select json_agg(json_build_object(
         'name', a.attname,
         'type', format_type(a.atttypid, a.atttypmod),
         'typname', bt.typname, 'typtype', bt.typtype, 'array', t.typcategory = 'A',
         'nullable', not a.attnotnull,
         'has_default', a.atthasdef or a.attidentity <> '',
         'generated', a.attgenerated <> '') order by a.attnum)
       from pg_attribute a join pg_type t on t.oid = a.atttypid
       left join pg_type bt on bt.oid = case when t.typcategory = 'A' then t.typelem else t.oid end
       where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped)) order by c.relname)
     from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r','v')),
  'functions', (select json_agg(json_build_object(
       'name', p.proname,
       'args', (select json_agg(json_build_object('name', a.name, 'typname', t.typname, 'typtype', t.typtype,
                                                  'has_default', a.ord > p.pronargs - p.pronargdefaults) order by a.ord)
                from unnest(p.proargnames, coalesce(p.proallargtypes, p.proargtypes::oid[]),
                            coalesce(p.proargmodes, array_fill('i'::"char", array[p.pronargs])))
                     with ordinality a(name, typ, mode, ord)
                join pg_type t on t.oid = a.typ where a.mode in ('i','b')),
       'table_cols', (select json_agg(json_build_object('name', a.name, 'typname', t.typname, 'typtype', t.typtype) order by a.ord)
                from unnest(p.proargnames, p.proallargtypes, p.proargmodes) with ordinality a(name, typ, mode, ord)
                join pg_type t on t.oid = a.typ where a.mode = 't'),
       'returns', rt.typname, 'returns_type', rt.typtype, 'retset', p.proretset) order by p.proname)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_type rt on rt.oid = p.prorettype
     where n.nspname = 'public' and p.proname = any(%API%))
)`.replace('%API%', `array[${API_FUNCTIONS.map((f) => `'${f}'`).join(',')}]`);

const raw = execFileSync('psql', ['-X', '-At', '-c', sql], { encoding: 'utf8' });
const db = JSON.parse(raw);

const scalar = (typname, typtype) => {
  if (typtype === 'e') return `Database["public"]["Enums"]["${typname}"]`;
  if (['int2', 'int4', 'int8', 'numeric', 'float4', 'float8'].includes(typname)) return 'number';
  if (typname === 'bool') return 'boolean';
  if (['json', 'jsonb'].includes(typname)) return 'Json';
  if (typname === 'void') return 'undefined';
  return 'string';
};
const colType = (c) => {
  const t = scalar(c.typname, c.typtype) + (c.array ? '[]' : '');
  return c.nullable ? `${t} | null` : t;
};
const ind = (n) => ' '.repeat(n);
const obj = (entries, depth) =>
  entries.length
    ? `{\n${entries.map((e) => ind(depth + 2) + e).join('\n')}\n${ind(depth)}}`
    : '{\n' + ind(depth) + '}';

const rel = (r, isView) => {
  const row = r.columns.map(
    (c) => `${c.name}: ${isView ? colType({ ...c, nullable: true }) : colType(c)}`,
  );
  const parts = [`Row: ${obj(row, 8)}`];
  if (!isView) {
    const ins = r.columns.map((c) =>
      c.generated
        ? `${c.name}?: never`
        : `${c.name}${c.nullable || c.has_default ? '?' : ''}: ${colType(c)}`,
    );
    const upd = r.columns.map((c) =>
      c.generated ? `${c.name}?: never` : `${c.name}?: ${colType(c)}`,
    );
    parts.push(`Insert: ${obj(ins, 8)}`, `Update: ${obj(upd, 8)}`);
  }
  parts.push('Relationships: []');
  return `${r.name}: ${obj(parts, 6)}`;
};

const fn = (f) => {
  const args = (f.args ?? []).map(
    (a) =>
      // Array types are named after their element with a leading underscore (_uuid).
      `${a.name}${a.has_default ? '?' : ''}: ${a.typname.startsWith('_') ? `${scalar(a.typname.slice(1), 'b')}[]` : scalar(a.typname, a.typtype)}`,
  );
  let ret;
  if (f.table_cols)
    ret = `${obj(
      f.table_cols.map((c) => `${c.name}: ${scalar(c.typname, c.typtype)}`),
      8,
    )}[]`;
  else ret = scalar(f.returns, f.returns_type) + (f.retset ? '[]' : '');
  return `${f.name}: ${obj([`Args: ${args.length ? obj(args, 8) : 'Record<PropertyKey, never>'}`, `Returns: ${ret}`], 6)}`;
};

const tables = db.relations.filter((r) => r.kind === 'r');
const views = db.relations.filter((r) => r.kind === 'v');
const enums = Object.entries(db.enums ?? {})
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([k, v]) => `${k}: ${v.map((x) => JSON.stringify(x)).join(' | ')}`);
const enumConsts = Object.entries(db.enums ?? {})
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([k, v]) => `    ${k}: [${v.map((x) => JSON.stringify(x)).join(', ')}],`);

process.stdout
  .write(`// Generated by scripts/gen-db-types.mjs from supabase/migrations. Do not edit by hand.
// Regenerate: DB_DUMP_TYPES=1 scripts/db-test.sh

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: ${obj(
      tables.map((t) => rel(t, false)),
      4,
    )}
    Views: ${obj(
      views.map((v) => rel(v, true)),
      4,
    )}
    Functions: ${obj((db.functions ?? []).map(fn), 4)}
    Enums: ${obj(enums, 4)}
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type PublicSchema = Database["public"];
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"];
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"];
export type Views<T extends keyof PublicSchema["Views"]> = PublicSchema["Views"][T]["Row"];
export type Enums<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T];

export const Constants = {
  public: {
    Enums: {
${enumConsts.join('\n')}
    },
  },
} as const;
`);
