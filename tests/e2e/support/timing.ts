/**
 * Test-only countdown lengths (`?linger=`), scaled on a slow machine (E2E_SLOW_MACHINE, see
 * playwright.config.ts): at 0.7 s a countdown could end before a slow machine got to check it.
 * ×3 still left [UI-46] "removes it at once" (within half a countdown) failing 1 run in 20 on the
 * loaded VPS, so ×5.
 */
export const lingerMs = (ms: number) => (process.env.E2E_SLOW_MACHINE ? ms * 5 : ms);
