<script lang="ts">
  import { ShoppingBag, ShoppingCart, Check, Gift, Shirt, ArrowRight, Wrench, MapPin } from 'lucide-svelte';
  import { merchEnhance } from '$lib/merch-enhance';
  import MerchGallery from '$lib/components/store/MerchGallery.svelte';
  import WaitlistForm from '$lib/components/marketing/WaitlistForm.svelte';
  import SEO from '$lib/components/layout/SEO.svelte';
  import { env } from '$env/dynamic/public';
  import type { CatalogItem } from './+page.server';

  const supportEmail = env.PUBLIC_SUPPORT_EMAIL || 'info@thewrench.club';

  // Square-hosted eGift card order page (Square Dashboard → Gift Cards → eGift
  // cards). Square takes payment, emails the card, and the balance is
  // redeemable at the register. ML3STFYB6KTV8 is our Square merchant ID.
  const EGIFT_URL = env.PUBLIC_EGIFT_URL || 'https://app.squareup.com/gift/ML3STFYB6KTV8/order';

  interface Props {
    data: {
      merch: CatalogItem[];
      bays: CatalogItem[];
      allItems: CatalogItem[];
    };
    form: { itemId?: string; error?: string; added?: boolean } | null;
  }

  const { data, form }: Props = $props();

  /** Use our product renders when an item has no photo uploaded in Square yet. */
  function fallbackImage(name: string): string | undefined {
    const n = name.toLowerCase();
    if (/tee|shirt/.test(n)) return '/assets/merch/tshirt.webp';
    if (/hat|cap|snapback/.test(n)) return '/assets/merch/snapback.webp';
    if (n.includes('patch')) return '/assets/merch/patch.webp';
    if (n.includes('sticker')) return '/assets/merch/sticker.webp';
    if (n.includes('decal')) return '/assets/merch/decal.webp';
    return undefined;
  }

  /** Format price from cents to a readable string.
   *  Shows whole dollars for round amounts ($25) and cents for fractional ($9.95). */
  function formatPrice(cents: number, currency = 'USD'): string {
    if (cents === 0) return 'Contact us';
    const hasCents = cents % 100 !== 0;
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: hasCents ? 2 : 0,
      maximumFractionDigits: hasCents ? 2 : 0
    }).format(cents / 100);
  }

  /** Pick representative icon for a bay/membership item by name */
  function categoryIcon(name: string) {
    const n = name.toLowerCase();
    if (n.includes('hoist')) return Wrench;
    if (n.includes('gift') || n.includes('credit')) return Gift;
    return ShoppingBag;
  }

  // Placeholder merch with rendered product images
  const placeholderMerch = [
    { key: 'tshirt',  name: 'Club Tee',       desc: 'Heavyweight cotton tee. Logo front chest, "522" on sleeve.' },
    { key: 'snapback', name: 'Flat-Brim Snapback', desc: 'Structured 6-panel with embroidered logo. Adjustable back, pink accent stripe on the brim.' },
    { key: 'patch',   name: 'Iron-On Patch',  desc: '3.5" woven patch with high-density embroidery. Sew or iron on.' },
    { key: 'sticker', name: 'Die-Cut Sticker', desc: 'Weatherproof vinyl die-cut, 4" wide. Goes anywhere.' },
    { key: 'decal',   name: 'Vinyl Decal',    desc: 'Cut vinyl, 6" wide. Car-safe adhesive, outdoor rated.' },
  ];

  const hasMerch = $derived(data.merch.length > 0);
  const hasBays = $derived(data.bays.length > 0);
</script>

<svelte:head>
  <SEO title="Shop" description="Wrench Club merch and bay credits. Tees, hats, patches, stickers, and gift cards." />
  <meta name="description" content="Wrench Club merch — tees, hats, and bay credits. Powered by Square POS." />
</svelte:head>

<!-- Page Header -->
<div class="page-header">
  <div class="container mx-auto px-6">
    <p class="overline">Wrench Club Store</p>
    <h1 class="page-title font-display">Gear for<br />Gearheads</h1>
    <p class="page-sub">
      Merch, bay credits, and more — buy online or pick up at the shop.
    </p>
  </div>
