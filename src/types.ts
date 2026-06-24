// ─────────────────────────────────────────────────────────────────────
//  The shapes that flow through the pipeline.
//  Read this file first — it's the vocabulary for everything else.
// ─────────────────────────────────────────────────────────────────────

/**
 * Where a lead is in its journey. One field, the whole story.
 *   found            → we discovered the business but haven't written to it yet
 *   personalized     → an email is written and waiting to send
 *   sent             → the email went out
 *   skipped_no_email → no email address to reach them at
 *   skipped_no_hook  → nothing specific enough to say (specific-or-skip rule)
 *   skipped_suppressed → on your opt-out list (data/suppressed.json) — never contacted
 *   failed           → something broke while sending
 */
export type LeadStatus =
  | 'found'
  | 'personalized'
  | 'sent'
  | 'skipped_no_email'
  | 'skipped_no_hook'
  | 'skipped_suppressed'
  | 'failed';

/**
 * One business we found, plus everything we learn/do about it.
 * This is exactly what gets stored as a row in leads.json.
 */
export interface Lead {
  /** Stable id so we never email the same place twice (from Apify's placeId, or name+city). */
  id: string;

  // --- What we found (from Apify) ---
  business_name: string;
  category: string | null;
  city: string | null;
  state: string | null;
  website: string | null;
  email: string | null;
  rating: number | null;
  reviews_count: number | null;

  // --- What we decided ---
  segment: string | null; // which audience module this business matches

  // --- What we wrote (the email) ---
  opener: string | null; // the 20% personalized line
  email_subject: string | null;
  email_body: string | null;

  // --- Pipeline tracking ---
  status: LeadStatus;
  found_at: string;
  sent_at: string | null;
  last_error: string | null;
}

/** A finished, ready-to-send email. */
export interface GeneratedEmail {
  subject: string;
  body: string;
  opener: string;
  /** false when we couldn't find anything specific enough to say. */
  is_specific: boolean;
}

// ─────────────────────────────────────────────────────────────────────
//  Config — the user's business, filled in once (the setup wizard writes this).
// ─────────────────────────────────────────────────────────────────────

export interface SegmentConfig {
  /** Human label, e.g. "Medical Spa". */
  name: string;
  /** Category keywords that route a found business into this segment. */
  match: string[];
  /** How to write the opener for this audience (fed to the AI). */
  hook_guidance: string;
  /** Subject line. May use {{business_name}}. */
  subject_template: string;
  /**
   * The 80% body, written once. Slots:
   *   {{opener}}            — the one personalized line the AI writes per lead
   *   {{signature}}, {{physical_address}}, {{unsubscribe_line}} — from sender
   */
  body_template: string;
}

export interface Config {
  sender: {
    name: string;
    role: string;
    company: string;
    from_email: string;
    /** Your offer in one line, e.g. "we recover the revenue clinics lose to missed calls". */
    what_you_do: string;
    /** The single outcome you create, e.g. "more booked appointments without hiring". */
    core_outcome: string;
    /** The one action you want, e.g. 'reply "audit"'. */
    cta: string;
    signature: string;
    /** CAN-SPAM requires a real physical mailing address in every email. */
    physical_address: string;
    /** CAN-SPAM requires an easy way to opt out. */
    unsubscribe_line: string;
  };
  /** Who you serve, in plain words (used in the AI's voice). */
  customer: string;
  /**
   * YOUR brand voice — the part the onboarding/Settings screens collect and edit.
   * This drives how the AI sounds. Change it here (or in the UI) and every email shifts.
   */
  voice: {
    /** Free-text: how you sound. The most important field. */
    description: string;
    /** Words/labels that are "you", e.g. "patients, not customers". */
    words_we_use: string[];
    /** Words the AI must never use, e.g. "amazing", "game-changing". */
    avoid_words: string[];
    /** How long the AI-written opener should be. Set in Settings → The Barista. */
    opener_length?: 'short' | 'medium' | 'long';
    /** Optional extra steering for the opener, appended to (never replacing) the rules. */
    guidance?: string;
  };
  find: {
    apify: {
      /** Which Apify actor to run. Pluggable — swap the finder, keep the pipeline. */
      actor_id: string;
      /** The actor's input. Whatever that actor expects. */
      input: Record<string, unknown>;
    };
    max_leads_per_run: number;
  };
  sending: {
    /** Warm-up cap: most you'll send in one run today. Protects your inbox reputation. */
    daily_cap: number;
    warmup: { start: number; step: number; max: number };
    /** When true (default), ramp volume up gradually instead of sending the full cap on day one. */
    warmup_enabled?: boolean;
  };
  /** Fallback segment when a business matches none. */
  default_segment: string;
  segments: Record<string, SegmentConfig>;
  /**
   * Master switch. When true, the runner does nothing — "the pot's off the heat."
   * Flipped from the UI (Settings → The Steep). Absent/false = brewing as normal.
   */
  paused?: boolean;
}
