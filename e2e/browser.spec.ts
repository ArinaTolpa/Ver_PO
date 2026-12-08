import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  // Tutorial may be shown on first launch; hide it so it does not cover controls.
  await page.evaluate(() => localStorage.setItem('tutorialShown', 'true'));
  await page.reload();
});

test('И-9: переключение слайда нажатием на индикатор', async ({ page }) => {
  const slides = page.locator('.slide');
  const indicators = page.locator('.indicator');

  await expect(slides).toHaveCount(3);
  await expect(indicators).toHaveCount(3);
  await expect(slides.nth(0)).toHaveClass(/active/);
  await expect(slides.nth(1)).not.toHaveClass(/active/);

  await indicators.nth(1).click();

  await expect(slides.nth(0)).not.toHaveClass(/active/);
  await expect(slides.nth(1)).toHaveClass(/active/);
  await expect(indicators.nth(1)).toHaveClass(/active/);
  await expect(slides.nth(1)).toBeVisible();
});

test('И-3 (частичный E2E): DOM-кнопка выполняет действие и обновляет статус', async ({ page }) => {
  await page.getByRole('button', { name: 'Подтвердить' }).click();
  await expect(page.locator('#statusText')).toContainText('Подтверждено');
  // Это проверяет реальный браузерный DOM click, но не подачу жеста через onResults().
});

test('И-5: браузерный hit-test определяет кнопку под координатой', async ({ page }) => {
  const button = page.locator('#confirmBtn');
  const box = await button.boundingBox();
  expect(box).not.toBeNull();

  const hit = await page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    return element?.closest('#confirmBtn')?.id ?? null;
  }, {
    x: box!.x + box!.width / 2,
    y: box!.y + box!.height / 2,
  });

  expect(hit).toBe('confirmBtn');
  await expect(button).toBeVisible();
});

test('И-8: отказ в разрешении камеры отображается пользователю', async ({ page, context }) => {
  await context.grantPermissions([]);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: () => Promise.reject(
          Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' }),
        ),
      },
    });
  });
  await page.reload();

  await page.getByRole('button', { name: /Запустить камеру/ }).click();
  await expect(page.locator('#statusText')).toContainText(/доступ|разреш|камер/i, {
    timeout: 15_000,
  });
  await expect(page.locator('#btnStart')).toBeEnabled();
});

test('кнопка туториала открывает и закрывает диалог', async ({ page }) => {
  const tutorial = page.locator('#tutorial');
  await expect(tutorial).not.toHaveClass(/show/);

  await page.locator('#tutorialBtn').click();
  await expect(tutorial).toHaveClass(/show/);

  await page.locator('#closeTutorialBtn').click();
  await expect(tutorial).not.toHaveClass(/show/);
});

test('canvas и виртуальный курсор не перехватывают pointer events', async ({ page }) => {
  const pointerEvents = await page.evaluate(() => ({
    canvas: getComputedStyle(document.querySelector('#debug-canvas')!).pointerEvents,
    cursor: getComputedStyle(document.querySelector('#gestureCursor')!).pointerEvents,
  }));
  expect(pointerEvents).toEqual({ canvas: 'none', cursor: 'none' });
});
