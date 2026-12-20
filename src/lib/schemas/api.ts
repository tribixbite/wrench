/**
 * Shared Zod schemas for all Wrench Club API request and response bodies.
 *
 * Pure Zod — no @asteasolutions/zod-to-openapi import here. OpenAPI metadata
 * (descriptions, titles, examples) is added in src/lib/server/openapi.ts
 * after extendZodWithOpenApi() is called. This keeps schemas tree-shakeable
 * and importable in test environments without side effects.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Waitlist
// ---------------------------------------------------------------------------

/** Request body for POST /api/waitlist */
export const WaitlistPostBody = z.object({
  email: z.string().email(),
  name: z.string().max(80).optional()
});

/** Success response for POST /api/waitlist */
export const WaitlistSuccessResponse = z.object({
  message: z.string()
});

/** Error response shared across all endpoints */
export const ErrorResponse = z.object({
  error: z.string()
});

// ---------------------------------------------------------------------------
// Bookings — availability
// ---------------------------------------------------------------------------

/** Request body for POST /api/bookings/availability */
export const AvailabilityPostBody = z.object({
  /** Bay type — narrows the team-member search to bays of that type */
  bayType: z.enum(['flat', 'hoist']),
  /** Number of hours (1-8) */
  hours: z.number().int().min(1).max(8),
  /** Specific bay id (1-6); omit to search any bay of the chosen type */
  bayNumber: z.number().int().min(1).max(5).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
});

/** A single availability slot (flattened from Square Bookings response) */
export const AvailabilitySlot = z.object({
  startAt: z.string(),
  teamMemberId: z.string(),
  bayNumber: z.number().int(),
  durationMinutes: z.number().int(),
  serviceVariationId: z.string()
});

/** Response for POST /api/bookings/availability */
export const AvailabilityPostResponse = z.object({
  slots: z.array(AvailabilitySlot)
});

// ---------------------------------------------------------------------------
// Bookings — create
// ---------------------------------------------------------------------------

/** Request body for POST /api/bookings/create */
export const BookingCreateBody = z
  .object({
  bayNumber: z.number().int().min(1).max(5),
  bayType: z.enum(['flat', 'hoist']),
  hours: z.number().int().min(1).max(8),
  startAt: z.string().datetime(),
  /**
   * Card-on-file ID OR a single-use card nonce from Web Payments SDK tokenize.
   * Optional only with useGiftCard (when the gift card balance covers it all).
   */
  sourceId: z.string().min(1).optional(),
  /** When true and sourceId is a nonce, save the card to the customer for future bookings */
  saveCard: z.boolean().optional(),
  /** Pay from the member's linked gift card balance first; sourceId covers any remainder */
  useGiftCard: z.boolean().optional(),
  note: z.string().max(500).optional()
  })
  .refine((b) => b.useGiftCard || !!b.sourceId, { message: 'Choose a card to pay with', path: ['sourceId'] });

/** Response for POST /api/bookings/create */
export const BookingCreateResponse = z.object({
  bookingId: z.string(),
  orderId: z.string(),
  paymentId: z.string(),
  amountCents: z.number().int(),
  savedCardId: z.string().optional(),
  giftCardCents: z.number().int().optional(),
  cardCents: z.number().int().optional()
});

// ---------------------------------------------------------------------------
// Payments — saved cards on file
// ---------------------------------------------------------------------------

export const SavedCard = z.object({
  id: z.string(),
  brand: z.string(),
  last4: z.string(),
  expMonth: z.number().int(),
  expYear: z.number().int(),
  cardholderName: z.string()
});

export const SavedCardsResponse = z.object({
  cards: z.array(SavedCard),
  error: z.string().optional()
});

// ---------------------------------------------------------------------------
// Bookings — cancel
// ---------------------------------------------------------------------------

/** Request body for POST /api/bookings/cancel */
export const BookingCancelBody = z.object({
  bookingId: z.string().min(1)
});

/** Response for POST /api/bookings/cancel */
export const BookingCancelResponse = z.object({
  bookingId: z.string(),
  refundedCents: z.number().int().optional(),
  giftCardRefundCents: z.number().int().optional()
});

// ---------------------------------------------------------------------------
// Bookings — list
// ---------------------------------------------------------------------------

/** A single booking from the list response */
export const BookingItem = z.object({
  id: z.string().optional(),
  version: z.number().int().optional(),
  status: z.string().optional(),
  startAt: z.string().optional(),
  locationId: z.string().optional(),
  customerId: z.string().optional(),
  customerNote: z.string().optional(),
  sellerNote: z.string().optional(),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  appointmentSegments: z.array(z.object({
    teamMemberId: z.string().optional(),
    durationMinutes: z.number().int(),
    serviceVariationId: z.string().optional()
  })).optional()
});

/** Response for GET /api/bookings/list */
export const BookingListResponse = z.object({
  bookings: z.array(BookingItem),
  error: z.string().optional()
});

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

/** A single catalog item variation */
export const CatalogVariation = z.object({
  id: z.string(),
  name: z.string(),
  priceCents: z.number().int(),
  currency: z.string(),
  pricingType: z.string()
});

/** A single Square catalog item */
export const CatalogItem = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  variations: z.array(CatalogVariation)
});

/** Response for GET /api/catalog */
export const CatalogResponse = z.object({
  items: z.array(CatalogItem),
  error: z.string().optional()
});

// ---------------------------------------------------------------------------
// Resend verification
// ---------------------------------------------------------------------------

/** Response for POST /api/resend-verification */
export const ResendVerificationResponse = z.object({
  ok: z.boolean(),
  message: z.string().optional()
});
