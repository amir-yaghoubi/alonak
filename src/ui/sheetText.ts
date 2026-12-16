/**
 * Persian copy for the Tracking sheet: the settings page's status line (spec §7.3)
 * and a card's inline write error (spec §8.5). The sheet modules return error kinds
 * and statuses; the words live here.
 */
import { toPersianDigits } from '@/src/format/persian';
import type { SheetError } from '@/src/sheet/client';
import { SCRIPT_UPDATE_URL, type ConnectionStatus, type ExecUrlError } from '@/src/sheet/connection';
import { SCHEMA_VERSION } from '@/src/shared/sheetSchema';

/** What went wrong, one phrase per `SheetError` kind. */
export const SHEET_ERROR_TEXT: Record<SheetError['kind'], string> = {
  bad_secret: 'رمز شیت اشتباه است.',
  schema_mismatch: 'نسخهٔ اسکریپت شیت با افزونه نمی‌خواند.',
  misconfigured: 'استقرار اسکریپت شیت درست تنظیم نشده.',
  bad_request: 'شیت درخواست را نپذیرفت.',
  retryable: 'به اسکریپت شیت نرسیدیم.',
};

/** The inline error for a write the sheet refused (spec §8.5 "Non-retryable"). */
export function writeErrorText(error: SheetError): string {
  if (error.kind === 'retryable') return 'ذخیره نشد. دوباره تلاش کنید.';
  return `ذخیره نشد: ${SHEET_ERROR_TEXT[error.kind]}`;
}

const EXEC_URL_ERROR_TEXT: Record<ExecUrlError, string> = {
  empty: 'آدرس /exec را وارد کنید.',
  shape: 'آدرس باید به شکل https://script.google.com/macros/s/…/exec باشد.',
};

export function execUrlErrorText(error: ExecUrlError): string {
  return EXEC_URL_ERROR_TEXT[error];
}

export interface StatusLine {
  tone: 'neutral' | 'busy' | 'ok' | 'error';
  text: string;
  link?: { href: string; text: string };
}

/** The settings page's status line for each connection status (spec §7.3). */
export function statusLine(status: ConnectionStatus): StatusLine {
  switch (status.kind) {
    case 'not-configured':
      return { tone: 'neutral', text: 'شیتی وصل نیست. آدرس و رمز را وارد کنید و «تست اتصال» را بزنید.' };
    case 'testing':
      return { tone: 'busy', text: 'در حال تست اتصال…' };
    case 'connected':
      return {
        tone: 'ok',
        text: `وصل است به «${status.title}» (نسخهٔ شیت ${toPersianDigits(status.schemaVersion)})`,
      };
    case 'misconfigured':
      return {
        tone: 'error',
        text: `${SHEET_ERROR_TEXT.misconfigured} پاسخ JSON نبود. در Deploy، گزینه‌های Execute as: Me و Who has access: Anyone را بررسی کنید.`,
      };
    case 'bad_secret':
      return { tone: 'error', text: SHEET_ERROR_TEXT.bad_secret };
    case 'schema_mismatch': {
      const theirs = status.scriptVersion ? toPersianDigits(status.scriptVersion) : 'نامعلوم';
      const ours = toPersianDigits(SCHEMA_VERSION);
      return {
        tone: 'error',
        text: `نسخهٔ اسکریپت شیت (${theirs}) با افزونه (${ours}) نمی‌خواند. اسکریپت شیت را به‌روز کنید.`,
        link: { href: SCRIPT_UPDATE_URL, text: 'دریافت اسکریپت تازه' },
      };
    }
    case 'unreachable':
      return { tone: 'error', text: `${SHEET_ERROR_TEXT.retryable} اینترنت را بررسی کنید و دوباره تلاش کنید.` };
  }
}
