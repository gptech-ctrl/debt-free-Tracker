import { longDate, toLocalISODate } from '@dft/core';
import { invoiceMoney, measure } from '../business/invoiceCanvas';
import { pagesToPdf } from '../business/share';
import { eventPages, type EventDoc } from './eventExport';

/** The event as an A4 PDF in English (like invoices), in the user's currency. */
export function buildEventPdf(
  d: Omit<EventDoc, 'money' | 'made'>,
  currency: string,
  name: string,
): Promise<File> {
  const doc: EventDoc = {
    ...d,
    money: invoiceMoney(currency),
    made: longDate(toLocalISODate(new Date())),
  };
  return pagesToPdf(eventPages(doc, measure), name);
}
