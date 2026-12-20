<script lang="ts">
  import { ArrowRight } from 'lucide-svelte';
</script>

<!-- Replaces the old waitlist form: send new people to sign-up, members to login. -->
<div class="join-cta">
  <a href="/auth/register" class="btn btn-primary btn-lg" data-umami-event="join-cta-register-click">
    Create Account <ArrowRight size={18} />
  </a>
  <p class="join-login">
    Already a member? <a href="/auth/login" data-umami-event="join-cta-login-click">Member Login</a>
  </p>
</div>

<style>
  .join-cta {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.875rem;
  }
  .join-login {
    color: var(--text-secondary);
    font-size: 0.9375rem;
  }
  .join-login a {
    color: var(--accent);
    font-weight: 600;
  }
  .join-login a:hover {
    text-decoration: underline;
  }
</style>
