import { invoiceMoney, measure } from './invoiceCanvas';
import { reportPages, type ReportDoc } from './reportLayout';
import type { StatementDoc } from './statementDoc';
import { statementPages } from './statementLayout';
import { pagesToPdf } from './share';

/** The business report as an A4 PDF in English (like invoices), in the user's currency. */
export function buildReportPdf(d: ReportDoc, currency: string, name: string): Promise<File> {
  return pagesToPdf(reportPages(d, measure, invoiceMoney(currency)), name);
}

/** One project's statement as an A4 PDF. */
export function buildStatementPdf(
  d: StatementDoc,
  currency: string,
  made: string,
  name: string,
): Promise<File> {
  return pagesToPdf(statementPages(d, measure, made, invoiceMoney(currency)), name);
}
