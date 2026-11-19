// R-498: the OS a native app runs on, as the app's words name it: the reminders' settings ([UI-106]), the keychain's
// ([SYNC-21]) and the cleared storage's screen ([UI-111]) all say it. iOS on the iPad too (D164).

/** A native app's OS, as its words name it (ADR 207 decision 3, Q128). */
export type NativeOs = 'macOS' | 'iOS';
