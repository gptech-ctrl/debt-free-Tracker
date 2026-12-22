import { useRef, useState } from 'react';
import type { Fund } from '@dft/core';
import { ChipGroup, Field, FieldGrid, FormActions, Sheet } from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { focusField } from '../lib/fieldErrors';
import { useSpendBudget } from './data';
import { checkFund, type FundBad } from './fundCheck';

/** Name, Monthly and Jar of a fund: the inline Add fund form and Edit fund show the same. */
export function FundFields({
  name,
  monthly,
  jar,
  onName,
  onMonthly,
  onJar,
  bad,
}: {
  name: string;
  monthly: string;
  jar: Fund['jar'];
  onName: (v: string) => void;
  onMonthly: (v: string) => void;
  onJar: (v: Fund['jar']) => void;
  bad: FundBad;
}) {
  const { t } = useI18n();
  return (
    <>
      <FieldGrid>
        <Field
          label={`${t('sp_fund_name')} *`}
          error={bad?.field === 'fname' ? bad.msg : undefined}
        >
          <input
            name="fname"
            maxLength={40}
            value={name}
            onChange={(e) => onName(e.target.value)}
          />
        </Field>
        <Field
          label={`${t('sp_fund_monthly')} *`}
          error={bad?.field === 'fmonthly' ? bad.msg : undefined}
        >
          <input
            name="fmonthly"
            type="number"
            min={1}
            inputMode="numeric"
            value={monthly}
            onChange={(e) => onMonthly(e.target.value)}
          />
        </Field>
      </FieldGrid>
      <div style={{ marginTop: 10 }}>
        <ChipGroup
          label={t('sp_fund_jar')}
          value={jar}
          onChange={onJar}
          options={[
            { value: 'needs', label: t('jar_needs') },
            { value: 'wants', label: t('jar_wants') },
          ]}
        />
      </div>
    </>
  );
}

/** Edit fund: the Add fund fields in a sheet, prefilled, with a two-tap Delete. */
export function FundSheet({ fund, onClose }: { fund: Fund; onClose: () => void }) {
  const { t } = useI18n();
  const b = useSpendBudget();
  const [name, setName] = useState(fund.name);
  const [monthly, setMonthly] = useState(String(fund.monthly));
  const [jar, setJar] = useState<Fund['jar']>(fund.jar);
  const [bad, setBad] = useState<FundBad>(null);
  const form = useRef<HTMLFormElement>(null);
  if (!b) return null;
  return (
    <Sheet open onClose={onClose} title={t('fund_edit')} closeLabel={t('close')}>
      <form
        ref={form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const r = checkFund(t, name, monthly, jar);
          setBad(r.bad);
          if (!r.fund) return focusField(form.current, r.bad!.field);
          const next = r.fund;
          // Only this fund changes (by its id); the others are left as they are.
          b.saveFund(fund.id, { ...fund, ...next, id: fund.id }, next.name);
          onClose();
        }}
      >
        <FundFields
          name={name}
          monthly={monthly}
          jar={jar}
          onName={setName}
          onMonthly={setMonthly}
          onJar={setJar}
          bad={bad}
        />
        <FormActions
          primary={t('save_changes')}
          onDelete={() => {
            b.saveFund(fund.id, null, fund.name);
            onClose();
          }}
          deleteLabel={t('del')}
          confirmLabel={t('del_sure')}
        />
      </form>
    </Sheet>
  );
}
