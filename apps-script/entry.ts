/**
 * Apps Script entry points (spec §8.1, §8.3, §8.4). `pnpm build:script` bundles
 * this file into `dist/apps-script/Code.gs`; the globals are exposed by assignment
 * at the bottom.
 */
import { SCHEMA_VERSION } from '../src/shared/sheetSchema';
import { coreEnv, jsonOutput, newSecret, PROP_SECRET, PROP_SHEET_ID } from './adapter';
import { handleRequest } from './core';
import { gas } from './gas';
import { formatWorkbook } from './sheetFormat';

interface PostEvent {
  postData?: { contents?: string };
}

/** Every extension call: `POST <exec>` with the JSON body as text. */
function doPost(e: PostEvent) {
  return jsonOutput(handleRequest(e?.postData?.contents ?? '', coreEnv()));
}

/** A browser visit to the /exec URL: proves the deployment answers JSON. Needs no secret, touches no data. */
function doGet() {
  return jsonOutput({ ok: true, data: { app: 'alonak', schemaVersion: SCHEMA_VERSION } });
}

/** Adds the `آلونک` menu: `راه‌اندازی` and `قالب‌بندی شیت`. */
function onOpen() {
  gas()
    .SpreadsheetApp.getUi()
    .createMenu('آلونک')
    .addItem('راه‌اندازی', 'alonakSetup')
    .addItem('قالب‌بندی شیت', 'alonakFormat')
    .addToUi();
}

/**
 * `آلونک > قالب‌بندی شیت`: right-to-left tabs, colours, number formats and the
 * `خلاصه` tab with charts (sheetFormat.ts). Safe to run again.
 */
function alonakFormat() {
  const { SpreadsheetApp } = gas();
  const ui = SpreadsheetApp.getUi();
  const result = formatWorkbook(SpreadsheetApp, SpreadsheetApp.getActiveSpreadsheet());
  const added = result.addedHeaders.length
    ? `\n\nستون‌های اضافه‌شده: ${result.addedHeaders.join('، ')}`
    : '';
  ui.alert('آلونک', `قالب‌بندی انجام شد: زبانهٔ «${result.mainTab}» و زبانهٔ «خلاصه».${added}`, ui.ButtonSet.OK);
}

/**
 * `آلونک > راه‌اندازی`: stores this spreadsheet's ID, makes a secret (or keeps the
 * existing one unless the renter asks for a new one) and shows it.
 */
function alonakSetup() {
  const { SpreadsheetApp, PropertiesService } = gas();
  const ui = SpreadsheetApp.getUi();
  const props = PropertiesService.getScriptProperties();
  props.setProperty(PROP_SHEET_ID, SpreadsheetApp.getActiveSpreadsheet().getId());

  let secret = props.getProperty(PROP_SECRET);
  if (secret) {
    const answer = ui.alert(
      'آلونک',
      'رمز از قبل ساخته شده است. رمز تازه بسازم؟ با رمز تازه، افزونه تا وقتی رمز جدید را در تنظیماتش وارد نکنید وصل نمی‌شود.',
      ui.ButtonSet.YES_NO,
    );
    if (answer === ui.Button.YES) secret = null;
  }
  if (!secret) {
    secret = newSecret();
    props.setProperty(PROP_SECRET, secret);
  }
  ui.alert(
    'آلونک: راه‌اندازی',
    `این رمز را در تنظیمات افزونه، بخش «اتصال به شیت پیگیری»، وارد کنید:\n\n${secret}\n\n` +
      'سپس از Deploy > New deployment یک Web app بسازید (Execute as: Me، Who has access: Anyone) و آدرس /exec را هم در تنظیمات افزونه وارد کنید.',
    ui.ButtonSet.OK,
  );
}

// Globals by assignment (spec §8.4). The build also declares empty top-level stubs
// with these names so the script editor and the menu can see them.
const g = globalThis as Record<string, unknown>;
g.doPost = doPost;
g.doGet = doGet;
g.onOpen = onOpen;
g.alonakSetup = alonakSetup;
g.alonakFormat = alonakFormat;
