<script lang="ts">
  /**
   * Product photo viewer for merch cards. One photo looks like a plain image;
   * two or more get prev/next arrows, dots, swipe (touch/pen) and Left/Right
   * arrow keys when focused. Photos come from the item in Square, in order.
   */
  import { ChevronLeft, ChevronRight } from 'lucide-svelte';

  interface Props {
    images: string[];
    alt: string;
  }
  const { images, alt }: Props = $props();

  let index = $state(0);
  const count = $derived(images.length);
  const multi = $derived(count > 1);

  // Keep the index valid if the photo list changes.
  $effect(() => {
    if (index >= count) index = 0;
  });

  function go(to: number) {
    if (!multi) return;
    index = (to + count) % count;
  }

  function onKeydown(e: KeyboardEvent) {
    if (!multi) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
  }

  // Swipe: horizontal drag of 40px+ on touch/pen changes photo.
  let startX: number | null = null;
  let startY = 0;
  function onPointerDown(e: PointerEvent) {
    if (!multi || e.pointerType === 'mouse') return;
    startX = e.clientX;
    startY = e.clientY;
  }
  function onPointerUp(e: PointerEvent) {
    if (startX === null) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    startX = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(index + (dx < 0 ? 1 : -1));
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="gallery"
  class:multi
  role={multi ? 'region' : undefined}
  aria-roledescription={multi ? 'carousel' : undefined}
  aria-label={multi ? `${alt} photos` : undefined}
  tabindex={multi ? 0 : undefined}
  onkeydown={onKeydown}
  onpointerdown={onPointerDown}
  onpointerup={onPointerUp}
  onpointercancel={() => (startX = null)}
>
  {#each images as src, i (src)}
    <img
      {src}
      alt={multi ? `${alt} — photo ${i + 1} of ${count}` : alt}
      class="photo"
      class:active={i === index}
      aria-hidden={i !== index}
      loading="lazy"
      width="800"
      height="800"
      draggable="false"
    />
  {/each}

  {#if multi}
    <button type="button" class="nav prev" onclick={() => go(index - 1)} aria-label="Previous photo">
      <ChevronLeft size={18} />
    </button>
    <button type="button" class="nav next" onclick={() => go(index + 1)} aria-label="Next photo">
      <ChevronRight size={18} />
    </button>
    <div class="dots">
      {#each images as _, i}
        <button
          type="button"
          class="dot"
          class:on={i === index}
          onclick={() => go(i)}
          aria-label="Show photo {i + 1} of {count}"
          aria-current={i === index ? 'true' : undefined}
        ></button>
      {/each}
    </div>
    <span class="sr-only" aria-live="polite">Photo {index + 1} of {count}</span>
  {/if}
</div>

<style>
  .gallery {
    position: relative;
    width: 100%;
    aspect-ratio: 1;
    overflow: hidden;
    background: var(--bg-elevated);
    touch-action: pan-y; /* let vertical scroll through; we handle horizontal swipes */
  }
  .gallery:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }

  .photo {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    opacity: 0;
    transition: opacity 0.25s ease, transform 0.4s ease;
    user-select: none;
  }
  .photo.active { opacity: 1; }
  .gallery:hover .photo.active { transform: scale(1.03); }

  .nav {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    width: 34px;
    height: 34px;
    border-radius: 50%;
    border: none;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.5);
    color: #fff;
    cursor: pointer;
    z-index: 2;
    opacity: 0.85;
    transition: opacity 0.15s, background 0.15s;
  }
  .nav:hover { background: rgba(0, 0, 0, 0.7); opacity: 1; }
  .nav:focus-visible { outline: 2px solid #fff; outline-offset: 2px; opacity: 1; }
  .prev { left: 0.5rem; }
  .next { right: 0.5rem; }

  /* On devices with a mouse, show arrows on hover/focus only (dots always show). */
  @media (hover: hover) {
    .nav { opacity: 0; }
    .gallery:hover .nav, .gallery:focus-within .nav { opacity: 0.85; }
  }

  .dots {
    position: absolute;
    left: 50%;
    bottom: 0.5rem;
    transform: translateX(-50%);
    display: flex;
    padding: 0 0.25rem;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.35);
    z-index: 2;
  }
  /* 22px tap target, 8px visible dot */
  .dot {
    width: 22px;
    height: 22px;
    padding: 0;
    border: none;
    background: none;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dot::before {
    content: '';
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.55);
    transition: background 0.15s, transform 0.15s;
  }
  .dot.on::before { background: #fff; transform: scale(1.2); }
  .dot:focus-visible { outline: 2px solid #fff; outline-offset: -3px; border-radius: 50%; }

  .sr-only {
    position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
    overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
  }

  @media (prefers-reduced-motion: reduce) {
    .photo { transition: none; }
    .gallery:hover .photo.active { transform: none; }
  }
</style>
