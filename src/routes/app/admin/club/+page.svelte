<script lang="ts">
  import SignupGateCard from '$lib/components/admin/SignupGateCard.svelte';
  import BayAvailabilityCard from '$lib/components/admin/BayAvailabilityCard.svelte';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
    form: { signupError?: string; signupSaved?: boolean; bayError?: string; baySaved?: boolean } | null;
  }
  const { data, form }: Props = $props();
</script>

<svelte:head>
  <title>Club Management — Wrench Club Admin</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="club">
  <div class="head">
    <p class="label">Admin Panel</p>
    <h1 class="title font-display">Club Management</h1>
    <p class="sub">Switches that change how the website works. Changes take effect immediately.</p>
  </div>

  <!-- One card per setting; add future switches below. -->
  <div class="settings">
    <SignupGateCard gate={data.signupGate} error={form?.signupError} />
    <BayAvailabilityCard bayState={data.bayAvailability} bays={data.bays} error={form?.bayError} />
  </div>
</div>

<style>
  .club {
    padding: 2.5rem;
    max-width: 900px;
    margin: 0 auto;
  }
  .head { margin-bottom: 1.75rem; }
  .label {
    font-size: 0.75rem; font-weight: 600; letter-spacing: 0.1em; text-transform: uppercase;
    color: var(--accent); margin: 0 0 0.25rem;
  }
  .title { font-size: clamp(1.75rem, 4vw, 2.5rem); font-weight: 900; color: var(--text-primary); margin: 0; line-height: 1.05; }
  .sub { font-size: 0.9375rem; color: var(--text-secondary); margin: 0.5rem 0 0; }
  .settings { display: flex; flex-direction: column; gap: 1rem; }

  @media (max-width: 768px) {
    .club { padding: 1.5rem 1.25rem; }
  }
</style>
