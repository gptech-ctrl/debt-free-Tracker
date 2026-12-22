/**
 * Design-system gallery (Phase 3). Shown at "/" until the real routes arrive in Phase 4,
 * then moved behind /dev/gallery in development builds. Sample copy is taken from the
 * prototype's S.en strings; numbers are sample data.
 */
import { useMemo, useState } from 'react';
import { formatCompact, formatMoney } from '../lib/money';
import { t } from '@dft/i18n';
import {
  AppHeader,
  AppMain,
  Avatar,
  Button,
  ButtonRow,
  ChartLegend,
  Checkbox,
  ChipGroup,
  Columns,
  ConfirmButton,
  DataTable,
  Disclaimer,
  Drawer,
  DrawerItem,
  DrawerRow,
  DrawerSeparator,
  EmptyState,
  Field,
  FieldGrid,
  FormActions,
  HBars,
  KeyValues,
  List,
  Meter,
  Note,
  OptionCard,
  OptionGrid,
  Page,
  PageTitle,
  Panel,
  PayoffChart,
  PrefixInput,
  Row,
  Section,
  Sheet,
  SplitBar,
  StatTile,
  StatTiles,
  Switch,
  TabNav,
  Tag,
  TypeIcon,
  VBars,
  useToast,
  BUCKET_COLORS,
  DEBT_COLORS,
  type TabItem,
} from '@dft/ui';

const TABS: TabItem[] = [
  { key: 'home', label: 'Home', icon: 'home', href: '#home' },
  { key: 'debts', label: 'Debts', icon: 'debts', href: '#debts' },
  { key: 'savings', label: 'Savings', icon: 'savings', href: '#savings' },
  { key: 'split', label: 'Split', icon: 'split', href: '#split' },
  { key: 'calendar', label: 'Calendar', icon: 'calendar', href: '#calendar' },
];

const START = new Date(2026, 11, 1);

function balances(start: number, pay: number, rate: number): number[] {
  const out = [start];
  let b = start;
  while (b > 0 && out.length < 400) {
    b = Math.max(0, b * (1 + rate / 1200) - pay);
    out.push(Math.round(b));
  }
  return out;
}

