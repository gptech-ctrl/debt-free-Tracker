import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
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

/** Users list with search, filters and CSV copy (§8.3). */
export function Users() {
  const { t, lang } = useI18n();
  const nav = useNavigate();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<AdminFilter>('all');
  const { data: rows = [] } = useQuery({
    queryKey: ['admin', 'users', q.trim(), filter],
    queryFn: () => fetchAdminUsers(supabase!, q.trim(), filter),
    placeholderData: (prev) => prev,
  });
  const total = rows[0] ? Number(rows[0].total_count) : 0;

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
      await navigator.clipboard.writeText(usersCsv(rows));
      toast.show(t('copied'));
    } catch {
      toast.show(t('err_generic'));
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
      <p className="small muted">
        {rows.length} / {total || rows.length}
      </p>
      <DataTable columns={cols} rows={rows} rowKey={(u) => u.id} caption={t('ad_users')} />
    </>
  );
}
