import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AppHeader,
  ChipGroup,
  ConfirmButton,
  DeleteLink,
  Fab,
  FormActions,
  FabMenu,
  Hero,
  HeroContext,
  PageTitle,
  Meter,
  OptionCard,
  Row,
  TileGrid,
  Sheet,
  Switch,
  TabNav,
  ToastProvider,
  VBars,
  niceMax,
  useCountUp,
  useToast,
  DataTable,
} from '../src/index';
import btnStyles from '../src/components/Button.module.css';
import chipStyles from '../src/components/Chips.module.css';

afterEach(() => vi.useRealTimers());

describe('OptionCard', () => {
  it('without an icon keeps its markup: the title, then the description', () => {
    const { container } = render(
      <OptionCard pressed={false} title="Avalanche" description="Rate" />,
    );
    const card = container.querySelector('button')!;
    expect(card.className).toBe(chipStyles.opt);
    expect(card.innerHTML).toBe('<b>Avalanche</b><span>Rate</span>');
  });
  it('puts the icon before the title', () => {
    render(<OptionCard pressed={false} icon={<i />} title="Expense" description="Bills" />);
    expect(screen.getByRole('button').innerHTML).toBe('<i></i><b>Expense</b><span>Bills</span>');
  });
});

describe('ConfirmButton', () => {
  it('needs two taps, and disarms after the timeout', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onConfirm = vi.fn();
    render(
      <ConfirmButton confirmLabel="Tap again to delete" onConfirm={onConfirm}>
        Delete
      </ConfirmButton>,
    );
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Tap again to delete' })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(3600));
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Tap again to delete' }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});

function SheetHarness({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <Sheet
        open={open}
        onClose={() => {
          onClose();
          setOpen(false);
        }}
        title="Add a debt"
        closeLabel="Close"
      >
        <input aria-label="Name" />
        <input aria-label="Amount" />
      </Sheet>
    </>
  );
}

describe('Sheet', () => {
  it('focuses the first field, closes on Esc and the × button, and returns focus', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<SheetHarness onClose={onClose} />);
    const opener = screen.getByRole('button', { name: 'Open' });
    await user.click(opener);
    expect(screen.getByRole('dialog', { name: 'Add a debt' })).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.getByLabelText('Name')).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(opener).toHaveFocus();
    await user.click(opener);
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('does not pull focus away from a field the user is already typing in', async () => {
    render(<SheetHarness onClose={() => {}} />);
    act(() => screen.getByRole('button', { name: 'Open' }).click());
    const amount = screen.getByLabelText('Amount');
    act(() => amount.focus());
    await act(() => new Promise((r) => setTimeout(r, 80)));
    expect(amount).toHaveFocus();
  });
});

function NestedHarness() {
  const [outer, setOuter] = useState(true);
  const [inner, setInner] = useState(false);
  return (
    <>
      <Sheet open={outer} onClose={() => setOuter(false)} title="Outer" closeLabel="Close outer">
        <input aria-label="Amount" />
        <button onClick={() => setInner(true)}>Open inner</button>
      </Sheet>
      <Sheet open={inner} onClose={() => setInner(false)} title="Inner" closeLabel="Close inner">
        <input aria-label="Event name" />
      </Sheet>
    </>
  );
}

describe('Sheet nesting', () => {
  it('Esc closes only the topmost sheet', async () => {
    const user = userEvent.setup();
    render(<NestedHarness />);
    await user.type(screen.getByLabelText('Amount'), '12');
    await user.click(screen.getByRole('button', { name: 'Open inner' }));
    expect(screen.getByRole('dialog', { name: 'Inner' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Inner' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Amount')).toHaveValue('12');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

function ToastHarness({ onUndo }: { onUndo: () => void }) {
  const toast = useToast();
  return <button onClick={() => toast.show('Debt deleted', { onUndo })}>Delete</button>;
}

describe('Toast', () => {
  it('shows a message with Undo and hides after 5 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onUndo = vi.fn();
    render(
      <ToastProvider undoLabel="Undo">
        <ToastHarness onUndo={onUndo} />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('status')).toHaveTextContent('Debt deleted');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onUndo).toHaveBeenCalledOnce();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    act(() => vi.advanceTimersByTime(5100));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});

describe('ChipGroup', () => {
  it('marks the chosen chip pressed and reports changes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <ChipGroup
        label="Strategy"
        value="avalanche"
        onChange={onChange}
        options={[
          { value: 'avalanche', label: 'Avalanche' },
          { value: 'snowball', label: 'Snowball' },
        ]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Avalanche' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Snowball' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await user.click(screen.getByRole('button', { name: 'Snowball' }));
    expect(onChange).toHaveBeenCalledWith('snowball');
  });
  it('disabled locks every chip, and describedBy points each chip at the note', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <>
        <ChipGroup
          label="Split"
          value="equal"
          onChange={onChange}
          disabled
          describedBy="why"
          options={[
            { value: 'equal', label: 'Equal' },
            { value: 'exact', label: 'Exact' },
          ]}
        />
        <p id="why">Only the owner can change this.</p>
      </>,
    );
    const chips = screen.getAllByRole('button');
    expect(chips).toHaveLength(2);
    for (const c of chips) {
      expect(c).toBeDisabled();
      expect(c).toHaveAccessibleDescription('Only the owner can change this.');
    }
    await user.click(screen.getByRole('button', { name: 'Exact' }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('TabNav', () => {
  it('marks only the active tab as the current page', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(
      <TabNav
        label="Main"
        active="debts"
        onNavigate={onNavigate}
        items={[
          { key: 'home', label: 'Home', icon: 'home', href: '/' },
          { key: 'debts', label: 'Debts', icon: 'debts', href: '/debts' },
        ]}
      />,
    );
    expect(screen.getByRole('link', { name: 'Debts' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');
    await user.click(screen.getByRole('link', { name: 'Home' }));
    expect(onNavigate).toHaveBeenCalledWith('home');
  });
});

describe('Switch and Meter', () => {
  it('switch toggles aria-checked through onChange', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Switch label="Reminders" checked={false} onChange={onChange} />);
    expect(screen.getByRole('switch', { name: 'Reminders' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    await user.click(screen.getByRole('switch'));
    expect(onChange).toHaveBeenCalledWith(true);
  });
  it('meter clamps its value', () => {
    render(<Meter value={1.7} label="Used" />);
    expect(screen.getByRole('meter', { name: 'Used' })).toHaveAttribute('aria-valuenow', '100');
  });
});

describe('DataTable', () => {
  it('labels cells for the stacked phone layout', () => {
    render(
      <DataTable
        rowKey={(r) => r.n}
        rows={[{ n: 'A', v: 1 }]}
        columns={[
          { key: 'n', header: 'Name', cell: (r) => r.n },
          { key: 'v', header: 'Total', cell: (r) => r.v, align: 'right' },
        ]}
      />,
    );
    expect(screen.getByRole('cell', { name: '1' })).toHaveAttribute('data-l', 'Total');
  });
});

describe('niceMax', () => {
  it('rounds up to tidy axis values', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(1)).toBe(1);
    expect(niceMax(1.2)).toBe(1.5);
    expect(niceMax(730000)).toBe(800000);
    expect(niceMax(9100)).toBe(10000);
  });
});

describe('useCountUp', () => {
  it('shows the final value straight away when motion is reduced', () => {
    const mm = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...mm(q), matches: true })) as typeof window.matchMedia;
    try {
      const { result } = renderHook(() => useCountUp(4200));
      expect(result.current).toBe(4200);
    } finally {
      window.matchMedia = mm;
    }
  });
  it('starts from zero and ends on the value', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    const { result } = renderHook(() => useCountUp(1000, 50));
    expect(result.current).toBe(0);
    act(() => vi.advanceTimersByTime(30));
    expect(result.current).toBeGreaterThan(0);
    expect(result.current).toBeLessThan(1000);
    act(() => vi.advanceTimersByTime(100));
    expect(result.current).toBe(1000);
  });
});

function UndoChain() {
  const toast = useToast();
  return (
    <button onClick={() => toast.show('Deleted', { onUndo: () => toast.show('Saved') })}>
      Remove
    </button>
  );
}

describe('Toast undo chaining', () => {
  it('keeps a toast that the undo handler shows', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider undoLabel="Undo">
        <UndoChain />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
  });
});

describe('AppHeader', () => {
  it('makes the app name a link home when homeHref is given', () => {
    render(<AppHeader appName="Debt-Free Tracker" homeHref="/" homeLabel="Home" />);
    const link = screen.getByRole('link', { name: 'Debt-Free Tracker' });
    expect(link.getAttribute('href')).toBe('/');
    expect(link.getAttribute('title')).toBe('Home');
  });
  it('uses the given link component', () => {
    const Spy = vi.fn((p: { href: string; children: React.ReactNode; className?: string }) => (
      <a data-spy href={p.href} className={p.className}>
        {p.children}
      </a>
    ));
    render(<AppHeader appName="Admin" homeHref="/" linkComponent={Spy} />);
    expect(screen.getByRole('link', { name: 'Admin' }).hasAttribute('data-spy')).toBe(true);
  });
  it('keeps the app name as plain text without homeHref', () => {
    render(<AppHeader appName="Debt-Free Tracker" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Debt-Free Tracker')).toBeTruthy();
  });
});

describe('Fab', () => {
  it('calls onClick', async () => {
    const onClick = vi.fn();
    render(<Fab label="Add" onClick={onClick} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Add' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('FabMenu', () => {
  const setup = (onSelect = vi.fn()) => {
    const user = userEvent.setup();
    render(
      <FabMenu
        label="Add to project"
        items={[
          { id: 'a', label: 'Add expense', onSelect },
          { id: 'b', label: 'New order', onSelect: () => {} },
        ]}
      />,
    );
    return { user, fab: screen.getByRole('button', { name: 'Add to project' }) };
  };

  it('is closed at first', () => {
    const { fab } = setup();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(fab).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens with the first item focused', async () => {
    const { user, fab } = setup();
    await user.click(fab);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(fab).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitem', { name: 'Add expense' })).toHaveFocus();
  });

  it('Esc closes it and focuses the +', async () => {
    const { user, fab } = setup();
    await user.click(fab);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(fab).toHaveFocus();
    expect(fab).toHaveAttribute('aria-expanded', 'false');
    expect(document.querySelector('[aria-hidden][class*=dim]')).toBeNull();
  });

  it('a click inside keeps it open; a click on the dim closes it and focuses the +', async () => {
    const { user, fab } = setup();
    await user.click(fab);
    await user.click(screen.getByRole('menu'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    const dim = screen.getByRole('menu').previousElementSibling as Element;
    expect(dim.className).toMatch(/dim/);
    await user.click(dim);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(fab).toHaveFocus();
  });

  it('an item closes the menu and has the + focused when onSelect runs', async () => {
    let focused: Element | null = null;
    const onSelect = vi.fn(() => {
      focused = document.activeElement;
    });
    const { user, fab } = setup(onSelect);
    await user.click(fab);
    await user.click(screen.getByRole('menuitem', { name: 'Add expense' }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(focused).toBe(fab);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('Esc after choosing an item that opens a Sheet closes only the Sheet', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <FabMenu
            label="Add to project"
            items={[{ id: 'a', label: 'Add expense', onSelect: () => setOpen(true) }]}
          />
          <Sheet
            open={open}
            onClose={() => {
              onClose();
              setOpen(false);
            }}
            title="Sheet"
            closeLabel="Close"
          >
            <input aria-label="Amount" />
          </Sheet>
        </>
      );
    }
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Add to project' }));
    await user.click(screen.getByRole('menuitem', { name: 'Add expense' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});

describe('DeleteLink', () => {
  it('arms on the first tap, deletes on the second, disarms after 3.5 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onConfirm = vi.fn();
    render(
      <DeleteLink confirmLabel="Tap again to delete" onConfirm={onConfirm}>
        Delete
      </DeleteLink>,
    );
    const btn = screen.getByRole('button', { name: 'Delete' });
    expect(btn).toHaveAttribute('type', 'button');
    await user.click(btn);
    expect(onConfirm).not.toHaveBeenCalled();
    const armed = screen.getByRole('button', { name: 'Tap again to delete' });
    expect(btnStyles.armed).toBeTruthy();
    expect(armed).not.toHaveClass(btnStyles.armed!);
    await user.click(armed);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('button', { name: 'Tap again to delete' })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(3500));
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
  it('disarms when disabled, so enabling it again needs two taps', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const link = (disabled: boolean) => (
      <DeleteLink confirmLabel="Tap again to delete" onConfirm={onConfirm} disabled={disabled}>
        Delete
      </DeleteLink>
    );
    const { rerender } = render(link(false));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('button', { name: 'Tap again to delete' })).toBeInTheDocument();
    rerender(link(true));
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    rerender(link(false));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe('FormActions', () => {
  it('Add: one submit button, no Delete', () => {
    render(<FormActions primary="Create event" />);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toHaveAttribute('type', 'submit');
    expect(buttons[0]).toHaveAccessibleName('Create event');
  });
  it('Edit: Save changes then Delete, and no Cancel', () => {
    render(
      <FormActions
        primary="Save changes"
        onDelete={() => {}}
        deleteLabel="Delete"
        confirmLabel="Tap again to delete"
        note="Spends stay."
      />,
    );
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Save changes',
      'Delete',
    ]);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    const note = screen.getByText('Spends stay.');
    const del = screen.getByRole('button', { name: 'Delete' });
    expect(note.compareDocumentPosition(del) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it('deleteDisabled disables only the Delete link', () => {
    render(
      <FormActions
        primary="Save changes"
        onDelete={() => {}}
        deleteLabel="Delete"
        confirmLabel="Tap again to delete"
        deleteDisabled
      />,
    );
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });
  it('the note is about deleting: not shown without Delete', () => {
    render(<FormActions primary="Create event" note="Spends stay." />);
    expect(screen.queryByText('Spends stay.')).toBeNull();
  });
  it('read-only: no buttons', () => {
    render(<FormActions />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
  it('busy disables the primary', () => {
    render(<FormActions primary="Save" busy />);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });
  it('onPrimary makes the primary a plain button', async () => {
    const onPrimary = vi.fn();
    render(<FormActions primary="Save" onPrimary={onPrimary} />);
    const btn = screen.getByRole('button', { name: 'Save' });
    expect(btn).toHaveAttribute('type', 'button');
    await userEvent.click(btn);
    expect(onPrimary).toHaveBeenCalledTimes(1);
  });
});

describe('VBars', () => {
  const bars = [{ label: 'Nov', value: 30 }];
  it('without display draws only the bar and its label', () => {
    const { container } = render(<VBars label="Spent" bars={bars} />);
    const col = screen.getByRole('img', { name: 'Spent' }).firstElementChild!;
    expect([...col.children].map((e) => e.tagName)).toEqual(['I', 'SPAN']);
    expect(container.querySelector('i')!.style.height).toBe('100%');
  });
  it('with display puts the text above the bar', () => {
    render(<VBars label="Spent" bars={[{ ...bars[0]!, display: '₹30' }]} />);
    const col = screen.getByRole('img', { name: 'Spent' }).firstElementChild!;
    expect(col.firstElementChild).toHaveTextContent('₹30');
    expect(col).toHaveTextContent('₹30Nov');
  });
});

describe('redesign components', () => {
  it('segmented chips are a group with one pressed option', () => {
    render(
      <ChipGroup
        variant="segmented"
        label="View"
        value="all"
        onChange={() => {}}
        options={[
          { value: 'due', label: 'Overdue' },
          { value: 'all', label: 'All debts' },
        ]}
      />,
    );
    const group = screen.getByRole('group', { name: 'View' });
    expect(group.className).toContain(chipStyles.segmented);
    expect(screen.getByRole('button', { name: 'All debts' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(screen.getByRole('button', { name: 'Overdue' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
  });

  it('a row action runs on its own, never the row', async () => {
    const open = vi.fn();
    const paid = vi.fn();
    render(<Row title="Rent" onClick={open} action={<button onClick={paid}>Mark paid</button>} />);
    await userEvent.click(screen.getByRole('button', { name: 'Mark paid' }));
    expect(paid).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });

  it('a tile grid is one named button per item', async () => {
    const go = vi.fn();
    render(
      <TileGrid label="Money" items={[{ key: 'a', icon: 'card', label: 'Cards', onClick: go }]} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cards' }));
    expect(go).toHaveBeenCalled();
  });
});

describe('Hero', () => {
  it('has the one h1, the back link and the headline figure', () => {
    render(<Hero title="Spending" back={{ href: '/more', label: 'More' }} big="₹500" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Spending' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /More/ }).getAttribute('href')).toBe('/more');
    expect(screen.getByTestId('hero').textContent).toContain('₹500');
  });

  it("takes the frame's actions and puts its banners after itself", () => {
    render(
      <HeroContext.Provider
        value={{ actions: <button>Add</button>, banners: <p>You are offline</p> }}
      >
        <PageTitle lead="Keep a copy">Your data</PageTitle>
      </HeroContext.Provider>,
    );
    const hero = screen.getByTestId('hero');
    expect(hero.contains(screen.getByRole('button', { name: 'Add' }))).toBe(true);
    expect(hero.contains(screen.getByText('You are offline'))).toBe(false);
    expect(hero.textContent).toContain('Keep a copy');
    expect(hero.compareDocumentPosition(screen.getByText('You are offline'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
});
