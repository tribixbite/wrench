<script lang="ts">
  import { Users, List, Mail, Calendar, Shield } from 'lucide-svelte';

  type MemberDot = 'active' | 'ending' | 'inactive' | 'none';
  interface DotStatus {
    dot: MemberDot;
    detail: string;
  }

  interface WaitlistEntry {
    id: string;
    email: string;
    name: string | null;
    createdAt: Date | null;
    membership: DotStatus | null;
  }

  interface UserRow {
    id: string;
    name: string;
    email: string;
    role: string;
    createdAt: Date | null;
    membership: DotStatus | null;
  }

  interface Props {
    data: {
      waitlistEntries: WaitlistEntry[];
      allUsers: UserRow[];
      membershipTally: { active: number; ending: number; inactive: number } | null;
    };
  }

  const { data }: Props = $props();

  const DOT_LABEL: Record<MemberDot, string> = {
    active: 'Active',
    ending: 'Ending',
    inactive: 'Inactive',
    none: 'No membership'
  };

  function formatDate(d: Date | null): string {
    if (!d) return '—';
    return new Date(d).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  }

  type Tab = 'waitlist' | 'users';
  let activeTab = $state<Tab>('waitlist');
  const TAB_ORDER: Tab[] = ['waitlist', 'users'];

  /** Left/Right arrow keys move between tabs; Home/End jump to ends. */
  function onTabKeydown(e: KeyboardEvent) {
    const idx = TAB_ORDER.indexOf(activeTab);
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = (idx + 1) % TAB_ORDER.length;
    else if (e.key === 'ArrowLeft') next = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TAB_ORDER.length - 1;
    if (next === null) return;
    e.preventDefault();
    activeTab = TAB_ORDER[next];
    const el = document.getElementById(`admin-tab-${activeTab}`);
    el?.focus();
  }
</script>

<svelte:head>
  <title>Admin — Wrench Club</title>
  <meta name="robots" content="noindex" />
</svelte:head>

