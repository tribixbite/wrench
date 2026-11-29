<script lang="ts">
  import { ShoppingCart, Trash2, MapPin, ArrowLeft, ShoppingBag, Shirt } from 'lucide-svelte';
  import SEO from '$lib/components/layout/SEO.svelte';
  import { merchEnhance } from '$lib/merch-enhance';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
    form: { error?: string } | null;
  }
  const { data, form }: Props = $props();

  let checkingOut = $state(false);

  function money(cents: number, currency = 'USD'): string {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);
  }

  const itemCount = $derived(data.lines.reduce((n, l) => n + l.quantity, 0));
</script>

<svelte:head>
  <SEO title="Cart" description="Your Wrench Club merch cart." />
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="page-header">
  <div class="container mx-auto px-6">
    <a href="/store" class="back-link"><ArrowLeft size={15} /> Keep shopping</a>
    <h1 class="page-title font-display">Your Cart</h1>
    <p class="pickup-note">
      <MapPin size={16} /> Pickup only at 522 Stocking Ave NW, Grand Rapids. You'll pay on Square's secure checkout.
    </p>
  </div>
</div>

<section class="section">
  <div class="container mx-auto px-6">
    {#if data.unavailable}
      <div class="card empty">
        <p>We couldn't load your cart from our store system just now. Please refresh in a minute.</p>
      </div>
    {:else if data.lines.length === 0}
      <div class="card empty">
        <ShoppingCart size={40} style="color: var(--text-muted);" />
        <p>Your cart is empty.</p>
        <a href="/store" class="btn btn-primary inline-flex">Shop merch</a>
      </div>
    {:else}
      <div class="cart-layout">
        <ul class="lines">
          {#each data.lines as line (line.variationId)}
            <li class="card line" class:has-problem={line.problem}>
              <div class="thumb">
                {#if line.imageUrl}
                  <img src={line.imageUrl} alt={line.itemName} width="96" height="96" loading="lazy" />
                {:else}
                  <Shirt size={28} />
                {/if}
              </div>
              <div class="info">
                <p class="name">{line.itemName}</p>
                {#if line.variationName && line.variationName !== 'Regular'}
                  <p class="variant">{line.variationName}</p>
                {/if}
                <p class="unit">{money(line.unitCents, line.currency)} each</p>
                {#if line.problem}
                  <p class="problem" role="alert">{line.problem} — please remove to check out.</p>
                {/if}
              </div>
              <div class="controls">
                {#if !line.problem}
                  <form method="POST" action="?/update" use:merchEnhance class="qty-form">
                    <input type="hidden" name="variationId" value={line.variationId} />
                    <label class="sr-only" for="qty-{line.variationId}">Quantity</label>
                    <select
                      id="qty-{line.variationId}"
                      name="quantity"
                      onchange={(e) => e.currentTarget.form?.requestSubmit()}
                    >
                      {#each Array.from({ length: data.maxQty }, (_, i) => i + 1) as n}
                        <option value={n} selected={n === line.quantity}>{n}</option>
                      {/each}
                    </select>
                    <noscript><button type="submit" class="btn btn-ghost small">Update</button></noscript>
                  </form>
                {/if}
                <p class="line-total">{money(line.unitCents * line.quantity, line.currency)}</p>
                <form method="POST" action="?/remove" use:merchEnhance>
                  <input type="hidden" name="variationId" value={line.variationId} />
                  <button type="submit" class="remove-btn" aria-label="Remove {line.itemName}">
                    <Trash2 size={16} /> Remove
                  </button>
                </form>
              </div>
            </li>
          {/each}
        </ul>

        <aside class="card summary">
          <h2 class="summary-title font-display">Summary</h2>
          <div class="summary-row">
            <span>Items</span><span>{itemCount}</span>
          </div>
          <div class="summary-row">
            <span>Pickup</span><span>Free</span>
          </div>
          <div class="summary-row total">
            <span>Subtotal</span><span>{money(data.subtotalCents, data.currency)}</span>
          </div>
          <p class="tax-note">Sales tax is added at checkout.</p>
          <form
            method="POST"
            action="?/checkout"
            use:merchEnhance={{ onSubmit: () => (checkingOut = true), onDone: () => (checkingOut = false) }}
          >
            <button type="submit" class="btn btn-primary checkout-btn" disabled={!data.canCheckout || checkingOut}>
              <ShoppingBag size={16} /> {checkingOut ? 'Opening checkout…' : 'Check out for pickup'}
            </button>
          </form>
          {#if form?.error}
            <p class="problem" role="alert">{form.error}</p>
          {/if}
        </aside>
      </div>
    {/if}
  </div>
</section>

<style>
  .page-header {
    padding-top: 8rem;
    padding-bottom: 2.5rem;
    background: var(--bg-primary);
    border-bottom: 1px solid var(--border);
  }

  .back-link {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    font-size: 0.875rem;
    color: var(--text-muted);
    text-decoration: none;
    margin-bottom: 1.5rem;
  }
  .back-link:hover { color: var(--text-secondary); }

  .page-title {
    font-size: clamp(2.25rem, 5vw, 3.5rem);
    font-weight: 900;
    line-height: 1.05;
    color: var(--text-primary);
    margin-bottom: 1rem;
  }

  .pickup-note {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    color: var(--text-secondary);
    font-size: 0.9375rem;
    margin: 0;
  }
  .pickup-note :global(svg) { color: var(--accent); flex-shrink: 0; }

  .section {
    padding: 3rem 0 5rem;
    background: var(--bg-secondary);
  }

  .empty {
    padding: 3rem 1.5rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
    text-align: center;
    color: var(--text-secondary);
  }

  .cart-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 320px;
    gap: 1.5rem;
    align-items: start;
  }

  .lines {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .line {
    display: grid;
    grid-template-columns: 80px minmax(0, 1fr) auto;
    gap: 1rem;
    padding: 1rem;
    align-items: center;
  }

  .line.has-problem { border-color: rgba(248, 113, 113, 0.5); }

  .thumb {
    width: 80px;
    height: 80px;
    border-radius: 0.5rem;
    overflow: hidden;
    background: var(--bg-elevated);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--accent);
  }
  .thumb img { width: 100%; height: 100%; object-fit: cover; }

  .name {
    font-weight: 700;
    color: var(--text-primary);
    margin: 0 0 0.125rem;
  }
  .variant, .unit {
    font-size: 0.875rem;
    color: var(--text-secondary);
    margin: 0;
  }

  .controls {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.375rem;
  }

  .qty-form select {
    font: inherit;
    font-size: 0.9375rem;
    color: var(--text-primary);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 0.5rem;
    padding: 0.375rem 0.5rem;
  }

  .line-total {
    font-weight: 700;
    color: var(--text-primary);
    font-variant-numeric: tabular-nums;
    margin: 0;
  }

  .remove-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    background: none;
    border: none;
    padding: 0.25rem 0;
    font-size: 0.8125rem;
    color: var(--text-muted);
    cursor: pointer;
  }
  .remove-btn:hover { color: var(--danger); }

  .problem {
    color: #f87171;
    font-size: 0.875rem;
    margin: 0.375rem 0 0;
  }

  .summary {
    padding: 1.5rem;
    position: sticky;
    top: 5.5rem;
  }

  .summary-title {
    font-size: 1.5rem;
    font-weight: 800;
    color: var(--text-primary);
    margin: 0 0 1rem;
  }

  .summary-row {
    display: flex;
    justify-content: space-between;
    font-size: 0.9375rem;
    color: var(--text-secondary);
    padding: 0.375rem 0;
  }

  .summary-row.total {
    border-top: 1px solid var(--border);
    margin-top: 0.5rem;
    padding-top: 0.75rem;
    font-weight: 700;
    color: var(--text-primary);
    font-size: 1.0625rem;
  }

  .tax-note {
    font-size: 0.8125rem;
    color: var(--text-muted);
    margin: 0.25rem 0 1.25rem;
  }

  .checkout-btn {
    width: 100%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
  }
  .checkout-btn:disabled { opacity: 0.6; cursor: not-allowed; }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }

  @media (max-width: 860px) {
    .cart-layout { grid-template-columns: 1fr; }
    .summary { position: static; }
  }

  @media (max-width: 480px) {
    .line { grid-template-columns: 64px minmax(0, 1fr); }
    .thumb { width: 64px; height: 64px; }
    .controls {
      grid-column: 1 / -1;
      flex-direction: row;
      justify-content: space-between;
      align-items: center;
    }
  }
</style>
