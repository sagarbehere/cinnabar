/** The platform's command modifier for key presses: `${mod}+k` (R-41: the one place that asks the platform). */
export const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
