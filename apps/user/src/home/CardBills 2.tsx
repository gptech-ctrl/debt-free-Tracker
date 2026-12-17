import { formatDate, parseLocalISODate } from '@dft/core';
import { Button } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { useSheets } from '../debts/sheets';
import { useCardBillsDue } from '../debts/cardBills';
import { cardLabel } from '../spend/paidFrom';
import styles from '../habits/habits.module.css';

/** Home: "HDFC Bank · Regalia statement is out. Enter this month's bill." once a cycle per card. */
export function CardBills() {
  const { t, lang } = useI18n();
  const { open } = useSheets();
  const due = useCardBillsDue();
  if (!due.length) return null;
  return (
    <div data-testid="card-bills">
      {due.map(({ card, statementOn }) => (
        <div key={card.id} className={styles.banner} role="status">
          <span>
            <b>{t('cb_banner', { name: cardLabel(card) })}</b>{' '}
            {t('cb_stmt', { d: formatDate(parseLocalISODate(statementOn), lang) })}
          </span>
          <Button
            size="sm"
            variant="primary"
            onClick={() => open({ kind: 'cardBill', id: card.id })}
          >
            {t('cb_btn')}
          </Button>
        </div>
      ))}
    </div>
  );
}