export function Gallery() {
  const [tab, setTab] = useState('home');
  const [drawer, setDrawer] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [filter, setFilter] = useState<'all' | 'loan' | 'card'>('all');
  const [strategy, setStrategy] = useState<'avalanche' | 'snowball'>('avalanche');
  const [remind, setRemind] = useState(true);
  const toast = useToast();
  const plan = useMemo(() => balances(612000, 21000, 13), []);
  const base = useMemo(() => balances(612000, 14500, 13), []);
  const money = (n: number) => formatMoney(n);

  return (
    <>
      <AppHeader
        appName={t('en', 'app')}
        user={{ name: 'Anand G P' }}
        onAvatarClick={() => setDrawer(true)}
        onAdd={() => setSheet(true)}
        addLabel="Add"
        nav={<TabNav items={TABS} active={tab} label="Main" onNavigate={setTab} />}
      />
      <AppMain>
        <Page pageKey={tab}>
          <PageTitle lead="Design system · Phase 3">{t('en', 'app')}</PageTitle>
          <Note tone="announcement">
            This is sample data, so you can see how the app works. Add your own debts, or clear the
            samples.
          </Note>

          <StatTiles>
            <StatTile index={0} label="Total owed" value={612000} format={money} />
            <StatTile index={1} label="Still due this month" value={38450} format={money} />
            <StatTile index={2} label="Money to collect" value={15000} format={money} tone="ok" />
            <StatTile index={3} label="Overdue" value={4200} format={money} tone="red" />
          </StatTiles>

          <Section title="You can be debt-free by">
            <ChartLegend
              items={[{ label: 'Your plan' }, { label: 'Minimum payments only', dashed: true }]}
            />
            <PayoffChart
              plan={plan}
              base={base}
              start={START}
              locale="en-IN"
              formatAxis={(v) => formatCompact(v)}
              endLabel="Paid off"
              label="Balance over time"
            />
          </Section>

          <Columns ratio="5-7">
            <Section title="This month's dues">
              <ChipGroup
                label="Filter"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'loan', label: 'Loan / EMI' },
                  { value: 'card', label: 'Credit card' },
                ]}
              />
              <List>
                <Row
                  index={0}
                  icon={<TypeIcon kind="loan" />}
                  title="SBI home loan"
                  subtitle={
                    <>
                      Due 5 Dec · <Tag>EMI</Tag>
                    </>
                  }
                  right={<b className="num">{money(18500)}</b>}
                  onClick={() => setSheet(true)}
                />
                <Row
                  index={1}
                  icon={<TypeIcon kind="card" />}
                  title="HDFC Millennia"
                  subtitle={
                    <>
                      <span className="od">Overdue</span> · 3 days late
                    </>
                  }
                  right={
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() =>
                        toast.show('Payment recorded', { onUndo: () => toast.show('Saved') })
                      }
                    >
                      Mark paid
                    </Button>
                  }
                />
                <Row
                  index={2}
                  icon={<TypeIcon kind="gold" />}
                  title="Muthoot gold loan"
                  subtitle="Renew by 14 Jan"
                  right={<b className="num">{money(2100)}</b>}
                />
                <Row
                  index={3}
                  icon={<TypeIcon kind="chitty" />}
                  title="KSFE chitty"
                  subtitle={<span className="pd">Paid</span>}
                  right={<b className="num">{money(5000)}</b>}
                />
              </List>
            </Section>
            <Section title="Credit cards">
              <Panel>
                <KeyValues
                  items={[
                    ['Credit limit', money(150000)],
                    ['Current bill', money(48000)],
                    ['Minimum due', money(2400)],
                  ]}
                />
                <p className="small muted">32% of limit used</p>
                <Meter value={0.32} level="caution" marker={0.3} label="of limit used" />
              </Panel>
              <Panel>
                <h3>50/30/20</h3>
                <SplitBar
                  label="Budget split"
                  parts={[
                    { value: 50, color: BUCKET_COLORS.ess, text: '50%' },
                    { value: 30, color: BUCKET_COLORS.fun, text: '30%' },
                    { value: 20, color: BUCKET_COLORS.inv, text: '20%' },
                  ]}
                />
              </Panel>
            </Section>
          </Columns>

          <Columns ratio="1-1">
            <Section title="Breakdown">
              <HBars
                rows={[
                  {
                    label: 'Loan / EMI',
                    value: 420000,
                    display: formatCompact(420000),
                    color: DEBT_COLORS.loan,
                  },
                  {
                    label: 'Gold loan',
                    value: 90000,
                    display: formatCompact(90000),
                    color: DEBT_COLORS.gold,
                  },
                  {
                    label: 'Credit card',
                    value: 48000,
                    display: formatCompact(48000),
                    color: DEBT_COLORS.card,
                  },
                  {
                    label: 'Chitty / Kuri',
                    value: 54000,
                    display: formatCompact(54000),
                    color: DEBT_COLORS.chitty,
                  },
                ]}
              />
            </Section>
            <Section title="Payment history">
              <VBars
                label="Monthly payments"
                bars={['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map((m, i) => ({
                  label: m,
                  value: 30000 + ((i * 7919) % 12000),
                }))}
              />
            </Section>
          </Columns>

          <Section title="Sort by">
            <OptionGrid>
              <OptionCard
                pressed={strategy === 'avalanche'}
                onClick={() => setStrategy('avalanche')}
                title="Avalanche"
                description="Interest rate"
              />
              <OptionCard
                pressed={strategy === 'snowball'}
                onClick={() => setStrategy('snowball')}
                title="Snowball"
                description="Balance"
              />
            </OptionGrid>
          </Section>

          <Section title="Payment history">
            <DataTable
              rowKey={(r) => r.d}
              caption="Payment history"
              rows={[
                { d: '5 Nov 2026', a: 18500, i: 6620 },
                { d: '5 Oct 2026', a: 18500, i: 6710 },
              ]}
              columns={[
                { key: 'd', header: 'Date', cell: (r) => r.d },
                { key: 'a', header: 'Amount', cell: (r) => money(r.a), align: 'right' },
                { key: 'i', header: 'Interest', cell: (r) => money(r.i), align: 'right' },
              ]}
            />
          </Section>

          <Section title="Form controls">
            <FieldGrid>
              <Field label="Name">
                <input placeholder="SBI home loan" />
              </Field>
              <Field label="Outstanding balance (₹)">
                <PrefixInput prefix="₹" inputMode="decimal" defaultValue="612000" />
              </Field>
              <Field label="Due day of the month" error="The due day must be between 1 and 31.">
                <input inputMode="numeric" defaultValue="34" />
              </Field>
              <Field label="Kind">
                <select defaultValue="home">
                  <option value="home">Home loan</option>
                  <option value="vehicle">Vehicle loan</option>
                </select>
              </Field>
            </FieldGrid>
            <Checkbox label="Prize already taken" />
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Switch label="Reminders" checked={remind} onChange={setRemind} />{' '}
              <span>Reminders</span>
            </div>
            {/* The footer of every Edit form: Save changes, then a two-tap Delete link; no Cancel. */}
            <FormActions
              primary="Save changes"
              onPrimary={() => toast.show('Saved')}
              onDelete={() => toast.show('Deleted', { onUndo: () => {} })}
              deleteLabel="Delete"
              confirmLabel="Tap again to delete"
              note="Its payments are deleted too."
            />
            {/* Outside forms (erase, delete account), two taps on a red button. */}
            <ButtonRow>
              <ConfirmButton
                confirmLabel="Tap again to erase"
                onConfirm={() => toast.show('Erased', { onUndo: () => {} })}
              >
                Erase all data
              </ConfirmButton>
            </ButtonRow>
          </Section>

          <Section>
            <Panel tone="danger" title="Delete">
              <EmptyState
                title="No debts yet"
                actions={<Button variant="primary">Add first debt</Button>}
              >
                Add your loans, cards, gold loans and chitty to see your debt-free date.
              </EmptyState>
            </Panel>
          </Section>
          <Note tone="warn">Not at these payments</Note>
          <Disclaimer>Sample figures for the design-system preview.</Disclaimer>
        </Page>
      </AppMain>

      <Drawer
        open={drawer}
        onClose={() => setDrawer(false)}
        label="Menu"
        closeLabel="Close"
        header={
          <>
            <Avatar name="Anand G P" size={56} />
            <div>
              <b>Anand G P</b>
              <div className="small muted">+91 98470 12345</div>
            </div>
          </>
        }
      >
        <DrawerItem icon="profile" label="Profile" onClick={() => setDrawer(false)} />
        <DrawerItem icon="password" label="Change password" />
        <DrawerRow icon="lang" label="Language">
          <Tag tone="mute">English</Tag>
        </DrawerRow>
        <DrawerItem icon="currency" label="Currency" right="₹ INR" />
        <DrawerSeparator />
        <DrawerItem icon="admin" label="Admin console" external href="#admin" />
        <DrawerItem icon="signout" label="Sign out" danger />
      </Drawer>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="New debt" closeLabel="Close">
        <FieldGrid>
          <Field label="Name">
            <input />
          </Field>
          <Field label="Monthly EMI (₹)">
            <PrefixInput prefix="₹" inputMode="decimal" />
          </Field>
        </FieldGrid>
        {/* The footer of every Add form: one lime primary. */}
        <FormActions
          primary="Save"
          onPrimary={() => {
            setSheet(false);
            toast.show('Saved');
          }}
        />
      </Sheet>
    </>
  );
}
