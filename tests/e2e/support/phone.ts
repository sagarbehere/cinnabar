// ADR 174: the phone project runs only the tests whose title carries `@phone`, written as is in the title (so the
// chooser finds it in the file's text, `scripts/test-impact/phone.ts`); the desktop projects skip them.
export const PHONE_TITLE = /@phone\b/;
