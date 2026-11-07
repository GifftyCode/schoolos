# Interface languages

The app can be read in **English** (default) and **French**. Each person chooses their own language; it is saved on their account and follows them to any device.

## What is translated

| Area | French |
| --- | --- |
| Sign-in, sign-up, password reset, email verification | Yes |
| Navigation, dashboards (parent home), offline banner and sync screens | Yes |
| Parent screens: fees and online payment, results and report cards, attendance, assignments, children, student profile | Yes |
| Calendar, messages, announcements, notification settings | Yes |
| Dates, weekdays, money and numbers | Follow the language everywhere |
| Notifications (in-app, email, SMS, WhatsApp) for attendance, results, report cards, fees, admissions, homework, behaviour | Yes |
| Emails (shell, verification, password reset, invitation, notices) | Yes |
| PDFs parents download: receipt, fee statement, report card, transcript | Yes |
| Staff and admin screens (finance, people, timetable, settings, staff leave and payroll notices, payslips, manifests) | Not yet: English |
| Public website | English only (its content is written by the school) |
| Text people type (messages, announcements, comments, names) | Shown as written |

Anything without a translation simply shows in English, so nothing breaks.

## How it works

- **Screens (client):** `client/src/lib/i18n/`. The English text on screen is the key. Call `t("English text")` (`useT()`), or `t("Hello {name}", { name })` for fill-ins. Shared pieces (buttons, alerts, badges, tabs, table headings, form labels, dialogs, select options, page headers, empty states) translate their own plain text, so a screen often needs no change beyond adding its text to the catalogue.
- **Outside React:** `tNow("text")`. **Bold or linked values inside a sentence:** `useRichT()`.
- **Messages and emails (server):** `server/utils/messages.js`. Write `tt("English {template}", { values })`; it is turned into each recipient's language when sent. Values can be text, another message, or a function of the language (dates and money).
- **PDFs:** `server/services/pdfReports.js` renders in the language of the person downloading. Avoid the narrow no-break space in amounts: the document fonts cannot draw it.
- **Account:** `User.language`, set with `PUT /api/auth/language`, and at sign-up from the language the page was shown in.

## Adding a language

1. Client: copy `client/src/lib/i18n/fr.ts` to a new file (for example `ha.ts`), translate the values, and register it in `client/src/lib/i18n/index.tsx` (`LANGUAGES` and `CATALOGS`).
2. Server: add the same language to `CATALOGS` in `server/utils/messages.js` and to `LANGUAGES`, and allow the code in `server/models/User.js` and `server/validators/authValidators.js` (two places).
3. Have a **native speaker review** it before parents see it. Payment, health and safety wording especially.
4. Check the PDFs: render a receipt and a report card in the new language and look at them (long words can overflow narrow columns; the fonts must contain the language's letters, which matters for Hausa, Yoruba and Igbo accents).
5. Run both test suites. The French catalogue tests check that fill-ins match between English and French.

## Known limits

- French wording was written without a native reviewer. Have one read it.
- Right-to-left languages (Arabic) would need layout work and are not supported yet.
