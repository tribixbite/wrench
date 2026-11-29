<script lang="ts">
  /**
   * "Public sign-ups" switch for the Club Management page.
   * Posts to the page's `?/signups` form action (see app/admin/club).
   */
  import { UserPlus } from 'lucide-svelte';
  import { enhance } from '$app/forms';

  interface SignupGate {
    open: boolean;
    until: number | null;
    configured: boolean;
    allowlistCount: number;
    updatedBy: string | null;
    updatedAt: Date | null;
  }

  interface Props {
    gate: SignupGate;
    error?: string;
  }
  const { gate, error }: Props = $props();

  let saving = $state(false);
  let openHours = $state('4');

  function fmtTime(ms: number): string {
    return new Date(ms).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  }

  function fmtDate(d: Date): string {
    return new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
</script>

<section class="gate card" class:gate-open={gate.open} aria-labelledby="gate-title">
  <div class="gate-head">
    <div class="gate-icon"><UserPlus size={18} /></div>
    <div class="gate-text">
      <h2 id="gate-title" class="gate-title">Public sign-ups</h2>
      {#if gate.open}
        <p class="gate-status">
          <span class="dot dot-open"></span><strong>Open</strong> — anyone can create an account and buy a membership.
          {#if gate.until}
            Closes automatically <strong>{fmtTime(gate.until)}</strong>.
          {:else}
            Stays open until you turn it off.
          {/if}
        </p>
      {:else}
        <p class="gate-status">
          <span class="dot dot-closed"></span><strong>Closed</strong> — new visitors can't create accounts
          {#if gate.allowlistCount > 0}
            (except the {gate.allowlistCount} email{gate.allowlistCount === 1 ? '' : 's'} on the access list and admins).
          {:else}
            (admins can still sign up).
          {/if}
          Anyone with a membership bought in person can still sign up with that email, and existing members can always log in.
        </p>
      {/if}
      {#if gate.updatedBy && gate.updatedAt}
        <p class="gate-meta">Last changed by {gate.updatedBy} · {fmtDate(gate.updatedAt)}</p>
      {/if}
    </div>
  </div>

  <div class="gate-controls">
    <form
      method="POST"
      action="?/signups"
      class="gate-form"
      use:enhance={() => {
        saving = true;
        return async ({ update }) => {
          await update({ reset: false });
          saving = false;
        };
      }}
    >
      {#if gate.open}
        <input type="hidden" name="open" value="0" />
        <button type="submit" class="switch on" role="switch" aria-checked="true" disabled={saving}>
          <span class="knob"></span><span class="switch-label">{saving ? 'Closing…' : 'Open — tap to close'}</span>
        </button>
      {:else}
        <input type="hidden" name="open" value="1" />
        <label class="hours">
          <span>Keep open for</span>
          <select name="hours" bind:value={openHours}>
            <option value="2">2 hours</option>
            <option value="4">4 hours</option>
            <option value="8">8 hours</option>
            <option value="12">12 hours</option>
            <option value="24">24 hours</option>
            <option value="48">2 days</option>
            <option value="0">Until I turn it off</option>
          </select>
        </label>
        <button type="submit" class="switch" role="switch" aria-checked="false" disabled={saving}>
          <span class="knob"></span><span class="switch-label">{saving ? 'Opening…' : 'Closed — tap to open'}</span>
        </button>
      {/if}
    </form>
    {#if error}
      <p class="gate-error" role="alert">{error}</p>
    {/if}
  </div>
</section>

<style>
  .gate {
    padding: 1.25rem 1.5rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1rem 1.5rem;
    border-left: 3px solid var(--border-hover);
  }
  .gate.gate-open { border-left-color: var(--success); }

  .gate-head { display: flex; gap: 0.875rem; align-items: flex-start; flex: 1 1 320px; min-width: 0; }
  .gate-icon {
    width: 36px; height: 36px; flex-shrink: 0;
    border-radius: 0.5rem;
    display: flex; align-items: center; justify-content: center;
    background: var(--accent-muted); border: 1px solid var(--accent-border); color: var(--accent);
  }
  .gate-title { font-size: 1rem; font-weight: 700; color: var(--text-primary); margin: 0 0 0.25rem; }
  .gate-status { font-size: 0.875rem; color: var(--text-secondary); line-height: 1.6; margin: 0; }
  .gate-status strong { color: var(--text-primary); }
  .gate-controls { display: flex; flex-direction: column; align-items: flex-end; gap: 0.5rem; }
  .gate-meta { font-size: 0.75rem; color: var(--text-muted); margin: 0.375rem 0 0; }
  .gate-error { color: #f87171; font-size: 0.875rem; margin: 0; }

  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 0.375rem; vertical-align: 1px; }
  .dot-open { background: var(--success); box-shadow: 0 0 0 3px rgba(34, 197, 94, 0.2); }
  .dot-closed { background: var(--text-muted); }

  .gate-form { display: flex; align-items: flex-end; gap: 0.75rem; flex-wrap: wrap; }
  .hours { display: flex; flex-direction: column; gap: 0.25rem; font-size: 0.75rem; font-weight: 600; color: var(--text-secondary); }
  .hours select {
    font: inherit; font-size: 0.875rem; font-weight: 500;
    color: var(--text-primary); background: var(--bg-elevated);
    border: 1px solid var(--border); border-radius: 0.5rem; padding: 0.5rem 0.625rem;
  }

  .switch {
    display: inline-flex; align-items: center; gap: 0.625rem;
    padding: 0.375rem 0.875rem 0.375rem 0.375rem;
    border-radius: 999px;
    border: 1px solid var(--border-hover);
    background: var(--bg-elevated);
    color: var(--text-secondary);
    font: inherit; font-size: 0.875rem; font-weight: 600;
    cursor: pointer;
    transition: background 0.2s, border-color 0.2s, color 0.2s;
  }
  .switch .knob {
    position: relative;
    width: 40px; height: 22px; border-radius: 999px;
    background: var(--border-hover);
    transition: background 0.2s;
  }
  .switch .knob::after {
    content: ''; position: absolute; top: 3px; left: 3px;
    width: 16px; height: 16px; border-radius: 50%; background: #fff;
    transition: transform 0.2s;
  }
  .switch.on { border-color: rgba(34, 197, 94, 0.5); color: var(--text-primary); }
  .switch.on .knob { background: var(--success); }
  .switch.on .knob::after { transform: translateX(18px); }
  .switch:disabled { opacity: 0.6; cursor: wait; }
  .switch:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }

  @media (max-width: 640px) {
    .gate-controls { align-items: stretch; width: 100%; }
  }
</style>
