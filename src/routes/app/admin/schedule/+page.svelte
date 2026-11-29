<script lang="ts">
  import { ChevronLeft, ChevronRight } from 'lucide-svelte';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
  }
  const { data }: Props = $props();

  const s = $derived(data.schedule);
  const view = $derived(data.view);

  /* ── Bay colours — one per bay, same in both views ────────────────────── */
  // [fill, text] — text colour picked for contrast on the fill.
  const PALETTE: Array<[string, string]> = [
    ['#ef4444', '#ffffff'], // Bay 1 — red
    ['#f59e0b', '#1a1a1a'], // Bay 2 — amber
    ['#22c55e', '#0f2a17'], // Bay 3 — green
    ['#3b82f6', '#ffffff'], // Bay 4 — blue
    ['#a855f7', '#ffffff'], // Bay 5 — purple
    ['#14b8a6', '#062b27'] // Bay 6 — teal
  ];
  const OTHER: [string, string] = ['#808080', '#ffffff'];
  const colorFor = (bayId: number | null) => (bayId ? PALETTE[(bayId - 1) % PALETTE.length] : OTHER);

  /* ── Period being shown ───────────────────────────────────────────────── */
  const days = $derived(s ? (view === 'day' ? s.days.filter((d) => d.key === data.date) : s.days) : []);
  const dayKeys = $derived(new Set(days.map((d) => d.key)));
  const shown = $derived(s ? s.bookings.filter((b) => dayKeys.has(b.dateKey)) : []);

  const rows = $derived(s ? s.bayTotals : []);
  const minutesFor = (bayId: number | null) =>
    shown.filter((b) => b.bayId === bayId).reduce((n, b) => n + b.minutes, 0);
  const totalMinutes = $derived(shown.reduce((n, b) => n + b.minutes, 0));

  /* ── Time window: open hours from Square (earliest open → latest close of the
        days shown), widened only if a booking falls outside them ──────── */
  const win = $derived.by(() => {
    const open = days.filter((d) => d.openMin !== null && d.closeMin !== null);
    let start = open.length ? Math.min(...open.map((d) => d.openMin as number)) : 10 * 60;
    let end = open.length ? Math.max(...open.map((d) => d.closeMin as number)) : 20 * 60;
    // keep whole hours so there's exactly one slot line per hour
    start = Math.floor(start / 60) * 60;
    end = Math.ceil(end / 60) * 60;
    for (const b of shown) {
      start = Math.min(start, Math.floor(b.startMin / 60) * 60);
      end = Math.max(end, Math.min(24 * 60, Math.ceil((b.startMin + b.minutes) / 60) * 60));
    }
    return { start, end, len: end - start };
  });
  const hourTicks = $derived(
    Array.from({ length: win.len / 60 + 1 }, (_, i) => win.start / 60 + i)
  );

  function pos(b: { startMin: number; minutes: number }) {
    const from = Math.max(b.startMin, win.start);
    const to = Math.min(b.startMin + b.minutes, win.end);
    return {
      left: ((from - win.start) / win.len) * 100,
      width: Math.max(((to - from) / win.len) * 100, 0.6)
    };
  }

  function hourLabel(h: number): string {
    const hh = h % 24;
    if (hh === 0) return '12a';
    if (hh === 12) return '12p';
    return hh < 12 ? `${hh}a` : `${hh - 12}p`;
  }

  /** Minutes after midnight → "10:00am" */
  function clock(min: number): string {
    const m = Math.max(0, Math.min(min, 24 * 60));
    const h24 = Math.floor(m / 60) % 24;
    const mm = String(m % 60).padStart(2, '0');
    const suffix = h24 < 12 || m === 24 * 60 ? 'am' : 'pm';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${mm}${suffix}`;
  }

  /** A bay's booked time ranges for one day — overlapping/back-to-back bookings merged. */
  function ranges(list: { startMin: number; minutes: number }[]): string[] {
    const spans = list
      .map((b) => [b.startMin, b.startMin + b.minutes] as [number, number])
      .sort((a, b) => a[0] - b[0]);
    const merged: Array<[number, number]> = [];
    for (const [from, to] of spans) {
      const last = merged[merged.length - 1];
      if (last && from <= last[1]) last[1] = Math.max(last[1], to);
      else merged.push([from, to]);
    }
    return merged.map(([from, to]) => `${clock(from)} – ${clock(to)}`);
  }

  function hours(min: number): string {
    const h = min / 60;
    return `${Number.isInteger(h) ? h : h.toFixed(1)} hr`;
  }

  /* "Now" marker on today's track */
  const nowMin = $derived.by(() => {
    if (!s) return null;
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Detroit', hourCycle: 'h23', hour: '2-digit', minute: '2-digit'
    }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
    const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
    const min = h * 60 + m;
    return min >= win.start && min <= win.end ? ((min - win.start) / win.len) * 100 : null;
  });

  const title = $derived.by(() => {
    if (!s) return '';
    if (view === 'week') return s.weekLabel;
    const [y, m, d] = data.date.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
      weekday: 'long', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'
    });
  });

  /** Divider positions (%) between hourly slots — one slot per hour in the window. */
  const hourLines = $derived(
    Array.from({ length: win.len / 60 - 1 }, (_, i) => ((i + 1) / (win.len / 60)) * 100)
  );

  /** Shaded "closed" stretches of a day's track (outside its own open hours). */
  function closedSpans(d: { openMin: number | null; closeMin: number | null }) {
    if (d.openMin === null || d.closeMin === null) return [{ left: 0, width: 100 }];
    const spans = [];
    if (d.openMin > win.start) spans.push({ left: 0, width: ((d.openMin - win.start) / win.len) * 100 });
    if (d.closeMin < win.end) {
      const left = ((d.closeMin - win.start) / win.len) * 100;
      spans.push({ left, width: 100 - left });
    }
    return spans;
  }

  const openLabel = (d: { openMin: number | null; closeMin: number | null }) =>
    d.openMin === null || d.closeMin === null ? 'Closed' : `Open ${clock(d.openMin)} – ${clock(d.closeMin)}`;

  const href = (v: string, date: string) => `?view=${v}&date=${date}`;
  const bookingsOn = (bayId: number | null, key: string) =>
    shown.filter((b) => b.bayId === bayId && b.dateKey === key);
</script>

<svelte:head>
  <title>Bay Schedule — Wrench Club Admin</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="schedule">
  <div class="head">
    <div>
      <p class="label">Admin Panel</p>
      <h1 class="title font-display">Bay Schedule</h1>
    </div>
    <div class="controls">
      <div class="seg" role="group" aria-label="View">
        <a class:active={view === 'day'} aria-current={view === 'day' ? 'true' : undefined} href={href('day', data.date)}>Day</a>
        <a class:active={view === 'week'} aria-current={view === 'week' ? 'true' : undefined} href={href('week', data.date)}>Week</a>
      </div>
      <div class="nav">
        <a class="nav-btn" href={href(view, data.nav.prev)} aria-label="Previous {view}"><ChevronLeft size={18} /></a>
        <a class="nav-btn" href={href(view, data.nav.next)} aria-label="Next {view}"><ChevronRight size={18} /></a>
        <a class="today-btn" href="?view={view}">Today</a>
      </div>
    </div>
  </div>

  <div class="subhead">
    <h2 class="period">
      {title}
      {#if view === 'day' && days[0]}<span class="open-hours">{openLabel(days[0])}</span>{/if}
    </h2>
    <p class="period-total"><strong>{hours(totalMinutes)}</strong> booked across all bays</p>
  </div>

  {#if data.error}
    <div class="card empty">{data.error}</div>
  {:else if s}
    <div class="card timeline-wrap">
      {#if view === 'day'}
        <!-- ── Day: one big timeline ─────────────────────────────────── -->
        <div class="tl day" style="--hours: {win.len / 60}">
          <div class="tl-row axis">
            <div class="tl-label"></div>
            <div class="tl-track axis-track">
              {#each hourTicks as h, i}
                <span class="tick" style="left: {(i / (hourTicks.length - 1)) * 100}%">{hourLabel(h)}</span>
              {/each}
            </div>
            <div class="tl-times head-times">Booked</div>
          </div>
          {#each rows as bay (bay.label)}
            {@const [fill, ink] = colorFor(bay.bayId)}
            {@const list = bookingsOn(bay.bayId, data.date)}
            {@const used = minutesFor(bay.bayId)}
            <div class="tl-row">
              <div class="tl-label"><span class="swatch" style="background: {fill}"></span>{bay.label}</div>
              <div class="tl-track grid">
                {#each hourLines as left}
                  <div class="hline" style="left: {left}%" aria-hidden="true"></div>
                {/each}
                {#each closedSpans(days[0]) as c}
                  <div class="closed" style="left: {c.left}%; width: {c.width}%" aria-hidden="true"></div>
                {/each}
                {#each list as b (b.id)}
                  {@const p = pos(b)}
                  <div
                    class="bar"
                    style="left: {p.left}%; width: {p.width}%; background: {fill}; color: {ink}"
                    title="{bay.label} · {b.startLabel}–{b.endLabel} · {b.customerName}"
                  >
                    <span class="bar-text">{b.customerName} · {b.startLabel}–{b.endLabel}</span>
                  </div>
                {/each}
                {#if data.date === s.todayKey && nowMin !== null}
                  <div class="now" style="left: {nowMin}%" aria-hidden="true"></div>
                {/if}
              </div>
              <div class="tl-times" class:zero={used === 0}>
                {#each ranges(list) as r}
                  <span class="range">{r}</span>
                {:else}
                  <span class="range">Available</span>
                {/each}
                {#if used > 0}<span class="range-hours">{hours(used)}</span>{/if}
              </div>
            </div>
          {/each}
        </div>
      {:else}
        <!-- ── Week: each bay row has 7 mini timelines ───────────────── -->
        <div class="tl week" style="--hours: {win.len / 60}">
          <div class="tl-row axis">
            <div class="tl-label"></div>
            <div class="week-days">
              {#each days as d (d.key)}
                <a class="day-head" class:today={d.key === s.todayKey} href={href('day', d.key)} title="Open {d.weekday} {d.label}">
                  <span class="wd">{d.weekday}</span> {d.label}
                </a>
              {/each}
            </div>
            <div class="tl-total"></div>
          </div>
          {#each rows as bay (bay.label)}
            {@const [fill, ink] = colorFor(bay.bayId)}
            {@const used = minutesFor(bay.bayId)}
            <div class="tl-row">
              <div class="tl-label"><span class="swatch" style="background: {fill}"></span>{bay.label}</div>
              <div class="week-days">
                {#each days as d (d.key)}
                  <div class="tl-track mini grid" class:today={d.key === s.todayKey} class:past={d.key < s.todayKey}>
                    {#each hourLines as left}
                      <div class="hline" style="left: {left}%" aria-hidden="true"></div>
                    {/each}
                    {#each closedSpans(d) as c}
                      <div class="closed" style="left: {c.left}%; width: {c.width}%" aria-hidden="true"></div>
                    {/each}
                    {#each bookingsOn(bay.bayId, d.key) as b (b.id)}
                      {@const p = pos(b)}
                      <div
                        class="bar"
                        style="left: {p.left}%; width: {p.width}%; background: {fill}; color: {ink}"
                        title="{bay.label} · {d.weekday} {d.label} · {b.startLabel}–{b.endLabel} · {b.customerName}"
                      ></div>
                    {/each}
                  </div>
                {/each}
              </div>
              <div class="tl-total" class:zero={used === 0}>{hours(used)}</div>
            </div>
          {/each}
          <p class="scale-note">
            Each day runs {clock(win.start)}–{clock(win.end)} left to right, one slot per hour{s.hoursSource === 'square' ? ' (open hours from Square)' : ''}.
            Hover a bar for details, or click a day for the full timeline.
          </p>
        </div>
      {/if}
    </div>

    {#if shown.length === 0}
      <p class="none-note">Nothing booked {view === 'day' ? 'this day' : 'this week'}.</p>
    {:else if view === 'day'}
      <!-- Full details — short bars can't fit names, and phones scroll the timeline -->
      <div class="card details">
        {#each shown as b (b.id)}
          {@const [fill] = colorFor(b.bayId)}
          <div class="detail-row">
            <span class="swatch" style="background: {fill}"></span>
            <span class="d-bay">{b.bayLabel}</span>
            <span class="d-time">{b.startLabel}–{b.endLabel}</span>
            <span class="d-name">{b.customerName}</span>
            <span class="d-hours">{hours(b.minutes)}</span>
          </div>
        {/each}
      </div>
    {/if}
  {/if}
</div>

<style>
  .schedule {
    display: flex; flex-direction: column; gap: 1.25rem;
    padding: 2.5rem; max-width: 1280px; margin: 0 auto;
  }

  .head { display: flex; justify-content: space-between; align-items: flex-end; gap: 1rem; flex-wrap: wrap; }
  .label {
    font-size: 0.75rem; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase;
    color: var(--accent); margin: 0 0 0.25rem;
  }
  .title { font-size: clamp(1.75rem, 4vw, 2.5rem); font-weight: 900; color: var(--text-primary); margin: 0; line-height: 1.05; }

  .controls { display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap; }
  .seg { display: inline-flex; border: 1px solid var(--border); border-radius: 0.5rem; overflow: hidden; background: var(--bg-card); }
  .seg a { padding: 0.5rem 1rem; font-size: 0.875rem; font-weight: 600; color: var(--text-secondary); text-decoration: none; }
  .seg a + a { border-left: 1px solid var(--border); }
  .seg a.active { background: var(--accent-muted); color: var(--accent-text); }

  .nav { display: flex; gap: 0.375rem; }
  .nav-btn, .today-btn {
    height: 36px; display: inline-flex; align-items: center; justify-content: center;
    border-radius: 0.5rem; border: 1px solid var(--border); color: var(--text-secondary);
    background: var(--bg-card); text-decoration: none;
  }
  .nav-btn { width: 36px; }
  .today-btn { padding: 0 0.75rem; font-size: 0.8125rem; font-weight: 600; }
  .nav-btn:hover, .today-btn:hover { color: var(--text-primary); border-color: var(--accent-border); }

  .subhead { display: flex; justify-content: space-between; align-items: baseline; gap: 0.5rem 1.5rem; flex-wrap: wrap; }
  .period { font-size: 1.125rem; font-weight: 700; color: var(--text-primary); margin: 0; }
  .period-total { margin: 0; font-size: 0.9375rem; color: var(--text-secondary); }
  .period-total strong { color: var(--text-primary); }

  /* ── Timeline ─────────────────────────────────────────────────────────── */
  .timeline-wrap { padding: 1rem 1.25rem 1.25rem; overflow-x: auto; }
  .tl { min-width: 760px; display: flex; flex-direction: column; gap: 0.5rem; }
  .tl-row { display: grid; grid-template-columns: 130px minmax(0, 1fr) 60px; gap: 0.75rem; align-items: center; }
  .tl-label { display: flex; align-items: center; gap: 0.5rem; font-size: 0.875rem; font-weight: 600; color: var(--text-primary); white-space: nowrap; }
  .tl-total { text-align: right; font-size: 0.875rem; font-weight: 700; color: var(--text-primary); font-variant-numeric: tabular-nums; }
  .tl-total.zero { color: var(--text-muted); font-weight: 500; }

  /* Day view: right column shows the booked time ranges */
  .tl.day .tl-row { grid-template-columns: 130px minmax(0, 1fr) 170px; }
  .tl-times { display: flex; flex-direction: column; align-items: flex-end; gap: 0.125rem; text-align: right; }
  .range { font-size: 0.8125rem; font-weight: 700; color: var(--text-primary); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .range-hours { font-size: 0.6875rem; color: var(--text-muted); }
  .tl-times.zero .range { color: var(--text-muted); font-weight: 500; }
  .head-times { font-size: 0.6875rem; font-weight: 600; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.06em; }
  .swatch { width: 12px; height: 12px; border-radius: 3px; flex-shrink: 0; }

  .tl-track {
    position: relative; height: 40px; border-radius: 0.375rem;
    background: var(--bg-secondary); border: 1px solid var(--border); overflow: hidden;
  }
  /* Hour slot dividers — real elements (not a background gradient) so every
     line renders at any screen scaling / browser zoom. */
  .hline {
    position: absolute; top: 0; bottom: 0; width: 1px;
    background: var(--border-hover);
    transform: translateX(-0.5px);
    pointer-events: none;
  }
  .axis-track { background: none; border: none; height: 1.25rem; overflow: visible; }
  .tick {
    position: absolute; top: 0; transform: translateX(-50%);
    font-size: 0.6875rem; font-weight: 600; color: var(--text-muted); white-space: nowrap;
  }

  .bar {
    position: absolute; top: 4px; bottom: 4px; border-radius: 0.3rem;
    display: flex; align-items: center; padding: 0 0.5rem; overflow: hidden;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  }
  .bar-text { font-size: 0.75rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .now { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--accent); }

  /* week view */
  .week-days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 0.375rem; }
  .day-head {
    font-size: 0.75rem; font-weight: 700; color: var(--text-primary); text-decoration: none;
    padding: 0.25rem 0.375rem; border-radius: 0.375rem; text-align: center; white-space: nowrap;
  }
  .day-head .wd { color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.05em; }
  .day-head:hover { background: var(--bg-elevated); }
  .day-head.today, .day-head.today .wd { color: var(--accent-text); }
  .tl-track.mini { height: 34px; }
  .tl-track.mini .bar { top: 3px; bottom: 3px; padding: 0; border-radius: 0.2rem; }
  .tl-track.mini.today { border-color: var(--accent-border); }
  /* past days: dimmer track, hour lines kept */
  .tl-track.mini.past { background-color: var(--bg-elevated); }

  /* outside open hours / closed day */
  .closed {
    position: absolute; top: 0; bottom: 0;
    background: repeating-linear-gradient(135deg, transparent 0 5px, var(--border) 5px 7px);
  }

  .open-hours {
    margin-left: 0.75rem; font-size: 0.8125rem; font-weight: 600; color: var(--text-muted);
  }

  /* Day-view booking list */
  .details { padding: 0.25rem 1.25rem; }
  .detail-row {
    display: grid; grid-template-columns: 12px 120px 150px minmax(0, 1fr) 56px; gap: 0.75rem;
    align-items: center; padding: 0.625rem 0; border-bottom: 1px solid var(--border); font-size: 0.875rem;
  }
  .detail-row:last-child { border-bottom: none; }
  .d-bay { font-weight: 600; color: var(--text-primary); }
  .d-time { color: var(--text-secondary); font-variant-numeric: tabular-nums; }
  .d-name { color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .d-hours { text-align: right; color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .scale-note { font-size: 0.75rem; color: var(--text-muted); margin: 0.25rem 0 0; }

  .empty { padding: 2rem; text-align: center; color: var(--text-secondary); }
  .none-note { font-size: 0.875rem; color: var(--text-muted); margin: 0; }

  @media (max-width: 768px) {
    .schedule { padding: 1.5rem 1.25rem; }
    .timeline-wrap { padding: 0.75rem; }
    .tl { min-width: 620px; }
    .tl-row { grid-template-columns: 96px minmax(0, 1fr) 44px; gap: 0.5rem; }
    .tl.day .tl-row { grid-template-columns: 96px minmax(0, 1fr) 140px; }
    .range { font-size: 0.75rem; }
    .tl-label { font-size: 0.8125rem; }
    .details { padding: 0.25rem 1rem; }
    .detail-row {
      grid-template-columns: 12px minmax(0, 1fr) auto;
      grid-template-areas: 'sw bay hrs' 'sw time time' 'sw name name';
      row-gap: 0.125rem;
    }
    .detail-row .swatch { grid-area: sw; align-self: start; margin-top: 0.25rem; }
    .d-bay { grid-area: bay; }
    .d-time { grid-area: time; }
    .d-name { grid-area: name; }
    .d-hours { grid-area: hrs; }
  }
</style>