{#snippet memberDot(m: DotStatus | null)}
  {#if m}
    <span class="dot dot-{m.dot}" title={m.detail} aria-hidden="true"></span>
    <span class="sr-only">{DOT_LABEL[m.dot]}: {m.detail}.</span>
  {/if}
{/snippet}

<div class="admin">
  <div class="admin-header">
    <div>
      <p class="admin-label">Admin Panel</p>
      <h1 class="admin-title font-display">Waitlist &amp; Members</h1>
    </div>
    <div class="stats-row">
      <div class="stat-pill">
        <List size={14} />
        <span>{data.waitlistEntries.length} waitlist</span>
      </div>
      <div class="stat-pill">
        <Users size={14} />
        <span>{data.allUsers.length} members</span>
      </div>
    </div>
  </div>

  <!-- Membership tally (everyone with a membership in Square, not just people listed here) -->
  {#if data.membershipTally}
    <div class="tally" aria-label="Memberships in Square">
      <span class="tally-item" title="Active and renewing">
        <span class="dot dot-active" aria-hidden="true"></span>
        <strong>{data.membershipTally.active}</strong> active
      </span>
      <span class="tally-item" title="Cancelled but still paid up, or paused">
        <span class="dot dot-ending" aria-hidden="true"></span>
        <strong>{data.membershipTally.ending}</strong> ending
      </span>
      <span class="tally-item" title="Membership cancelled or expired">
        <span class="dot dot-inactive" aria-hidden="true"></span>
        <strong>{data.membershipTally.inactive}</strong> inactive
      </span>
      <span class="tally-legend">
        <span class="dot dot-none" aria-hidden="true"></span> never had one · hover a dot for details
      </span>
    </div>
  {:else}
    <p class="tally-error">Membership status unavailable right now (couldn't reach Square). Refresh to try again.</p>
  {/if}

  <!-- Tabs -->
  <div class="tabs" role="tablist" aria-label="Admin sections" onkeydown={onTabKeydown}>
    <button
      id="admin-tab-waitlist"
      role="tab"
      aria-selected={activeTab === 'waitlist'}
      aria-controls="admin-panel-waitlist"
      tabindex={activeTab === 'waitlist' ? 0 : -1}
      class="tab"
      class:active={activeTab === 'waitlist'}
      onclick={() => (activeTab = 'waitlist')}
    >
      <List size={15} /> Waitlist ({data.waitlistEntries.length})
    </button>
    <button
      id="admin-tab-users"
      role="tab"
      aria-selected={activeTab === 'users'}
      aria-controls="admin-panel-users"
      tabindex={activeTab === 'users' ? 0 : -1}
      class="tab"
      class:active={activeTab === 'users'}
      onclick={() => (activeTab = 'users')}
    >
      <Users size={15} /> Members ({data.allUsers.length})
    </button>
  </div>

  <!-- Waitlist Table -->
  {#if activeTab === 'waitlist'}
    <div
      id="admin-panel-waitlist"
      role="tabpanel"
      aria-labelledby="admin-tab-waitlist"
      class="table-wrap card"
    >
      {#if data.waitlistEntries.length === 0}
        <div class="empty">
          <Mail size={32} style="color: var(--text-muted); margin-bottom: 0.75rem;" />
          <p>No waitlist entries yet.</p>
        </div>
      {:else}
        <div class="table-scroll">
          <table class="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Email</th>
                <th>Name</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {#each data.waitlistEntries as entry, i}
                <tr>
                  <td class="row-num">{i + 1}</td>
                  <td class="dot-cell">
                    {@render memberDot(entry.membership)}
                    <a href="mailto:{entry.email}" class="email-link">{entry.email}</a>
                  </td>
                  <td class="name-cell">{entry.name ?? '—'}</td>
                  <td class="date-cell">
                    <Calendar size={12} style="display:inline;margin-right:4px;opacity:0.5;" />
                    {formatDate(entry.createdAt)}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>
  {/if}

  <!-- Users Table -->
  {#if activeTab === 'users'}
    <div
      id="admin-panel-users"
      role="tabpanel"
      aria-labelledby="admin-tab-users"
      class="table-wrap card"
    >
      {#if data.allUsers.length === 0}
        <div class="empty">
          <Users size={32} style="color: var(--text-muted); margin-bottom: 0.75rem;" />
          <p>No registered members yet.</p>
        </div>
      {:else}
        <div class="table-scroll">
          <table class="table">
            <thead>
              <tr>
                <th>#</th>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Registered</th>
              </tr>
            </thead>
            <tbody>
              {#each data.allUsers as user, i}
                <tr>
                  <td class="row-num">{i + 1}</td>
                  <td class="name-cell dot-cell">
                    {@render memberDot(user.membership)}
                    {user.name}
                  </td>
                  <td>
                    <a href="mailto:{user.email}" class="email-link">{user.email}</a>
                  </td>
                  <td>
                    <span class="role-badge" class:admin={user.role === 'admin'}>
                      {#if user.role === 'admin'}<Shield size={11} />{/if}
                      {user.role}
                    </span>
                  </td>
                  <td class="date-cell">
                    <Calendar size={12} style="display:inline;margin-right:4px;opacity:0.5;" />
                    {formatDate(user.createdAt)}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .admin {
    padding: 2.5rem;
    max-width: 900px;
    margin: 0 auto;
  }

  @media (max-width: 768px) {
    .admin { padding: 1.5rem 1.25rem; }
  }

  .admin-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    margin-bottom: 2rem;
  }

  .admin-label {
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: var(--accent);
    margin: 0 0 0.25rem;
  }

  .admin-title {
    font-size: 2rem;
    font-weight: 900;
    color: var(--text-primary);
    line-height: 1;
    margin: 0;
  }

  .stats-row {
    display: flex;
    gap: 0.75rem;
    flex-wrap: wrap;
    align-items: center;
  }

  .stat-pill {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    padding: 0.375rem 0.875rem;
    border-radius: 999px;
  }

  /* Membership dots + tally */
  .dot {
    display: inline-block;
    width: 0.625rem;
    height: 0.625rem;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .dot-active { background: #22c55e; box-shadow: 0 0 0 3px rgb(34 197 94 / 0.18); }
  .dot-ending { background: #eab308; box-shadow: 0 0 0 3px rgb(234 179 8 / 0.18); }
  .dot-inactive { background: #ef4444; box-shadow: 0 0 0 3px rgb(239 68 68 / 0.18); }
  .dot-none { background: var(--text-muted); opacity: 0.55; }

  .dot-cell {
    white-space: nowrap;
  }
  .dot-cell .dot {
    margin-right: 0.5rem;
    vertical-align: middle;
    cursor: help;
  }

  .tally {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 1.25rem;
    margin: -1rem 0 1.5rem;
    font-size: 0.875rem;
    color: var(--text-secondary);
  }
  .tally-item {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
  }
  .tally-item strong {
    color: var(--text-primary);
    font-variant-numeric: tabular-nums;
  }
  .tally-legend {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.8125rem;
    color: var(--text-muted);
  }
  .tally-error {
    margin: -1rem 0 1.5rem;
    font-size: 0.8125rem;
    color: var(--text-muted);
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  /* Tabs */
  .tabs {
    display: flex;
    gap: 0.25rem;
    margin-bottom: 1.25rem;
    border-bottom: 1px solid var(--border);
    padding-bottom: 0;
  }

  .tab {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.625rem 1rem;
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--text-muted);
    background: none;
    border: none;
    border-bottom: 2px solid transparent;
    cursor: pointer;
    transition: color 0.15s, border-color 0.15s;
    margin-bottom: -1px;
  }

  .tab:hover { color: var(--text-secondary); }

  .tab.active {
    color: var(--text-primary);
    border-bottom-color: var(--accent);
  }

  /* Table */
  .table-wrap {
    padding: 0;
    overflow: hidden;
  }

  .empty {
    padding: 3rem 2rem;
    text-align: center;
    color: var(--text-muted);
    font-size: 0.9375rem;
  }

  .table-scroll {
    overflow-x: auto;
  }

  .table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.875rem;
  }

  .table th {
    text-align: left;
    padding: 0.875rem 1.25rem;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-muted);
    border-bottom: 1px solid var(--border);
    white-space: nowrap;
  }

  .table td {
    padding: 0.875rem 1.25rem;
    color: var(--text-secondary);
    border-bottom: 1px solid var(--border);
    vertical-align: middle;
  }

  .table tbody tr:last-child td {
    border-bottom: none;
  }

  .table tbody tr:hover td {
    background: var(--bg-elevated);
  }

  .row-num {
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
    width: 40px;
  }

  .name-cell { color: var(--text-primary); font-weight: 500; }

  .email-link {
    color: var(--accent);
    text-decoration: none;
  }
  .email-link:hover { text-decoration: underline; }

  .date-cell {
    white-space: nowrap;
    font-size: 0.8125rem;
  }

  .role-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: capitalize;
    padding: 0.2rem 0.6rem;
    border-radius: 999px;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    color: var(--text-muted);
  }

  .role-badge.admin {
    background: var(--accent-muted);
    border-color: var(--accent-border);
    color: var(--accent);
  }
</style>
