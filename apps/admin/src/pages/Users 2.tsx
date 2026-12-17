import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ADMIN_PAGE_SIZE,
  avatarUrl,
  fetchAdminUsers,
  usersCsv,
  type AdminFilter,
  type AdminUserRow,
} from '@dft/api';
import { formatDate } from '@dft/core';
import {
  Avatar,
  Button,
  ChipGroup,
  DataTable,
  PageTitle,
  Tag,
  useToast,
  type Column,
} from '@dft/ui';
import { useI18n } from '../lib/i18n';
import { formatMoney } from '../lib/money';
import { relDay } from '../lib/format';
import { supabase } from '../lib/supabase';
import styles from '../admin.module.css';
import { errorKey } from '../lib/errors';

/** Users list with search, filters and CSV copy (§8.3). */
export function Users() {
  const { t, lang } = useI18n();
  const nav = useNavigate();
  const toast = useToast();
  const [q, setQ] = useState('');
  // Search once typing pauses, not on every key.
  const [search, setSearch] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setSearch(q.trim()), 300);
    return () => clearTimeout(id);
  }, [q]);
  const [filter, setFilter] = useState<AdminFilter>('all');
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [search, filter]);
  const { data: rows = [] } = useQuery({
    queryKey: ['admin', 'users', search, filter, page],
    queryFn: () =>
      fetchAdminUsers(supabase!, search, filter, {
        limit: ADMIN_PAGE_SIZE,
        offset: page * ADMIN_PAGE_SIZE,
      }),
    placeholderData: (prev) => prev,
  });
  const total = rows[0] ? Number(rows[0].total_count) : 0;
  const matches = rows[0] ? Number(rows[0].match_count) : 0;
  const from = rows.length ? page * ADMIN_PAGE_SIZE + 1 : 0;
  const to = page * ADMIN_PAGE_SIZE + rows.length;

  const cols: Column<AdminUserRow>[] = [
    {
      key: 'user',
      header: t('ad_c_user'),
      cell: (u) => (
        <button type="button" className={styles.who} onClick={() => nav(`/users/${u.id}`)}>
          <Avatar name={u.full_name} src={avatarUrl(supabase!, u.avatar_path)} size={34} />
          <span style={{ minWidth: 0 }}>
            <b>{u.full_name}</b>
            <span className="small muted" style={{ overflowWrap: 'anywhere' }}>
              {u.email}
            </span>
          </span>
        </button>
      ),
    },
    {
      key: 'mobile',
      header: t('ad_c_mobile'),
      stackLabel: t('ad_c_mobile'),
      cell: (u) => (u.phone ? `+91 ${u.phone}` : '—'),
    },
    {
      key: 'joined',
      header: t('ad_c_joined'),
      stackLabel: t('ad_c_joined'),
      cell: (u) => formatDate(new Date(u.created_at), lang),
    },
    {
      key: 'last',
      header: t('ad_c_last'),
      stackLabel: t('ad_c_last'),
      cell: (u) => relDay(t, u.last_active_at),
    },
    {
      key: 'owes',
      header: t('ad_c_owes'),
      stackLabel: t('ad_c_owes'),
      align: 'right',
      cell: (u) => <span className="num">{formatMoney(Number(u.owes))}</span>,
    },
    {
      key: 'status',
      header: t('ad_c_status'),
      stackLabel: t('ad_c_status'),
      cell: (u) => (
        <span className={styles.tags}>
          {u.role === 'admin' && <Tag>{t('role_admin')}</Tag>}
          {u.disabled ? (
            <Tag tone="red">{t('us_disabled')}</Tag>
          ) : u.is_demo ? (
            <Tag tone="mute">{t('ad_demo')}</Tag>
          ) : (
            <Tag tone="ok">{t('ad_active')}</Tag>
          )}
        </span>
      ),
    },
  ];

  async function copyCsv() {
    try {
      // Every user that matches, not just this page.
      const all = await fetchAdminUsers(supabase!, search, filter, { limit: 5000, offset: 0 });
      await navigator.clipboard.writeText(usersCsv(all));
      toast.show(t('copied'));
    } catch (e) {
      toast.show(t(errorKey(e)));
    }
  }

  return (
    <>
      <div className={styles.toolbar}>
        <PageTitle>{t('ad_users')}</PageTitle>
        <Button size="sm" onClick={() => void copyCsv()}>
          {t('ad_csv')}
        </Button>
      </div>
      <input
        type="search"
        className={styles.search}
        value={q}
        placeholder={t('ad_search')}
        aria-label={t('ad_search')}
        onChange={(e) => setQ(e.target.value)}
      />
      <ChipGroup
        label={t('ad_c_status')}
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: t('ad_f_all') },
          { value: 'active', label: t('ad_f_active') },
          { value: 'admins', label: t('ad_f_admin') },
          { value: 'disabled', label: t('ad_f_disabled') },
          { value: 'demo', label: t('ad_f_demo') },
        ]}
      />
      <p className="small muted" aria-live="polite">
        {t('ad_range', { from, to, n: matches })}
        {matches !== total && ` · ${t('ad_all_users', { n: total })}`}
      </p>
      <DataTable columns={cols} rows={rows} rowKey={(u) => u.id} caption={t('ad_users')} />
      {matches > ADMIN_PAGE_SIZE && (
        <div className={styles.pager}>
          <Button size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            {t('ad_prev')}
          </Button>
          <Button size="sm" disabled={to >= matches} onClick={() => setPage((p) => p + 1)}>
            {t('ad_next')}
          </Button>
        </div>
      )}
    </>
  );
}
