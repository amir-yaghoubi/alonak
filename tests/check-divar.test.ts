import { describe, expect, it } from 'vitest';
import { tokensFromSearch } from '../scripts/check-divar';

describe('check:divar tokensFromSearch', () => {
  it('reads POST_ROW tokens in order, without repeats', () => {
    const row = (token: string) => ({ widget_type: 'POST_ROW', data: { action: { payload: { token } } } });
    const body = { list_widgets: [row('a'), { widget_type: 'BANNER', data: {} }, row('b'), row('a')] };
    expect(tokensFromSearch(body)).toEqual(['a', 'b']);
  });
  it('is empty for an unexpected shape', () => {
    expect(tokensFromSearch(null)).toEqual([]);
    expect(tokensFromSearch({ list_widgets: 'x' })).toEqual([]);
  });
});
