<script lang="ts">
  /**
   * "Bay availability" card for the Club Management page.
   *   - Master switch: pause/resume all bay booking (posts ?/booking)
   *   - Per-bay switches: take a bay out of rotation (posts ?/bay)
   * Existing bookings are never cancelled by these switches.
   */
  import { CalendarOff, Wrench } from 'lucide-svelte';
  import { enhance } from '$app/forms';

  interface BayAvailability {
    bookingOpen: boolean;
    disabledBays: number[];
    note: string | null;
    updatedBy: string | null;
    updatedAt: Date | null;
  }
  interface Bay { id: number; type: string; label: string }

  interface Props {
    bayState: BayAvailability;
    bays: Bay[];
    error?: string;
  }
  const { bayState, bays, error }: Props = $props();

  let savingMaster = $state(false);
  let savingBay = $state<number | null>(null);
  let note = $state('');

  const outCount = $derived(bayState.disabledBays.length);
  const inRotation = $derived(bays.length - outCount);

  function fmtDate(d: Date): string {
    return new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
</script>

<section class="bays card" class:paused={!bayState.bookingOpen} aria-labelledby="bays-title">
  <!-- Master switch -->
  <div class="row">
    <div class="head">
      <div class="icon"><CalendarOff size={18} /></div>
      <div class="text">
        <h2 id="bays-title" class="title">Bay booking</h2>
        {#if bayState.bookingOpen}
          <p class="status">
            <span class="dot dot-open"></span><strong>Open</strong> — members can book
            {inRotation} of {bays.length} bay{bays.length === 1 ? '' : 's'}{outCount ? ` (${outCount} out of service)` : ''}.
          </p>
        {:else}
          <p class="status">
            <span class="dot dot-closed"></span><strong>Paused</strong> — members can't book any bay. They can still
            sign up, buy a membership, and see or cancel bookings they already have.
          </p>
          {#if bayState.note}
            <p class="note-shown">Members see: “{bayState.note}”</p>
          {/if}
        {/if}
        <p class="meta">Turning booking off doesn't cancel existing bookings — check the Bay Schedule.</p>
        {#if bayState.updatedBy && bayState.updatedAt}
          <p class="meta">Last changed by {bayState.updatedBy} · {fmtDate(bayState.updatedAt)}</p>
        {/if}
      </div>
    </div>

    <form
      method="POST"
      action="?/booking"
      class="controls"
      use:enhance={() => {
        savingMaster = true;
        return async ({ update }) => {
          await update({ reset: false });
          savingMaster = false;
          note = '';
        };
      }}
    >
      {#if bayState.bookingOpen}
        <input type="hidden" name="open" value="0" />
        <label class="note-field">
          <span>Message for members (optional)</span>
          <input name="note" maxlength="200" placeholder="e.g. Bay booking opens Jan 5" bind:value={note} />
        </label>
        <button type="submit" class="switch on" role="switch" aria-checked="true" disabled={savingMaster}>
          <span class="knob"></span><span class="switch-label">{savingMaster ? 'Pausing…' : 'Open — tap to pause'}</span>
        </button>
      {:else}
        <input type="hidden" name="open" value="1" />
        <button type="submit" class="switch" role="switch" aria-checked="false" disabled={savingMaster}>
          <span class="knob"></span><span class="switch-label">{savingMaster ? 'Opening…' : 'Paused — tap to open'}</span>
        </button>
      {/if}
    </form>
  </div>

  <!-- Per-bay switches -->
  <div class="bay-list" aria-label="Bays in rotation">
    <p class="list-label"><Wrench size={13} /> Bays in rotation</p>
    {#each bays as bay (bay.id)}
      {@const enabled = !bayState.disabledBays.includes(bay.id)}
      <form
        method="POST"
        action="?/bay"
        class="bay-row"
        class:out={!enabled}
        use:enhance={() => {
          savingBay = bay.id;
          return async ({ update }) => {
            await update({ reset: false });
            savingBay = null;
          };
        }}
      >
        <input type="hidden" name="bayId" value={bay.id} />
        <input type="hidden" name="enabled" value={enabled ? '0' : '1'} />
        <span class="bay-name">{bay.label}</span>
        <span class="bay-state">{enabled ? 'In rotation' : 'Out of service'}</span>
        <button
          type="submit"
          class="switch small"
          class:on={enabled}
          role="switch"
          aria-checked={enabled}
          aria-label="{bay.label}: {enabled ? 'in rotation, tap to take out of service' : 'out of service, tap to put back in rotation'}"
          disabled={savingBay === bay.id}
        >
          <span class="knob"></span>
        </button>
      </form>
    {/each}
  </div>

  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
</section>

<style>
  .bays {
    padding: 1.25rem 1.5rem;
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    border-left: 3px solid var(--success);
  }
  .bays.paused { border-left-color: var(--border-hover); }

  .row { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 1rem 1.5rem; }
  .head { display: flex; gap: 0.875rem; align-items: flex-start; flex: 1 1 320px; min-width: 0; }
  .icon {
    width: 36px; height: 36px; flex-shrink: 0; border-radius: 0.5rem;
    display: flex; align-items: center; justify-content: center;
    background: var(--accent-muted); border: 1px solid var(--accent-border); color: var(--accent);
  }
  .title { font-size: 1rem; font-weight: 700; color: var(--text-primary); margin: 0 0 0.25rem; }
  .status { font-size: 0.875rem; color: var(--text-secondary); line-height: 1.6; margin: 0; }
  .status strong { color: var(--text-primary); }
  .note-shown { font-size: 0.8125rem; color: var(--text-primary); margin: 0.375rem 0 0; font-style: italic; }
  .meta { font-size: 0.75rem; color: var(--text-muted); margin: 0.375rem 0 0; }
  .error { color: #f87171; font-size: 0.875rem; margin: 0; }

  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 0.375rem; vertical-align: 1px; }
  .dot-open { background: var(--success); box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.2); }
  .dot-closed { background: var(--text-muted); }

  .controls { display: flex; align-items: flex-end; gap: 0.75rem; flex-wrap: wrap; justify-content: flex-end; }
  .note-field { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.75rem; font-weight: 600; color: var(--text-secondary); }
  .note-field input {
    font: inherit; font-size: 0.875rem; font-weight: 400; width: 240px; max-width: 100%;
    color: var(--text-primary); background: var(--bg-elevated);
    border: 1px solid var(--border); border-radius: 0.5rem; padding: 0.5rem 0.625rem;
  }

  .bay-list { display: flex; flex-direction: column; gap: 0.375rem; border-top: 1px solid var(--border); padding-top: 1rem; }
  .list-label {
    display: flex; align-items: center; gap: 0.375rem; margin: 0 0 0.25rem;
    font-size: 0.6875rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-muted);
  }
  .bay-row {
    display: flex; align-items: center; gap: 0.75rem;
    padding: 0.5rem 0.5rem 0.5rem 0.875rem;
    background: var(--bg-elevated); border: 1px solid var(--border); border-radius: 0.5rem;
  }
  .bay-name { flex: 1; min-width: 0; font-size: 0.9375rem; font-weight: 600; color: var(--text-primary); }
  .bay-state { font-size: 0.8125rem; color: var(--text-muted); }
  .bay-row.out .bay-name { color: var(--text-muted); text-decoration: line-through; }
  .bay-row.out .bay-state { color: #d97706; font-weight: 600; }

  .switch {
    display: inline-flex; align-items: center; gap: 0.625rem;
    padding: 0.375rem 0.875rem 0.375rem 0.375rem;
    border-radius: 999px; border: 1px solid var(--border-hover);
    background: var(--bg-elevated); color: var(--text-secondary);
    font: inherit; font-size: 0.875rem; font-weight: 600; cursor: pointer;
    transition: background 0.2s, border-color 0.2s, color 0.2s;
  }
  .switch.small { padding: 0.25rem; }
  .switch .knob { position: relative; width: 40px; height: 22px; border-radius: 999px; background: var(--border-hover); transition: background 0.2s; }
  .switch .knob::after {
    content: ''; position: absolute; top: 3px; left: 3px;
    width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform 0.2s;
  }
  .switch.on { border-color: rgba(34, 197, 94, 0.5); color: var(--text-primary); }
  .switch.on .knob { background: var(--success); }
  .switch.on .knob::after { transform: translateX(18px); }
  .switch:disabled { opacity: 0.6; cursor: wait; }
  .switch:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }

  @media (max-width: 640px) {
    .controls { width: 100%; justify-content: stretch; }
    .note-field, .note-field input { width: 100%; }
    .bay-state { display: none; }
  }
</style>
