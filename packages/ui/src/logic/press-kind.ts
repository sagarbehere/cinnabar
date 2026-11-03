// D96, review F5 of da621b1: what a press is made with, asked one way: a mouse's (a trackpad's too, which browsers report
// as a mouse) drags at once and right-clicks; a finger's or a pen's long-presses and scrolls the list, and drags only once
// a hold has lifted its row, on the phone and wherever the main pointer is a finger (ADR 191). The key glyphs ask another
// question (`key-hints.ts`: a finger or a pen hides them, a press of unknown kind keeps them).

/** The press is a mouse's (or a trackpad's), not a finger's or a pen's. */
export const byMouse = (e: { pointerType: string }): boolean => e.pointerType === 'mouse';
