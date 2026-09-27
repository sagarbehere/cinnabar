import { expect, row, test } from './support';

test.describe('completing', () => {
  test('[UI-17] a completed task stays struck through in the view; reopening it removes the strikethrough at once', async ({ app: page }) => {
    const task = row(page, 'Call electrician about the inverter');
    const box = task.getByRole('checkbox');

    await box.click();
    await expect(box).toHaveAttribute('aria-checked', 'true');
    await expect(task).toHaveClass(/struck/);

    // Clicking again reopens it: no checkmark and no strikethrough, without leaving the view.
    await box.click();
    await expect(box).toHaveAttribute('aria-checked', 'false');
    await expect(task).not.toHaveClass(/struck/);

    // The same after Undo.
    await box.click();
    await expect(task).toHaveClass(/struck/);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    await expect(box).toHaveAttribute('aria-checked', 'false');
    await expect(task).not.toHaveClass(/struck/);
  });
});
