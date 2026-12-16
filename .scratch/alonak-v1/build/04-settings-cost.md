# Settings page: Cost settings

Status: ready-for-agent
Blocked by: 01
Spec: §3.1, §6 (`costSettings`, versioned with migrations), §7.1, §7.2, §5.3 item 8 (amber stamp in the footer), §10 (`options_ui`, the action opens the page)

## What to build

- A full-tab options page (Svelte, RTL, Persian). The toolbar action opens it, and so does the Info card footer's Cost settings link.
- The Cost settings form:
  - one `ذخیره` button, a dirty indicator and discard;
  - inline validation with the §3.1 bounds;
  - Persian, Arabic-Indic and Latin digit input, reformatted on blur;
  - the dollar hint `= ۲۹۳ هزار تومان`;
  - the Commission no-agent hint;
  - `بازگشت به پیش‌فرض` with confirmation.
- `dollarEditedAt`:
  - bumped only by an r0/r6/r12 change;
  - shown as relative time + the Jalali date;
  - amber after 30 days, on the page and in the card footer.
- `costSettings` gets a version field and a migration hook.
- Leave placeholder sections for the Tracking sheet connection (06) and the Divar status (05).

## Acceptance criteria

- Saving valid settings updates open Info cards live. An invalid field blocks save.
- Table tests cover input parsing and validation.
- Reset restores the defaults and makes the stamp amber, since the defaults are older than 30 days.
