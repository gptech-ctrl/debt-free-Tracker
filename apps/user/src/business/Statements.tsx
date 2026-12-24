import { useEffect, useState, type ReactNode } from 'react';
import {
  longDate,
  periodFor,
  toLocalISODate,
  xlsx,
  type Basis,
  type PeriodKind,
  type StatementProject,
} from '@dft/core';
import type { ProjectRecord } from '@dft/api';
import {
  Button,
  ButtonRow,
  ChipGroup,
  Field,
  FieldGrid,
  Panel,
  StatTile,
  StatTiles,
  useToast,
} from '@dft/ui';
import type { Key } from '@dft/i18n';
import { useI18n } from '../lib/i18n';
import { formatMoney, moneyCurrency } from '../lib/money';
import { statementDoc, type Cell, type DocTable, type Statement } from './statementDoc';
import { statementProject } from './statementData';
import { buildStatementPdf } from './reportCanvas';
import { canShareFiles, saveFile, shareFile } from './share';
import { english, statementCsv, statementName, statementSheets } from './statementFiles';
import styles from './statements.module.css';

const RANGES: PeriodKind[] = ['this_month', 'quarter', 'fy', 'custom'];
const PAGE = 20;
const show = (c: Cell) => (typeof c === 'number' ? formatMoney(c) : c);