</div>

<!-- Bay & Membership Pricing -->
{#if hasBays}
  <section class="section" style="background: var(--bg-secondary)">
    <div class="container mx-auto px-6">
      <div class="section-header">
        <div class="divider"></div>
        <h2 class="section-title font-display">Bay Rentals &amp; Membership</h2>
        <p class="section-sub">
          All bay time is sold in blocks through Square. Prices are per session unless otherwise noted.
        </p>
      </div>
      <div class="bays-grid">
        {#each data.bays as item}
          {@const Icon = categoryIcon(item.name)}
          {@const shown = item.variations.filter(v => v.priceCents > 0 && !/\bhold\b/i.test(v.name))}
          {@const hourVars = shown.filter(v => /^\s*\d+\s+Hours?\b/i.test(v.name))}
          {@const otherVars = shown.filter(v => !hourVars.includes(v))}
          {@const isHourly = hourVars.length >= 2}
          {@const cheapest = hourVars.reduce((min, v) => Math.min(min, Math.round(v.priceCents / parseInt(v.name, 10))), Number.POSITIVE_INFINITY)}
          <div class="bay-card card">
            <div class="bay-head">
              <div class="bay-icon">
                <Icon size={22} />
              </div>
              <h3 class="bay-name">{item.name}</h3>
            </div>
            <div class="bay-body">
              {#if item.description}
                <p class="bay-desc">{item.description}</p>
              {/if}
              <div class="variations">
                {#if isHourly && cheapest !== Number.POSITIVE_INFINITY}
                  <div class="variation-row">
                    <span class="variation-name">Hourly · book 1–{hourVars.length} hours</span>
                    <span class="variation-price">From {formatPrice(cheapest, hourVars[0].currency)}/hr</span>
                  </div>
                  {#each otherVars as v}
                    <div class="variation-row">
                      <span class="variation-name">{v.name}</span>
                      <span class="variation-price">{formatPrice(v.priceCents, v.currency)}</span>
                    </div>
                  {/each}
                  <a href="/app/reservations" class="bay-cta">Reserve a Bay <ArrowRight size={14} /></a>
                {:else}
                  {#each shown as v}
                    <div class="variation-row">
                      <span class="variation-name">{v.name}</span>
                      <span class="variation-price">{formatPrice(v.priceCents, v.currency)}</span>
                    </div>
                  {/each}
                {/if}
              </div>
            </div>
          </div>
        {/each}
      </div>
    </div>
  </section>
{/if}

<!-- Merch -->
<section class="section" style="background: {hasBays ? 'var(--bg-primary)' : 'var(--bg-secondary)'}">
  <div class="container mx-auto px-6">
    <div class="section-header">
      <div class="divider"></div>
      <h2 class="section-title font-display">
        {hasMerch ? 'Club Merch' : 'Merch Coming in 2026'}
      </h2>
      {#if !hasMerch}
        <p class="section-sub">
          Our online store launches when Wrench Club opens. Join the waitlist for early access
          to founding member merch drops.
        </p>
      {/if}
    </div>

    {#if hasMerch}
      <p class="pickup-note">
        <MapPin size={16} /> Online orders are <strong>pickup only</strong> at 522 Stocking Ave NW.
        We'll let you know when your order is ready.
      </p>
      <div class="items-grid">
        {#each data.merch as item}
          {@const buyable = item.variations.filter(v => v.priceCents > 0)}
          {@const available = buyable.filter(v => !v.soldOut)}
          {@const fallback = fallbackImage(item.name)}
          {@const photos = item.imageUrls?.length ? item.imageUrls : fallback ? [fallback] : []}
          {@const prices = buyable.map(v => v.priceCents)}
          <div class="item-card card merch-card">
            {#if photos.length}
              <MerchGallery images={photos} alt={item.name} />
            {:else}
              <div class="item-icon"><Shirt size={22} /></div>
            {/if}
            <div class="item-body">
              <div class="merch-title-row">
                <h3 class="item-name">{item.name}</h3>
                {#if prices.length}
                  <span class="variation-price">
                    {Math.min(...prices) === Math.max(...prices) ? '' : 'From '}{formatPrice(Math.min(...prices), buyable[0].currency)}
                  </span>
                {/if}
              </div>
              {#if item.description}
                <p class="item-desc">{item.description}</p>
              {/if}

              {#if available.length === 0}
                <div class="coming-badge"><span>{buyable.length ? 'Sold out' : 'In store only'}</span></div>
              {:else}
                <form method="POST" action="?/add" class="buy-form" use:merchEnhance>
                  <input type="hidden" name="itemId" value={item.id} />
                  {#if buyable.length > 1}
                    <label class="field">
                      <span>Size / option</span>
                      <select name="variationId" required>
                        {#each buyable as v}
                          <option value={v.id} disabled={v.soldOut} selected={v.id === available[0].id}>
                            {v.name} · {formatPrice(v.priceCents, v.currency)}{v.soldOut ? ' (sold out)' : ''}
                          </option>
                        {/each}
                      </select>
                    </label>
                  {:else}
                    <input type="hidden" name="variationId" value={available[0].id} />
                    <div class="field">
                      <span>Size / option</span>
                      <div class="static-option">{available[0].name} · {formatPrice(available[0].priceCents, available[0].currency)}</div>
                    </div>
                  {/if}
                  <label class="field qty">
                    <span>Qty</span>
                    <input type="number" name="quantity" value="1" min="1" max="10" required />
                  </label>
                  <div class="buy-actions">
                    <button type="submit" class="btn btn-primary buy-btn">
                      <ShoppingCart size={16} /> Add to cart
                    </button>
                    <button type="submit" formaction="?/buy" class="btn btn-outline buy-btn">
                      <ShoppingBag size={16} /> Buy now
                    </button>
                  </div>
                </form>
                {#if form?.error && form.itemId === item.id}
                  <p class="buy-error" role="alert">{form.error}</p>
                {:else if form?.added && form.itemId === item.id}
                  <p class="buy-added" role="status">
                    <Check size={15} /> Added to cart · <a href="/store/cart">View cart</a>
                  </p>
                {/if}
              {/if}
            </div>
          </div>
        {/each}
      </div>
    {:else}
      <div class="items-grid">
        {#each placeholderMerch as item}
          <div class="item-card card placeholder">
            <div class="merch-render">
              <img
                src="/assets/merch/{item.key}.webp"
                alt="{item.name} product render"
                class="merch-img"
                loading="lazy"
                width="800"
                height="800"
              />
            </div>
            <div class="item-body">
              <h3 class="item-name">{item.name}</h3>
              <p class="item-desc">{item.desc}</p>
            </div>
            <div class="coming-badge"><span>Coming 2026</span></div>
          </div>
        {/each}
      </div>
    {/if}

    <!-- Gift Card callout -->
    <div class="gift-callout">
      <div class="gift-icon">
        <Gift size={28} style="color: var(--accent);" />
      </div>
      <div>
        <h3 class="gift-title font-display">Bay Credits Make the Best Gift</h3>
        <p class="gift-desc">
          Know a car enthusiast who doesn't have a lift? Send a Wrench Club eGift card straight to their inbox.
          It never expires and can be spent at the front desk on
          bay time, merch, or anything else we sell.
        </p>
        <div class="gift-actions">
          <a
            href={EGIFT_URL}
            target="_blank"
            rel="noopener"
            class="btn btn-primary inline-flex"
          >
            Buy a Gift Card <ArrowRight size={16} />
          </a>
          <a href="mailto:{supportEmail}?subject=Gift Card Question" class="gift-question">
            Questions? Email us
          </a>
        </div>
      </div>
    </div>
  </div>
</section>

<!-- Waitlist -->
<section id="waitlist" class="section" style="background: var(--bg-primary)">
  <div class="container mx-auto px-6">
    <div class="cta-inner">
      <div>
        <div class="divider"></div>
        <h2 class="section-title font-display">Get Notified<br />at Launch</h2>
        <p style="color: var(--text-secondary); margin-top: 0.75rem; font-size: 1.0625rem; line-height: 1.7;">
          Join the waitlist to be first to know when the store goes live — and when
          Wrench Club opens its doors in 2026.
        </p>
      </div>
      <div class="form-wrap">
        <WaitlistForm />
      </div>
    </div>
  </div>
</section>

<style>
  .page-header {
    padding-top: 8rem;
    padding-bottom: 4rem;
    background: var(--bg-primary);
    border-bottom: 1px solid var(--border);
  }

  .overline {
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--accent);
    margin-bottom: 1rem;
  }

  .page-title {
    font-size: clamp(2.5rem, 6vw, 4.5rem);
    font-weight: 900;
    line-height: 1.05;
    color: var(--text-primary);
    margin-bottom: 1.25rem;
  }

  .page-sub {
    font-size: 1.0625rem;
    color: var(--text-secondary);
    max-width: 560px;
    line-height: 1.7;
  }

  .section {
    padding: 5rem 0;
  }

  .section-header {
    margin-bottom: 2.5rem;
  }

  .section-title {
    font-size: clamp(2rem, 5vw, 3rem);
    font-weight: 800;
    line-height: 1.1;
    color: var(--text-primary);
    margin-bottom: 0.75rem;
  }

  .section-sub {
    font-size: 1.0625rem;
    color: var(--text-secondary);
    line-height: 1.7;
    max-width: 580px;
  }

  /* Bay cards */
  .bays-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    gap: 1.25rem;
    margin-bottom: 2rem;
  }

  .bay-card {
    padding: 1.5rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  /* Icon + title on one line */
  .bay-head {
    display: flex;
    align-items: center;
    gap: 0.875rem;
  }

  .bay-icon {
    width: 44px;
    height: 44px;
    border-radius: 0.625rem;
    background: var(--accent-muted);
    border: 1px solid var(--accent-border);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--accent);
    flex-shrink: 0;
  }

  /* Description centred across the full card; prices pinned to the bottom */
  .bay-body {
    flex: 1;
    display: flex;
    flex-direction: column;
  }

  .bay-body .variations {
    margin-top: auto;
  }

  .bay-name {
    font-size: 1.0625rem;
    font-weight: 700;
    color: var(--text-primary);
    margin: 0;
    line-height: 1.3;
  }

  .bay-desc {
    font-size: 0.875rem;
    color: var(--text-secondary);
    line-height: 1.6;
    margin: 0 0 1rem;
    text-align: center;
  }

  /* Merch cards */
  .items-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 1.5rem;
    margin-bottom: 3rem;
  }

  .item-card {
    padding: 1.75rem;
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .item-card.placeholder {
    padding: 0;
    overflow: hidden;
  }

  .item-card.placeholder .item-body {
    padding: 1.25rem 1.75rem 0;
  }

  .item-card.placeholder .coming-badge {
    padding: 0 1.75rem 1.5rem;
  }

  .merch-render {
    width: 100%;
    aspect-ratio: 1;
    overflow: hidden;
    background: var(--bg-elevated);
  }

  .merch-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 0.4s ease;
  }

  .merch-card {
    padding: 0;
    overflow: hidden;
  }

  .merch-card .item-body {
    padding: 1.25rem 1.75rem 1.75rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .merch-card .item-icon {
    margin: 1.75rem 1.75rem 0;
  }

  .merch-title-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
  }

  .pickup-note {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    color: var(--text-secondary);
    font-size: 0.9375rem;
    margin: -1rem 0 2rem;
  }

  .pickup-note :global(svg) {
    color: var(--accent);
    flex-shrink: 0;
  }

  .buy-form {
    display: grid;
    /* minmax(0, …) stops a long option label from widening the column */
    grid-template-columns: minmax(0, 1fr) 5rem;
    gap: 0.75rem;
    margin-top: auto;
    padding-top: 0.75rem;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-secondary);
  }

  .field select,
  .field input,
  .static-option {
    width: 100%;
    box-sizing: border-box;
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow: hidden;
    font: inherit;
    font-size: 0.9375rem;
    text-transform: none;
    letter-spacing: normal;
    font-weight: 500;
    color: var(--text-primary);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: 0.5rem;
    padding: 0.5rem 0.625rem;
    min-width: 0;
  }

  .buy-actions {
    grid-column: 1 / -1;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.625rem;
  }

  .buy-btn {
    justify-content: center;
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding-inline: 0.75rem;
    white-space: nowrap;
  }

  .buy-error {
    color: #f87171;
    font-size: 0.875rem;
    margin: 0.5rem 0 0;
  }

  .buy-added {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    color: var(--success);
    font-size: 0.875rem;
    margin: 0.5rem 0 0;
  }

  .buy-added a {
    color: var(--accent-text);
  }

  .item-card.placeholder:hover .merch-img {
    transform: scale(1.03);
  }

  .item-icon {
    width: 52px;
    height: 52px;
    border-radius: 0.75rem;
    background: var(--accent-muted);
    border: 1px solid var(--accent-border);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--accent);
  }

  .item-body {
    flex: 1;
  }

  .item-name {
    font-size: 1.125rem;
    font-weight: 700;
    color: var(--text-primary);
    margin: 0 0 0.375rem;
  }

  .item-desc {
    font-size: 0.9375rem;
    color: var(--text-secondary);
    line-height: 1.65;
    margin: 0;
  }

  /* Shared variation table */
  .variations {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    margin-top: 0.75rem;
  }

  .variation-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 0.875rem;
    padding: 0.375rem 0;
    border-bottom: 1px solid var(--border);
  }

  .variation-row:last-child {
    border-bottom: none;
  }

  .variation-name {
    color: var(--text-secondary);
  }

  .variation-price {
    font-weight: 600;
    color: var(--text-primary);
    font-variant-numeric: tabular-nums;
  }

  .bay-cta {
    display: inline-flex;
    align-items: center;
    align-self: center;
    gap: 0.375rem;
    margin-top: 0.625rem;
    padding: 0.375rem 0;
    color: var(--accent-text);
    font-size: 0.8125rem;
    font-weight: 600;
    text-decoration: none;
    transition: color 0.15s, transform 0.15s;
  }
  .bay-cta:hover {
    color: var(--text-primary);
    transform: translateX(2px);
  }

  .coming-badge {
    margin-top: auto;
    display: inline-flex;
  }

  .coming-badge span {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--accent);
    background: var(--accent-muted);
    border: 1px solid var(--accent-border);
    padding: 0.25rem 0.75rem;
    border-radius: 999px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }

  /* Gift card callout */
  .gift-callout {
    display: flex;
    gap: 1.75rem;
    align-items: flex-start;
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: 1rem;
    padding: 2rem;
  }

  .gift-icon {
    width: 56px;
    height: 56px;
    border-radius: 0.75rem;
    background: var(--accent-muted);
    border: 1px solid var(--accent-border);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .gift-title {
    font-size: 1.375rem;
    font-weight: 800;
    color: var(--text-primary);
    margin-bottom: 0.75rem;
  }

  .gift-desc {
    font-size: 0.9375rem;
    color: var(--text-secondary);
    line-height: 1.7;
    margin: 0;
  }

  .gift-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem 1.25rem;
    margin-top: 1.25rem;
  }

  .gift-question {
    font-size: 0.875rem;
    color: var(--text-muted);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .gift-question:hover { color: var(--accent); }

  /* Waitlist CTA */
  .cta-inner {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 5rem;
    align-items: center;
  }

  .form-wrap {
    background: var(--bg-card);
    border: 1px solid var(--border);
    border-radius: 1rem;
    padding: 2rem;
  }

  @media (max-width: 768px) {
    .cta-inner {
      grid-template-columns: 1fr;
      gap: 2.5rem;
    }

    .gift-callout {
      flex-direction: column;
    }
  }
</style>
