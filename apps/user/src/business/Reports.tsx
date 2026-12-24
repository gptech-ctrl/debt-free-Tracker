import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RouterLink } from '../lib/RouterLink';
import { bizReport, longDate, periodFor, toLocalISODate, type PeriodKind } from '@dft/core';
import {
  Button,
  ButtonRow,
  EmptyState,
  Field,
  FieldGrid,
  PageTitle,
  Panel,
  StatTile,
  StatTiles,
  Tag,
  useToast,
} from '@dft/ui';
import type { Key } from '@dft/i18n';
import { useI18n } from '../lib/i18n';
import { Loader } from '../lib/Loader';
import { formatMoney, moneyCurrency } from '../lib/money';
import { useProjects } from './data';
import { reportCsv, reportFileName, reportInputs, reportPeople } from './reportData';
import { buildReportPdf } from './reportCanvas';
import { canShareFiles, saveFile, shareFile } from './share';
import { Statements } from './Statements';
import { STATEMENTS, type ReportType } from './statementDoc';
import styles from './business.module.css';

const KINDS: PeriodKind[] = ['this_month', 'last_month', 'quarter', 'year', 'fy', 'custom'];

/** Business → Reports: income, expenses and profit across projects (spec §6, mockups 15–17). */
export function Reports({ projectId }: { projectId?: string }) {
  const { t } = useI18n();
  const [type, setType] = useState<ReportType>(projectId ? 'pnl' : 'summary');
  const toast = useToast();
  const q = useProjects({ live: false });
  const today = new Date();
  const [kind, setKind] = useState<PeriodKind>('fy');
  const [custom, setCustom] = useState(() => ({
    from: toLocalISODate(new Date(today.getFullYear(), today.getMonth(), 1)),
    to: toLocalISODate(today),
  }));
  const [picked, setPicked] = useState<string[]>([]);
  const projects = q.data;
  const inputs = useMemo(() => (projects ? reportInputs(projects) : []), [projects]);
  const people = useMemo(() => (projects ? reportPeople(projects) : []), [projects]);
  const period = periodFor(kind, today, custom);
  const keys = picked.length ? picked : ('all' as const);
  const report = useMemo(
    () => bizReport(inputs, period, keys),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inputs, period.from, period.to, picked],
  );
  const names = picked.length
    ? people.filter((p) => picked.includes(p.key)).map((p) => p.name)
    : null;
  const pdfName = reportFileName(period, names, 'pdf');

  // The PDF is made ahead, so a tap can hand it to the share sheet at once.
  const [pdf, setPdf] = useState<File | null>(null);
  const [made, setMade] = useState('');
  useEffect(() => {
    setPdf(null);
    if (!report.rows.length) return;
    let live = true;
    const id = setTimeout(() => {
      const doc = { report, period, names, made: longDate(toLocalISODate(new Date())) };
      buildReportPdf(doc, moneyCurrency(), pdfName).then(
        (f) => live && (setPdf(f), setMade(pdfName)),
        () => live && setMade(''),
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report, pdfName]);

  if (!projects)
    return (
      <>
        <PageTitle>{t('br_h')}</PageTitle>
        <Loader queries={[q]} variant="list" />
      </>
    );

  const gst = (q.data ?? []).some((p) => (!projectId || p.id === projectId) && p.row.gst_on);
  const picker = (
    <Field label={t('st_type')}>
      <select value={type} onChange={(e) => setType(e.target.value as ReportType)}>
        {[
          ...(projectId ? [] : ['summary' as const]),
          // GST only where a project in view is registered.
          ...STATEMENTS.filter((k) => k !== 'gst' || gst),
        ].map((k) => (
          <option key={k} value={k}>
            {t(`st_${k}`)}
          </option>
        ))}
      </select>
    </Field>
  );
  // Inside a project the page already has its heading and way back.
  const head = !projectId && (
    <>
      <PageTitle
        back={{ href: '/business', label: t('bz_title') }}
        linkComponent={RouterLink}
        lead={t('br_lead')}
      >
        {t('br_h')}
      </PageTitle>
    </>
  );
  if (type !== 'summary')
    return (
      <>
        {head}
        {projects.length ? (
          <Statements type={type} projects={projects} fixed={projectId} picker={picker} />
        ) : (
          <EmptyState title={t('br_none')}>{null}</EmptyState>
        )}
      </>
    );
  const who = names ? (names.length === 1 ? names[0]! : names.join(` ${t('br_or')} `)) : '';
  const range = `${longDate(period.from)} – ${longDate(period.to)}`;
  const scope = !names
    ? t('br_scope_all', { range })
    : `${t(names.length === 1 ? 'br_scope_1' : 'br_scope_n', { range, names: who })}${
        report.hidden
          ? ` ${t(report.hidden === 1 ? 'br_hidden_1' : 'br_hidden_n', { n: report.hidden })}`
          : ''
      }`;
  const toggle = (k: string) =>
    setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  const sys = canShareFiles();

  async function sharePdf() {
    let file = pdf && made === pdfName ? pdf : null;
    try {
      if (!file) {
        const doc = { report, period, names, made: longDate(toLocalISODate(new Date())) };
        file = await buildReportPdf(doc, moneyCurrency(), pdfName);
        saveFile(file);
        return;
      }
      if (sys) {
        const r = await shareFile(
          file,
          names ? t('br_share_text', { names: names.join(', ') }) : '',
        );
        if (r === 'fail') saveFile(file);
      } else saveFile(file);
    } catch {
      toast.show(t('br_pdf_fail'));
    }
  }
  function csv() {
    const text = reportCsv(report, names);
    saveFile(
      new File(['\ufeff' + text], reportFileName(period, names, 'csv'), {
        type: 'text/csv;charset=utf-8',
      }),
    );
  }

  const tot = report.totals;
  return (
    <>
      {head}
      {!projects.length ? (
        <EmptyState title={t('br_none')}>{null}</EmptyState>
      ) : (
        <>
          <Panel>
            <FieldGrid>
              {picker}
              <Field label={t('br_period')}>
                <select value={kind} onChange={(e) => setKind(e.target.value as PeriodKind)}>
                  {KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k === 'custom'
                        ? t('br_p_custom')
                        : `${t(`br_p_${k}` as Key)} · ${periodFor(k, today).label}`}
                    </option>
                  ))}
                </select>
              </Field>
              {kind === 'custom' && (
                <>
                  <Field label={t('br_from')}>
                    <input
                      type="date"
                      value={custom.from}
                      onChange={(e) =>
                        e.target.value && setCustom((c) => ({ ...c, from: e.target.value }))
                      }
                    />
                  </Field>
                  <Field label={t('br_to')}>
                    <input
                      type="date"
                      value={custom.to}
                      onChange={(e) =>
                        e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))
                      }
                    />
                  </Field>
                </>
              )}
            </FieldGrid>
            <div role="group" aria-labelledby="rp-people" className={styles.people}>
              <span id="rp-people" className="small" style={{ fontWeight: 600 }}>
                {t('br_partners')}
              </span>
              <span className={styles.peopleChips}>
                <button
                  type="button"
                  className={styles.chip}
                  aria-pressed={!picked.length}
                  onClick={() => setPicked([])}
                >
                  {t('br_all')}
                </button>
                {people.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    className={styles.chip}
                    aria-pressed={picked.includes(p.key)}
                    onClick={() => toggle(p.key)}
                  >
                    {p.name}
                  </button>
                ))}
              </span>
              <span className="small muted">{t('br_pick')}</span>
            </div>
          </Panel>
          <p className="small muted" style={{ margin: '14px 0' }}>
            {scope}
          </p>
          {report.rows.length ? (
            <>
              <div data-testid="report-kpis">
                <StatTiles>
                  <StatTile label={t('br_k_projects')} index={0}>
                    <b style={{ fontSize: 26 }} className="num">
                      {tot.projects}
                    </b>
                  </StatTile>
                  <StatTile
                    label={t('br_k_received')}
                    value={tot.income}
                    format={(n) => formatMoney(n)}
                    sub={tot.billed ? t('br_k_billed', { x: formatMoney(tot.billed) }) : undefined}
                    index={1}
                  />
                  <StatTile
                    label={t('br_k_expenses')}
                    value={tot.expense}
                    format={(n) => formatMoney(n)}
                    sub={tot.toPay ? t('br_k_topay', { x: formatMoney(tot.toPay) }) : undefined}
                    index={2}
                  />
                  <StatTile
                    label={t('br_k_profit')}
                    value={tot.profit}
                    format={(n) => formatMoney(n)}
                    tone={tot.profit < 0 ? 'red' : 'ok'}
                    index={3}
                  />
                </StatTiles>
              </div>
              {tot.gst !== 0 && (
                <p className="small muted">
                  {t(tot.gst < 0 ? 'bz_gst_claim' : 'bz_gst_due', {
                    x: formatMoney(Math.abs(tot.gst)),
                  })}
                </p>
              )}
              {tot.share != null && (
                <div className={styles.shareBox} data-testid="report-share">
                  <span>{t('br_share', { names: who })}</span>
                  <b className="num">{formatMoney(tot.share)}</b>
                </div>
              )}
              <Panel>
                <ul className={styles.reportList} aria-label={t('br_list')}>
                  {report.rows.map((r) => (
                    <li key={r.id} className={styles.reportRow}>
                      <div className={styles.reportMain}>
                        <span className={styles.reportName}>
                          <Link to={`/business/${r.id}`}>{r.name}</Link>{' '}
                          <Tag tone={r.status === 'settled' ? 'mute' : 'ok'}>
                            {t(r.status === 'settled' ? 'br_settled' : 'br_active')}
                          </Tag>
                        </span>
                        <span className="small muted">
                          {longDate(r.from).replace(/ \d{4}$/, '')} –{' '}
                          {r.to ? longDate(r.to).replace(/ \d{4}$/, '') : t('br_now')} ·{' '}
                          {r.partners.join(', ')}
                        </span>
                        <span className="small">
                          {t('br_row_money', {
                            x: formatMoney(r.income),
                            y: formatMoney(r.expense),
                          })}
                        </span>
                        {(r.toPay > 0 || r.share != null) && (
                          <span className="small muted">
                            {[
                              r.toPay > 0 ? t('br_row_topay', { x: formatMoney(r.toPay) }) : '',
                              r.share != null
                                ? t('br_row_share', { names: who, x: formatMoney(r.share) })
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                      </div>
                      <b className={`num ${r.profit < 0 ? styles.neg : styles.pos}`}>
                        {formatMoney(r.profit)}
                      </b>
                    </li>
                  ))}
                </ul>
                <div className={styles.reportTotal}>
                  <span>{t('br_total')}</span>
                  <b className="num">{formatMoney(tot.profit)}</b>
                </div>
              </Panel>
              <ButtonRow>
                <Button variant="primary" onClick={() => void sharePdf()}>
                  {t(sys ? 'br_pdf_share' : 'br_pdf_save')}
                </Button>
                <Button onClick={csv}>{t('br_csv')}</Button>
              </ButtonRow>
              <p className="small muted">{t('br_files_en')}</p>
            </>
          ) : (
            <EmptyState
              title={
                names
                  ? t('br_empty_t', { names: who, period: period.label })
                  : t('br_empty_all_t', { period: period.label })
              }
              actions={
                names ? (
                  <Button onClick={() => setPicked([])}>{t('br_show_all')}</Button>
                ) : undefined
              }
            >
              {t(names ? 'br_empty_p' : 'br_empty_all_p')}
            </EmptyState>
          )}
        </>
      )}
    </>
  );
}
