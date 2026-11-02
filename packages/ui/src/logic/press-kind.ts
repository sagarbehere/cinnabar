// D96, review F5 of da621b1: what a press is made with, asked one way: a mouse's (a trackpad's too, which browsers report
// as a mouse) drags and right-clicks; a finger's or a pen's long-presses, scrolls the list and never drags. The key
// glyphs ask another question (`key-hints.ts`: a finger or a pen hides them, a press of unknown kind keeps them).

/** The press is a mouse's (or a trackpad's), not a finger's or a pen's. */
export const byMouse = (e: { pointerType: string }): boolean => e.pointerType === 'mouse';
