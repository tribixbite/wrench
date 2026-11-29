import { enhance } from '$app/forms';

/**
 * `use:enhance` for merch forms (store + cart).
 *
 * SvelteKit's enhance() can't follow a redirect to another origin, and our
 * checkout actions 303 to Square's hosted checkout. External redirects are
 * sent through window.location; everything else behaves like normal enhance
 * (re-runs load functions so the header cart count updates, no full reload).
 * Without JS the forms still work as plain POSTs.
 */
export function merchEnhance(
  form: HTMLFormElement,
  opts: { onSubmit?: () => void; onDone?: () => void } = {}
) {
  return enhance(form, () => {
    opts.onSubmit?.();
    return async ({ result, update }) => {
      if (result.type === 'redirect' && /^https?:\/\//.test(result.location)) {
        window.location.href = result.location;
        return; // leave onDone un-called so the button stays "Opening checkout…"
      }
      await update({ reset: false });
      opts.onDone?.();
    };
  });
}
