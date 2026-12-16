/**
 * The Dollar rate scenario's last-edited stamp (spec §7.2). Pure.
 */
import { toPersianDigits } from '@/src/format/persian';

/** The stamp turns amber when it is older than this. */
export const STALE_AFTER_DAYS = 30;

const DAY = 24 * 60 * 60 * 1000;

const JALALI = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Tehran',
});

export interface DollarStamp {
  /** `امروز` or `۳ روز پیش` */
  relative: string;
  /** Absolute Jalali date, e.g. `۲۵ آذر ۱۴۰۵` (empty when unreadable). */
  jalali: string;
  /** Older than 30 days: shown amber on the settings page and the card footer. */
  stale: boolean;
}

/** Describe `dollarEditedAt` as seen at `now`. */
export function describeDollarStamp(editedAt: string, now: Date): DollarStamp {
  const at = new Date(editedAt);
  if (Number.isNaN(at.getTime())) return { relative: 'نامعلوم', jalali: '', stale: true };
  // A stamp in the future (clock skew between synced browsers) reads as today.
  const days = Math.max(0, Math.floor((now.getTime() - at.getTime()) / DAY));
  return {
    relative: days === 0 ? 'امروز' : `${toPersianDigits(days)} روز پیش`,
    jalali: JALALI.format(at),
    stale: days > STALE_AFTER_DAYS,
  };
}
