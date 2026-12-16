// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { findDetailAnchor, placeDetailPanel } from '@/src/divar/anchors';
import { loadHtml } from './fixtures';

function loadPage(name: string) {
  document.documentElement.innerHTML = new DOMParser()
    .parseFromString(loadHtml(name), 'text/html')
    .documentElement.innerHTML;
}

const titleOf = (el: Element | null) =>
  el?.querySelector('.kt-unexpandable-row__title')?.textContent?.trim();

describe('Detail anchor (spec §4.6) on a saved Detail page', () => {
  beforeEach(() => loadPage('detail-page'));

  it('finds the last price row', () => {
    const anchor = findDetailAnchor(document);
    expect(anchor).not.toBeNull();
    expect(titleOf(anchor)).toBe('ودیعه و اجاره');
  });

  it('places the panel directly under the price rows, before the description', () => {
    const host = document.createElement('alonak-detail');
    placeDetailPanel(findDetailAnchor(document)!, host);

    const rows = [...document.querySelectorAll('.kt-unexpandable-row')].map(titleOf);
    expect(rows).toContain('اجارهٔ ماهانه');
    expect(titleOf(host.previousElementSibling)).toBe('ودیعه و اجاره');

    const description = [...document.querySelectorAll('h2')].find((h) => h.textContent === 'توضیحات')!;
    expect(description).toBeTruthy();
    expect(host.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const deposit = [...document.querySelectorAll('.kt-unexpandable-row')].find((r) => titleOf(r) === 'ودیعه')!;
    expect(deposit.compareDocumentPosition(host) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('falls back to the Monthly rent row when the convertible row is absent', () => {
    const conv = [...document.querySelectorAll('.kt-unexpandable-row')].find(
      (r) => titleOf(r) === 'ودیعه و اجاره',
    )!;
    conv.remove();
    expect(titleOf(findDetailAnchor(document))).toBe('اجارهٔ ماهانه');
  });

  it('returns null on a page without price rows (e.g. a sale Listing)', () => {
    document.querySelectorAll('.kt-unexpandable-row').forEach((r) => {
      const t = titleOf(r);
      if (t === 'ودیعه' || t === 'اجارهٔ ماهانه' || t === 'ودیعه و اجاره') r.remove();
    });
    expect(findDetailAnchor(document)).toBeNull();
  });
});

describe('Detail anchor on a saved Convertible Detail page (waiwEzLy)', () => {
  beforeEach(() => loadPage('convertible-detail-page'));

  it('finds the RENT_SLIDER block when there are no price rows', () => {
    const anchor = findDetailAnchor(document);
    expect(anchor).not.toBeNull();
    expect(anchor!.querySelector('.kt-range-slider')).not.toBeNull();
  });

  it('places the panel under the slider block, before the floor row and the description', () => {
    const host = document.createElement('alonak-detail');
    placeDetailPanel(findDetailAnchor(document)!, host);
    const slider = document.querySelector('.kt-range-slider')!;
    expect(slider.compareDocumentPosition(host) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const floor = [...document.querySelectorAll('.kt-unexpandable-row')].find((r) => titleOf(r) === 'طبقه')!;
    expect(host.compareDocumentPosition(floor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const description = [...document.querySelectorAll('h2')].find((h) => h.textContent === 'توضیحات')!;
    expect(host.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('uses the slider’s parent when Divar renames the convert-slider wrapper', () => {
    const block = document.querySelector('.convert-slider')!;
    block.className = 'convert-slider-x1y2z';
    expect(findDetailAnchor(document)).toBe(block);
  });
});
