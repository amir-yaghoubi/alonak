import type { Split } from '@/src/cost/model';

/** Divar's non-numeric price sentinels: −1 توافقی, −2 معاوضه, −3 نامشخص (spec §4.3). */
export type SentinelKind = 'negotiable' | 'swap' | 'unspecified';

export interface PriceSentinel {
  /** Which advertised price carries the sentinel. */
  field: 'deposit' | 'rent';
  kind: SentinelKind;
}

/**
 * The recorded price inputs of a Listing (spec §4.3, §8.1 `price`).
 * The advertised split is `deposit`/`rent`; a sentinel nulls the field it sits on.
 */
export interface PriceInputs {
  deposit: number | null;
  rent: number | null;
  sentinel: PriceSentinel | null;
  convertible: boolean;
  /**
   * Conversion range ends from RENT_SLIDER, ordered by Deposit; one of them is the
   * advertised split. null without a Conversion range in RENT_SLIDER or when a price sentinel is present.
   */
  lowEnd: Split | null;
  highEnd: Split | null;
}

/** An optional numeric field: Divar's display text plus its number, null for rare shapes. */
export interface OptionalField {
  text: string;
  value: number | null;
}

/** `"۲ از ۴"` = floor 2 of 4. Rare shapes (`همکف`) keep only the text. */
export interface Floor {
  text: string;
  floor: number | null;
  of: number | null;
}

/** The Divar fields row's inputs (spec §4.3 tiers 2 and 3). */
export interface ListingFields {
  /** null = missing (absent in the response), never broken. */
  area: OptionalField | null;
  yearBuilt: OptionalField | null;
  rooms: OptionalField | null;
  floor: Floor | null;
  /** Absent means ✗. */
  elevator: boolean;
  parking: boolean;
}

export interface ParsedListing extends ListingFields {
  category: 'apartment-rent';
  title: string;
  neighbourhood: string | null;
  price: PriceInputs;
}

export type ParseResult =
  | { status: 'listing'; listing: ParsedListing }
  /** A valid Detail response for another category: no Info card, not broken. */
  | { status: 'not-rental'; category: string }
  /**
   * The response did not match the expected shape (spec §4.3 "Shape", "Three tiers").
   * `fields` is set when only the price inputs failed, for the fields row (spec §5.4).
   */
  | { status: 'broken'; reason: string; fields?: ListingFields };
