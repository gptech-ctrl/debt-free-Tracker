import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AppHeader,
  ChipGroup,
  ConfirmButton,
  Fab,
  FabMenu,
  Meter,
  Sheet,
  Switch,
  TabNav,
  ToastProvider,
  niceMax,
  useCountUp,
  useToast,
  DataTable,
} from '../src/index';

afterEach(() => vi.useRealTimers());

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
