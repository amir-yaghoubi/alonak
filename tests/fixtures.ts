import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(__dirname, 'fixtures', 'divar');

/** A recorded detail-API body from tests/fixtures/divar/<name>.json. */
export function loadJson(name: string): unknown {
  return JSON.parse(readFileSync(join(DIR, `${name}.json`), 'utf8'));
}

/** A trimmed saved Divar page from tests/fixtures/divar/<name>.html. */
export function loadHtml(name: string): string {
  return readFileSync(join(DIR, `${name}.html`), 'utf8');
}