/** One project's statement: pickers, headline figures and tables. */
export function Statements({
  type,
  projects,
  fixed,
  picker,
}: {
  type: Statement;
  projects: readonly ProjectRecord[];
  /** Inside a project: its id, and no project dropdown. */
  fixed?: string;
  picker: ReactNode;
}) {
  const { t } = useI18n();
  const today = new Date();
  const [picked, setPicked] = useState(fixed ?? projects[0]?.id ?? '');
  const [kind, setKind] = useState<PeriodKind>('fy');
  const [basis, setBasis] = useState<Basis>('accrual');
  const [custom, setCustom] = useState(() => ({
    from: toLocalISODate(new Date(today.getFullYear(), today.getMonth(), 1)),
    to: toLocalISODate(today),
  }));
  const project = projects.find((p) => p.id === (fixed ?? picked)) ?? projects[0];
  const gstOn = !!project?.row.gst_on;
  if (!project) return null;
  const dated = type !== 'ar';
  // Receivables has no period picker, so a period picked on another report must not carry over.
  const period = periodFor(dated ? kind : 'fy', today, custom);
  const books = statementProject(project);
  const doc = statementDoc(type, books, period, basis, toLocalISODate(today), t, formatMoney);
  const based = ['pnl', 'orders', 'category', 'partners', 'gst'].includes(type);
  return (
    <>
      <Panel>
        <FieldGrid>
          {picker}
          {!fixed && (
            <Field label={t('st_project')}>
              <select value={project.id} onChange={(e) => setPicked(e.target.value)}>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.row.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {dated && (
            <Field label={t('br_period')}>
              <select value={kind} onChange={(e) => setKind(e.target.value as PeriodKind)}>
                {RANGES.map((k) => (
                  <option key={k} value={k}>
                    {t(`br_p_${k}` as Key)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {dated && kind === 'custom' && (
            <>
              {(['from', 'to'] as const).map((end) => (
                <Field key={end} label={t(`br_${end}`)}>
                  <input
                    type="date"
                    value={custom[end]}
                    onChange={(e) =>
                      e.target.value && setCustom((c) => ({ ...c, [end]: e.target.value }))
                    }
                  />
                </Field>
              ))}
            </>
          )}
        </FieldGrid>
        {based && (
          <ChipGroup
            label={t('st_basis')}
            value={basis}
            onChange={setBasis}
            options={[
              { value: 'accrual', label: t('st_accrual_b') },
              { value: 'cash', label: t('st_cash_b') },
            ]}
          />
        )}
      </Panel>
      {type === 'gst' && !gstOn ? (
        <p className="small muted">{t('st_gst_off')}</p>
      ) : (
        <>
          <p className="small muted" style={{ margin: '14px 0' }}>
            {doc.project} · {doc.period}
          </p>
          <StatTiles>
            {doc.kpis.map(([name, value], i) => (
              <StatTile key={name} label={name} index={i}>
                <b className={`num ${styles.kpi}`} data-testid={`kpi-${name}`}>
                  {show(value)}
                </b>
              </StatTile>
            ))}
          </StatTiles>
          {doc.tables.map((table) => (
            <Table key={`${type}-${project.id}-${table.title}`} table={table} />
          ))}
          {doc.note && <p className="small muted">{doc.note}</p>}
          <Exports
            type={type}
            project={books}
            span={period}
            basis={type === 'cash' ? 'cash' : basis}
            today={toLocalISODate(today)}
          />
        </>
      )}
    </>
  );
}

/** Twenty rows at a time; a row with details opens under its third column. */
function Table({ table }: { table: DocTable }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<number | null>(null);
  const money = (i: number) =>
    table.rows.some((r) => typeof r[i] === 'number') ? styles.right : undefined;
  const cells = (row: Cell[], i?: number) =>
    row.map((c, col) => (
      <td key={col} className={money(col)}>
        {table.details && i !== undefined && col === 2 ? (
          <button
            type="button"
            className={styles.open}
            aria-expanded={open === i}
            onClick={() => setOpen(open === i ? null : i)}
          >
            {show(c)}
          </button>
        ) : (
          show(c)
        )}
      </td>
    ));
  return (
    <Panel>
      <h2 className={styles.h}>{table.title}</h2>
      {!table.rows.length ? (
        <p className="small muted">{t('st_none')}</p>
      ) : (
        <div className={styles.scroll} tabIndex={0}>
          <table className={styles.table} aria-label={table.title}>
            <thead>
              <tr>
                {table.head.map((h, col) => (
                  <th key={h} scope="col" className={money(col)}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.slice(0, shown).flatMap((row, i) => [
                <tr key={i}>{cells(row, i)}</tr>,
                ...(open === i
                  ? [
                      <tr key={`${i}-d`} className={styles.details}>
                        <td colSpan={table.head.length}>
                          {table.details![i]!.map((line, n) => (
                            <div key={n}>{line}</div>
                          ))}
                        </td>
                      </tr>,
                    ]
                  : []),
              ])}
            </tbody>
            {table.total && (
              <tfoot>
                <tr>{cells(table.total)}</tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      {table.rows.length > shown && (
        <Button onClick={() => setShown(shown + PAGE)}>{t('st_more')}</Button>
      )}
    </Panel>
  );
}

/** PDF of the report on screen; Excel and CSV of the project's books for the same dates. */
function Exports({
  type,
  project,
  span,
  basis,
  today,
}: {
  type: Statement;
  project: StatementProject;
  span: { from: string; to: string };
  basis: Basis;
  today: string;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const sys = canShareFiles();
  const pdfName = statementName(project, type, span, 'pdf');
  const make = () =>
    buildStatementPdf(
      statementDoc(type, project, span, basis, today, english, formatMoney),
      moneyCurrency(),
      longDate(today),
      pdfName,
    );
  // The PDF is made ahead, so a tap can hand it to the share sheet at once.
  const [pdf, setPdf] = useState<File | null>(null);
  const books = JSON.stringify([project, span, basis, type]);
  useEffect(() => {
    setPdf(null);
    let live = true;
    const id = setTimeout(() => {
      make().then(
        (f) => live && setPdf(f),
        () => {},
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books]);

  async function hand(file: File) {
    if (!sys) return saveFile(file);
    if ((await shareFile(file, project.name)) === 'fail') saveFile(file);
  }
  async function sharePdf() {
    try {
      // Not ready yet: a share this late is refused by phones, so save instead.
      if (pdf) await hand(pdf);
      else saveFile(await make());
    } catch {
      toast.show(t('br_pdf_fail'));
    }
  }
  const excel = () =>
    hand(
      new File(
        [xlsx(statementSheets(project, span, basis))],
        statementName(project, 'books', span, 'xlsx'),
        { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      ),
    );
  const csv = () =>
    hand(
      new File(
        ['\ufeff' + statementCsv(project, span, basis)],
        statementName(project, 'ledger', span, 'csv'),
        { type: 'text/csv;charset=utf-8' },
      ),
    );
  return (
    <>
      <ButtonRow>
        <Button variant="primary" onClick={() => void sharePdf()}>
          {t(sys ? 'br_pdf_share' : 'br_pdf_save')}
        </Button>
        <Button onClick={() => void excel()}>{t('st_excel')}</Button>
        <Button onClick={() => void csv()}>{t('br_csv')}</Button>
      </ButtonRow>
      <p className="small muted">
        {t('st_files_books')} {t('br_files_en')}
      </p>
    </>
  );
}
