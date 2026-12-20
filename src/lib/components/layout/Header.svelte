<script lang="ts">
  import { page } from '$app/stores';
  import { Menu, X, ChevronRight, Gauge, ShoppingCart } from 'lucide-svelte';
  import { fly, slide } from 'svelte/transition';

  interface Props {
    user?: { name: string; email: string; role: string } | null;
    /** Merch items in the cart — the cart icon only shows when this is > 0. */
    cartCount?: number;
  }

  const { user = null, cartCount = 0 }: Props = $props();

  let mobileOpen = $state(false);
  let scrolled = $state(false);

  const navLinks = [
    { href: '/pricing', label: 'Pricing' },
    { href: '/membership', label: 'Membership' },
    { href: '/media', label: 'Media' },
    { href: '/about', label: 'About' },
    { href: '/store', label: 'Shop' }
  ];

  $effect(() => {
    const onScroll = () => { scrolled = window.scrollY > 20; };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  });

  function closeMobile() { mobileOpen = false; }
</script>

<header
  class="fixed top-0 left-0 right-0 z-50 transition-all duration-200"
  class:scrolled
>
  <div class="container mx-auto px-6 flex items-center justify-between h-16">
    <!-- Logo -->
    <a href="/" class="flex items-center gap-2 shrink-0" onclick={closeMobile}>
      <img
        src="/logo.webp"
        alt="Wrench Club"
        class="h-7 w-auto"
        width="500"
        height="126"
        loading="eager"
      />
    </a>

    <!-- Desktop Nav -->
    <nav class="hidden md:flex items-center gap-6" aria-label="Main navigation">
      {#each navLinks as link}
        <a
          href={link.href}
          class="nav-link text-sm font-medium transition-colors"
          class:active={$page.url.pathname === link.href}
        >
          {link.label}
        </a>
      {/each}
    </nav>

    <!-- Desktop CTA -->
    <div class="hidden md:flex items-center gap-3">
      {#if cartCount > 0}
        <a href="/store/cart" class="cart-link" aria-label="Cart, {cartCount} item{cartCount === 1 ? '' : 's'}">
          <ShoppingCart size={20} />
          <span class="cart-badge">{cartCount}</span>
        </a>
      {/if}
      {#if user}
        <a href="/app/dashboard" class="nav-link text-sm font-medium">Dashboard</a>
        <form method="POST" action="/auth/logout" style="display:contents">
          <button type="submit" class="btn btn-ghost text-sm py-2 px-4">Sign Out</button>
        </form>
      {:else}
        <a href="/auth/login" class="nav-link text-sm font-medium" data-umami-event="header-login-click">Member Login</a>
        <a
          href="/auth/register"
          class="btn btn-primary py-2 px-5 text-sm"
          onclick={closeMobile}
          data-umami-event="header-register-click"
        >
          Create Account
        </a>
      {/if}
    </div>

    <!-- Mobile cart + hamburger -->
    <div class="md:hidden flex items-center gap-1">
    {#if cartCount > 0}
      <a href="/store/cart" class="cart-link" onclick={closeMobile} aria-label="Cart, {cartCount} item{cartCount === 1 ? '' : 's'}">
        <ShoppingCart size={20} />
        <span class="cart-badge">{cartCount}</span>
      </a>
    {/if}
    <button
      class="hamburger-btn"
      onclick={() => (mobileOpen = !mobileOpen)}
      aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
      aria-expanded={mobileOpen}
      class:open={mobileOpen}
    >
      {#if mobileOpen}
        <X size={22} />
      {:else}
        <Menu size={22} />
      {/if}
    </button>
    </div>
  </div>

  <!-- Mobile Menu — animated -->
  {#if mobileOpen}
    <div
      class="md:hidden mobile-menu"
      transition:slide={{ duration: 280 }}
    >
      <!-- Pink racing stripe across top -->
      <div class="racing-stripe"></div>

      <nav class="container mx-auto px-6 py-3 flex flex-col">
        {#each navLinks as link, i}
          <a
            href={link.href}
            class="mobile-nav-link"
            class:active={$page.url.pathname === link.href}
            onclick={closeMobile}
            in:fly={{ x: -60, duration: 250, delay: 60 + i * 70 }}
          >
            <span class="link-content">
              <ChevronRight size={14} class="link-chevron" />
              <span class="link-label">{link.label}</span>
            </span>
            <!-- Separator line with drive-across animation -->
            <div class="separator">
              <div class="separator-line"></div>
              <div class="separator-drive" style="animation-delay: {120 + i * 70}ms"></div>
            </div>
          </a>
        {/each}

        <!-- CTA section -->
        <div
          class="cta-section"
          in:fly={{ y: 16, duration: 250, delay: 380 }}
        >
          {#if user}
            <a href="/app/dashboard" class="mobile-cta-btn cta-dashboard" onclick={closeMobile}>
              <Gauge size={16} />
              Dashboard
            </a>
          {:else}
            <a
              href="/auth/login"
              class="mobile-cta-btn cta-login"
              onclick={closeMobile}
              data-umami-event="mobilenav-login-click"
            >
              Member Login
            </a>
            <a
              href="/auth/register"
              class="mobile-cta-btn cta-waitlist"
              onclick={closeMobile}
              data-umami-event="mobilenav-register-click"
            >
              Create Account
            </a>
          {/if}
        </div>
      </nav>
    </div>
  {/if}
</header>

<style>
  header {
    background: transparent;
  }

  header.scrolled {
    background: rgba(10, 10, 10, 0.92);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--border);
    box-shadow: 0 4px 30px rgba(0, 0, 0, 0.3);
    /* Force GPU compositing layer — fixes backdrop-filter pixel artifacts on mobile */
    transform: translateZ(0);
    will-change: backdrop-filter;
  }

  /* ── Desktop nav ──────────────────────────────────────── */
  .nav-link {
    color: #a0a0a0;
    text-decoration: none;
    position: relative;
  }

  .nav-link::after {
    content: '';
    position: absolute;
    bottom: -2px;
    left: 0;
    width: 0;
    height: 2px;
    background: var(--accent);
    transition: width 0.2s ease;
  }

  .nav-link:hover { color: #f0f0f0; }

  .nav-link:hover::after,
  .nav-link.active::after { width: 100%; }

  /* ── Cart icon ──────────────────────────────────────── */
  .cart-link {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.5rem;
    color: #a0a0a0;
    text-decoration: none;
    transition: color 0.2s;
  }

  .cart-link:hover { color: #f0f0f0; }

  .cart-badge {
    position: absolute;
    top: 0;
    right: -2px;
    min-width: 1.125rem;
    height: 1.125rem;
    padding: 0 0.25rem;
    border-radius: 999px;
    background: #d80b7a;
    color: #fff;
    font-size: 0.6875rem;
    font-weight: 700;
    line-height: 1.125rem;
    text-align: center;
  }

  /* ── Hamburger ──────────────────────────────────────── */
  .hamburger-btn {
    padding: 0.5rem;
    border-radius: 0.375rem;
    color: #a0a0a0;
    transition: all 0.2s;
    border: none;
    background: transparent;
    cursor: pointer;
  }

  .hamburger-btn:hover { color: #f0f0f0; }

  .hamburger-btn.open {
    color: var(--accent-text);
  }

  /* ── Mobile menu ──────────────────────────────────────── */
  .mobile-menu {
    background: rgba(10, 10, 10, 0.98);
    backdrop-filter: blur(16px);
    -webkit-backdrop-filter: blur(16px);
    border-top: 1px solid var(--border);
    overflow: hidden;
  }

  /* Pink racing stripe — drives across the top of the menu */
  .racing-stripe {
    height: 2px;
    background: linear-gradient(90deg, transparent, var(--accent), var(--accent), transparent);
    animation: stripe-drive 0.6s ease-out forwards;
    transform-origin: left;
  }

  @keyframes stripe-drive {
    from { transform: scaleX(0); }
    to   { transform: scaleX(1); }
  }

  /* ── Nav links ──────────────────────────────────────── */
  .mobile-nav-link {
    text-decoration: none;
    display: block;
    padding: 0;
  }

  .link-content {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    padding: 0.875rem 0.25rem;
    transition: all 0.2s;
  }

  :global(.link-chevron) {
    color: var(--accent);
    opacity: 0;
    transform: translateX(-8px);
    transition: all 0.2s ease;
    flex-shrink: 0;
  }

  .link-label {
    font-size: 1.125rem;
    font-weight: 600;
    color: #a0a0a0;
    transition: all 0.2s;
    font-family: 'Barlow Condensed', sans-serif;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .mobile-nav-link:hover .link-label,
  .mobile-nav-link.active .link-label {
    color: #f0f0f0;
  }

  .mobile-nav-link:hover :global(.link-chevron),
  .mobile-nav-link.active :global(.link-chevron) {
    opacity: 1;
    transform: translateX(0);
  }

  .mobile-nav-link.active .link-label {
    color: var(--accent-text);
  }

  /* ── Separator with drive-across animation ─────────── */
  .separator {
    position: relative;
    height: 1px;
    overflow: hidden;
  }

  .separator-line {
    position: absolute;
    inset: 0;
    background: var(--border);
  }

  .separator-drive {
    position: absolute;
    top: 0;
    left: 0;
    height: 100%;
    width: 100%;
    background: linear-gradient(
      90deg,
      transparent 0%,
      var(--accent) 15%,
      var(--accent) 45%,
      rgba(237, 12, 133, 0.3) 70%,
      transparent 100%
    );
    transform: translateX(-100%);
    animation: drive-across 0.5s ease-out forwards;
  }

  @keyframes drive-across {
    from { transform: translateX(-100%); }
    to   { transform: translateX(100%); }
  }

  /* ── CTA section ──────────────────────────────────── */
  .cta-section {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    padding-top: 1rem;
    margin-top: 0.5rem;
  }

  .mobile-cta-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 0.75rem 1.5rem;
    border-radius: 0.5rem;
    font-size: 0.9375rem;
    font-weight: 600;
    text-decoration: none;
    transition: all 0.2s;
    text-align: center;
  }

  .cta-login {
    background: transparent;
    border: 1px solid var(--border);
    color: #a0a0a0;
  }

  .cta-login:hover {
    border-color: var(--accent);
    color: #f0f0f0;
  }

  .cta-dashboard {
    background: transparent;
    border: 1px solid var(--border);
    color: #a0a0a0;
  }

  .cta-dashboard:hover {
    border-color: var(--accent);
    color: #f0f0f0;
  }

  .cta-waitlist {
    background: #d80b7a; /* Matches btn-primary — 4.94:1 with white (WCAG AA) */
    border: 1px solid #d80b7a;
    color: white;
    position: relative;
    overflow: hidden;
  }

  /* Shimmer sweep on the waitlist button */
  .cta-waitlist::after {
    content: '';
    position: absolute;
    top: 0;
    left: -100%;
    width: 60%;
    height: 100%;
    background: linear-gradient(
      90deg,
      transparent,
      rgba(255, 255, 255, 0.15),
      transparent
    );
    animation: btn-shimmer 2s ease-in-out 0.5s infinite;
  }

  @keyframes btn-shimmer {
    0%, 100% { left: -100%; }
    50%      { left: 140%; }
  }

  .cta-waitlist:hover {
    filter: brightness(1.15);
    box-shadow: 0 0 20px rgba(237, 12, 133, 0.35);
  }
</style>
