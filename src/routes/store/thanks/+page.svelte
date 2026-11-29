<script lang="ts">
  import { CheckCircle, MapPin, ArrowRight } from 'lucide-svelte';
  import SEO from '$lib/components/layout/SEO.svelte';
  import { env } from '$env/dynamic/public';

  const supportEmail = env.PUBLIC_SUPPORT_EMAIL || 'info@thewrench.club';
</script>

<svelte:head>
  <SEO title="Order received" description="Thanks for your Wrench Club merch order." />
  <meta name="robots" content="noindex" />
</svelte:head>

<div class="thanks">
  <div class="container mx-auto px-6">
    <div class="card panel">
      <CheckCircle size={44} style="color: var(--accent);" />
      <h1 class="font-display">Thanks — you're all set</h1>
      <p>
        Your order went through and a receipt is on its way to your email from Square.
        Once it's packed, we'll let you know it's ready.
      </p>
      <p class="pickup">
        <MapPin size={18} />
        <span><strong>Pickup:</strong> Wrench Club, 522 Stocking Ave NW, Grand Rapids, MI</span>
      </p>
      <p class="small">
        Questions about your order? Email <a href="mailto:{supportEmail}">{supportEmail}</a>.
      </p>
      <a href="/store" class="btn btn-outline inline-flex mt-4">Back to the store <ArrowRight size={16} /></a>
    </div>
  </div>
</div>

<style>
  .thanks {
    padding: 9rem 0 6rem;
    background: var(--bg-primary);
    min-height: 70vh;
  }

  .panel {
    max-width: 560px;
    margin: 0 auto;
    padding: 2.5rem 2rem;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1rem;
  }

  h1 {
    font-size: clamp(1.75rem, 4vw, 2.5rem);
    font-weight: 800;
    color: var(--text-primary);
    margin: 0;
  }

  p {
    color: var(--text-secondary);
    line-height: 1.7;
    margin: 0;
  }

  .pickup {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    text-align: left;
    color: var(--text-primary);
  }

  .pickup :global(svg) {
    color: var(--accent);
    flex-shrink: 0;
    margin-top: 0.2rem;
  }

  .small {
    font-size: 0.875rem;
  }

  .small a {
    color: var(--accent-text);
  }
</style>
