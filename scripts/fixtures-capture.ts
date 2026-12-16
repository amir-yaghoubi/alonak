/**
 * pnpm fixtures:capture [--strip-optional] [--html] <name>=<token> | <token> …
 *
 * Records live Divar responses into tests/fixtures/divar/ (spec §4.7):
 *   - `<name>=<token>`        detail API JSON → <name>.json (trimmed, contact data removed).
 *                             A non-200 answer is written as a stub: {"__stub": true, status, body}.
 *   - `--html <name>=<token>` the Detail page HTML → <name>.html (scripts, styles, head,
 *                             images and description text removed).
 *   - `--strip-optional`      before a JSON capture: also delete area / year built / rooms
 *                             and the floor row (a hand-edited fixture; put "edited" in its name).
 * Flags apply to the next capture only.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Window } from 'happy-dom';

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'tests', 'fixtures', 'divar');
const API = 'https://api.divar.ir/v8/posts-v2/web/';
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/** Sections parseListing needs; everything else (images, map, description, notes) is dropped. */
const KEEP_SECTIONS = new Set(['TITLE', 'LIST_DATA']);
const OPTIONAL_INFO_TITLES = new Set(['متراژ', 'ساخت', 'اتاق']);

/** Iranian mobile / landline numbers in Latin or Persian digits, optionally separated. */
const PHONE = /(?:\+98|۰|0)[\s-]?[9۹][0-9۰-۹\s-]{8,12}[0-9۰-۹]|(?:0|۰)[1-8۱-۸][0-9۰-۹]{1,2}[\s-]?[0-9۰-۹]{7,8}/g;

type Json = unknown;

function redactPhones(value: Json): Json {
  if (typeof value === 'string') return value.replace(PHONE, '[redacted]');
  if (Array.isArray(value)) return value.map(redactPhones);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactPhones(v)]));
  }
  return value;
}

interface Widget {
  widget_type: string;
  data?: Record<string, unknown> & { items?: { title?: string }[]; title?: string };
}
interface Section {
  section_name: string;
  widgets: Widget[];
}

function trimDetail(body: Record<string, unknown>, stripOptional: boolean): Json {
  const sections = (body.sections as Section[] | undefined) ?? [];
  const kept = sections
    .filter((s) => KEEP_SECTIONS.has(s.section_name))
    .map((s) => {
      if (s.section_name === 'TITLE') {
        return { ...s, widgets: s.widgets.filter((w) => w.widget_type === 'LEGEND_TITLE_ROW') };
      }
      let widgets = s.widgets.filter((w) => w.widget_type !== 'SELECTOR_ROW');
      if (stripOptional) {
        widgets = widgets
          .map((w) =>
            w.widget_type === 'GROUP_INFO_ROW' && w.data?.items
              ? { ...w, data: { ...w.data, items: w.data.items.filter((i) => !OPTIONAL_INFO_TITLES.has(i.title ?? '')) } }
              : w,
          )
          .filter((w) => !(w.widget_type === 'UNEXPANDABLE_ROW' && w.data?.title === 'طبقه'));
      }
      return { ...s, widgets };
    });
  const seo = body.seo as { web_info?: unknown } | undefined;
  return redactPhones({
    sections: kept,
    seo: { web_info: seo?.web_info },
    city: body.city,
    category: body.category,
  });
}

function trimHtml(html: string): string {
  const window = new Window({ url: 'https://divar.ir/' });
  const doc = window.document;
  doc.write(html);
  doc.querySelectorAll('script, style, noscript, link, meta, svg, img, picture, iframe, template').forEach((el) => el.remove());
  doc.querySelectorAll('.kt-description-row__text').forEach((el) => {
    el.textContent = '[توضیحات حذف شد]';
  });
  for (const el of doc.querySelectorAll('*')) {
    for (const attr of [...el.attributes]) {
      if (attr.name === 'style' || attr.name === 'srcset' || attr.name.startsWith('on')) el.removeAttribute(attr.name);
    }
  }
  const root = doc.documentElement;
  const out = `<!doctype html>\n<html${[...root.attributes].map((a) => ` ${a.name}="${a.value}"`).join('')}>\n<body>${doc.body.innerHTML}</body>\n</html>\n`;
  void window.happyDOM.close();
  return String(redactPhones(out)).replace(/<!--.*?-->/gs, '');
}

async function captureJson(name: string, token: string, stripOptional: boolean): Promise<void> {
  const res = await fetch(API + encodeURIComponent(token), { headers: { 'User-Agent': UA } });
  const text = await res.text();
  let parsed: Json = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    /* keep raw text */
  }
  const out =
    res.status === 200 && parsed && typeof parsed === 'object'
      ? trimDetail(parsed as Record<string, unknown>, stripOptional)
      : { __stub: true, status: res.status, body: redactPhones(parsed) };
  await writeFile(join(OUT_DIR, `${name}.json`), JSON.stringify(out, null, 2) + '\n');
  console.log(`${name}.json ← ${token} (HTTP ${res.status}${stripOptional ? ', optional fields stripped' : ''})`);
}

async function captureHtml(name: string, token: string): Promise<void> {
  const res = await fetch(`https://divar.ir/v/x/${encodeURIComponent(token)}`, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`Detail page ${token}: HTTP ${res.status}`);
  const html = trimHtml(await res.text());
  await writeFile(join(OUT_DIR, `${name}.html`), html);
  console.log(`${name}.html ← ${token} (${Math.round(html.length / 1024)} KB)`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length === 0) {
    console.error('usage: pnpm fixtures:capture [--strip-optional] [--html] <name>=<token> | <token> …');
    process.exit(2);
  }
  await mkdir(OUT_DIR, { recursive: true });
  let html = false;
  let stripOptional = false;
  for (const arg of args) {
    if (arg === '--html') html = true;
    else if (arg === '--strip-optional') stripOptional = true;
    else {
      const [name, token] = arg.includes('=') ? (arg.split('=', 2) as [string, string]) : [arg, arg];
      if (html) await captureHtml(name, token);
      else await captureJson(name, token, stripOptional);
      html = false;
      stripOptional = false;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
