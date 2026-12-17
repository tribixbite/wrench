<script lang="ts">
  import { page } from '$app/stores';
  import SEO from '$lib/components/layout/SEO.svelte';

  // Membership prices from Square (root layout data), e.g. "$9.95".
  // yearlyPrice is null when no yearly plan is offered.
  const price = $derived($page.data.membershipPrice ?? '$9.95');
  const yearlyPrice = $derived<string | null>($page.data.yearlyMembershipPrice ?? null);
</script>

<SEO
  title="Terms of Service"
  description="The rules of the road for Wrench Club membership and bay use."
/>

<div class="page-header">
  <div class="container mx-auto px-6">
    <p class="overline">Legal</p>
    <h1 class="page-title font-display">Terms of Service</h1>
    <p class="page-sub">
      The rules of the road. Read these before you book your first bay — they cover
      membership, payments, safety, and what happens when things go sideways.
    </p>
    <p class="effective-date">Effective August 25, 2026</p>
  </div>
</div>

<div class="content-wrap">
  <div class="container mx-auto px-6">
    <div class="doc">

      <section class="doc-section">
        <h2>Who These Terms Apply To</h2>
        <p>
          These Terms of Service ("Terms") are a legal agreement between you and
          <strong>Wrench Club, LLC</strong>, a Michigan limited liability company
          located at 522 Stocking Ave NW, Grand Rapids, MI 49504
          ("Wrench Club", "we", "us", or "our"). By creating an account or using
          our website and facilities, you agree to these Terms.
        </p>
        <p>
          If you do not agree, do not create an account or use our services.
        </p>
      </section>

      <section class="doc-section">
        <h2>Eligibility</h2>
        <p>
          You must be at least <strong>18 years old</strong> to create an account
          or purchase a membership. By agreeing to these Terms you represent that
          you meet this requirement. We reserve the right to terminate accounts
          found to belong to minors.
        </p>
      </section>

      <section class="doc-section">
        <h2>Your Account</h2>
        <p>
          You're responsible for keeping your login credentials secure. Don't
          share your account — memberships are per person. Provide accurate
          information when you register; if anything changes (especially your
          email address), update it from your
          <a href="/app/profile">profile page</a>.
        </p>
        <p>
          You're responsible for all activity that occurs under your account.
          If you suspect unauthorized access, contact us immediately at
          <a href="mailto:info@thewrench.club">info@thewrench.club</a>.
        </p>
      </section>

      <section class="doc-section">
        <h2>Membership</h2>

        <h3>What's included</h3>
        <p>
          An active Wrench Club membership gives you access to the facility,
          clubhouse, tool library, scheduling system, and member events. Bay
          time is billed separately at the rates shown on the
          <a href="/pricing">Pricing page</a>.
        </p>

        <h3>Billing</h3>
        {#if yearlyPrice}
          <p>
            Membership is billed monthly or yearly, depending on the plan you
            choose, at the rate displayed during signup (currently
            <strong>{price}/month</strong> or <strong>{yearlyPrice}/year</strong>).
            Your membership auto-renews on the same date each month (monthly) or
            each year (yearly), and your card on file is charged automatically.
            All billing is processed by Square.
          </p>
        {:else}
          <p>
            Membership is billed monthly at the rate displayed during signup
            (currently <strong>{price}/month</strong>). Your membership auto-renews
            on the same date each month and your card on file is charged
            automatically. All billing is processed by Square.
          </p>
        {/if}

        <h3>Cancellation</h3>
        <p>
          You can cancel your membership at any time from your
          <a href="/app/profile">profile page</a> or by emailing us. Cancellation
          stops future billing; it does not issue a refund for the current billing
          period. Your access continues through the end of the period you've
          already paid for.
        </p>

        <h3>Refunds</h3>
        <p>
          Bay reservation fees are refundable if you cancel the reservation at
          least <strong>24 hours before</strong> the start time. Cancellations
          with less than 24 hours' notice are not refunded. Monthly membership
          fees are non-refundable once the billing period has begun.
        </p>

        <h3>Price changes</h3>
        <p>
          If we change the membership price, we'll notify you by email at least
          30 days in advance. Continuing your membership after the change takes
          effect constitutes acceptance of the new price.
        </p>
      </section>

      <section class="doc-section">
        <h2>Bay Reservations</h2>
        <p>
          Bay reservations are made through the member portal and confirmed via
          Square Bookings. A reservation holds a specific bay for a specific time
          block. Reservations are for your personal, non-commercial use only —
          you may not sublease or transfer your booking to another person.
        </p>
        <p>
          Show up on time. If you arrive more than 15 minutes late without
          notice, we may release your bay to another member. Repeated no-shows
          may result in booking restrictions or membership termination.
        </p>
      </section>

      <section class="doc-section">
        <h2>Facility Rules & Safety</h2>

        <h3>Orientation required</h3>
        <p>
          All new members must complete a facility orientation before their first
          bay session. Orientation covers equipment operation, safety protocols,
          and facility rules. We reserve the right to refuse bay access to
          anyone who has not been oriented.
        </p>

        <h3>You're working on your own vehicle</h3>
        <p>
          Wrench Club bays are for members working on their own personal vehicles.
          You may not use Wrench Club space to perform repairs for pay, to work on
          vehicles you don't own without the owner present, or to run a commercial
          operation of any kind.
        </p>

        <h3>Prohibited activities</h3>
        <ul>
          <li>Racing or speed modifications intended for closed-course racing events are permitted; street racing preparation is not</li>
          <li>Storing vehicles, parts, or tools in the facility between sessions (unless a monthly bay arrangement has been made with staff)</li>
          <li>Using the facility while under the influence of alcohol or drugs</li>
          <li>Bypassing safety equipment or operating hoists without staff authorization</li>
          <li>Bringing minors into the bay area</li>
        </ul>

        <h3>Member Code of Conduct</h3>
        <p>
          All members must follow the
          <a href="/Member%20Code%20of%20Conduct.pdf" target="_blank" rel="noopener noreferrer">
            Member Code of Conduct (PDF)
          </a>. Violations may result in immediate membership termination without
          refund.
        </p>
      </section>

      <section class="doc-section">
        <h2>Assumption of Risk & Liability</h2>
        <p>
          Working on vehicles involves inherent risks — heavy equipment, hydraulic
          lifts, chemicals, and tools. <strong>You use Wrench Club's facility at
          your own risk.</strong> By using the facility you acknowledge these risks
          and accept responsibility for your own safety.
        </p>
        <p>
          Wrench Club, LLC, its owners, employees, and agents are not liable for
          personal injury, property damage, or loss arising from your use of the
          facility, except in cases of gross negligence or willful misconduct on
          our part.
        </p>
        <p>
          You are responsible for any damage you cause to Wrench Club's equipment,
          facility, or other members' property. We reserve the right to bill you
          for the cost of repairs.
        </p>
      </section>

      <section class="doc-section">
        <h2>Intellectual Property</h2>
        <p>
          The Wrench Club name, logo, and website content are the property of
          Wrench Club, LLC. Don't use them without our written permission.
          User-generated content (like profile information or vehicle descriptions)
          remains yours — we don't claim ownership of it.
        </p>
      </section>

      <section class="doc-section">
        <h2>Termination</h2>
        <p>
          We may suspend or terminate your account and membership at any time for
          violation of these Terms, the Member Code of Conduct, or for any conduct
          we reasonably determine to be harmful to other members or the facility.
          In most cases we'll give you a warning first, but we're not obligated to.
        </p>
        <p>
          You can delete your own account at any time by contacting us at
          <a href="mailto:info@thewrench.club">info@thewrench.club</a>.
        </p>
      </section>

      <section class="doc-section">
        <h2>Disclaimer of Warranties</h2>
        <p>
          The website and member portal are provided "as is" without warranty of
          any kind. We don't guarantee the site will always be available, error-free,
          or that booking confirmations will never have a glitch. We'll do our best,
          but we can't make promises we can't keep.
        </p>
      </section>

      <section class="doc-section">
        <h2>Governing Law</h2>
        <p>
          These Terms are governed by the laws of the State of Michigan. Any
          disputes will be resolved in the courts of Kent County, Michigan. If
          any provision of these Terms is found unenforceable, the rest remain
          in effect.
        </p>
      </section>

      <section class="doc-section">
        <h2>Changes to These Terms</h2>
        <p>
          We may update these Terms from time to time. When we do, we'll update
          the effective date at the top and notify current members by email at
          least 7 days before changes take effect. Continued use of your account
          after that date means you accept the updated Terms.
        </p>
      </section>

      <section class="doc-section">
        <h2>Contact</h2>
        <p>
          Wrench Club, LLC<br />
          522 Stocking Ave NW<br />
          Grand Rapids, MI 49504<br />
          <a href="mailto:info@thewrench.club">info@thewrench.club</a>
        </p>
      </section>

    </div>
  </div>
</div>

<style>
  .page-header {
    padding-top: 8rem;
    padding-bottom: 4rem;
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
    font-size: clamp(2.5rem, 6vw, 4rem);
    font-weight: 900;
    color: var(--text-primary);
    line-height: 1;
    margin-bottom: 1.25rem;
  }

  .page-sub {
    font-size: 1.125rem;
    color: var(--text-secondary);
    max-width: 580px;
    line-height: 1.6;
    margin-bottom: 0.75rem;
  }

  .effective-date {
    font-size: 0.8125rem;
    color: var(--text-muted);
  }

  .content-wrap {
    padding: 4rem 0 6rem;
  }

  .doc {
    max-width: 720px;
    display: flex;
    flex-direction: column;
    gap: 3rem;
  }

  .doc-section h2 {
    font-size: 1.25rem;
    font-weight: 700;
    color: var(--text-primary);
    margin-bottom: 1rem;
    padding-bottom: 0.5rem;
    border-bottom: 1px solid var(--border);
  }

  .doc-section h3 {
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--text-primary);
    margin: 1.25rem 0 0.5rem;
  }

  .doc-section p {
    font-size: 0.9375rem;
    color: var(--text-secondary);
    line-height: 1.75;
    margin-bottom: 0.875rem;
  }

  .doc-section p:last-child {
    margin-bottom: 0;
  }

  .doc-section ul {
    list-style: disc;
    padding-left: 1.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-bottom: 0.875rem;
  }

  .doc-section li {
    font-size: 0.9375rem;
    color: var(--text-secondary);
    line-height: 1.6;
  }

  .doc-section a {
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .doc-section strong {
    color: var(--text-primary);
    font-weight: 600;
  }
</style>
