import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.SMOKE_BASE_URL ?? 'http://127.0.0.1:3100';
const output = process.env.ODDIO_SCREENSHOT_DIR ?? 'artifacts/oddio-magicpath';
const variants = [
  { locale: 'ar', label: 'desktop', width: 1440, height: 960 },
  { locale: 'en', label: 'desktop', width: 1440, height: 960 },
  { locale: 'ar', label: 'mobile', width: 390, height: 844 },
  { locale: 'en', label: 'mobile', width: 390, height: 844 },
];

const browseVariants = [
  { locale: 'ar', route: 'discover', label: 'desktop', width: 1440, height: 960 },
  { locale: 'ar', route: 'podcasts', label: 'mobile', width: 390, height: 844 },
  { locale: 'en', route: 'search', label: 'desktop', width: 1440, height: 960 },
  { locale: 'ar', route: 'search', label: 'mobile', width: 390, height: 844 },
  { locale: 'en', route: 'artists', label: 'desktop', width: 1440, height: 960 },
  { locale: 'ar', route: 'artists', label: 'mobile', width: 390, height: 844 },
  { locale: 'en', route: 'podcasts', label: 'desktop', width: 1440, height: 960 },
  { locale: 'ar', route: 'discover', label: 'mobile', width: 390, height: 844 },
  { locale: 'en', route: 'genres', label: 'mobile', width: 390, height: 844 },
];

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const measurements = [];

try {
  for (const { locale, label, width, height } of variants) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    try {
      const response = await page.goto(`${base}/${locale}`, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });
      if (response?.status() !== 200) {
        throw new Error(`Unexpected ${locale} homepage HTTP ${response?.status()}`);
      }
      await page.locator('.oddio-magicpath-home').waitFor({ state: 'visible' });
      await page.locator('.mp2-player').waitFor({ state: 'visible' });
      await page.screenshot({
        path: `${output}/${locale}-${label}.png`,
        fullPage: true,
        animations: 'disabled',
      });
      const sizes = await page.evaluate(() => {
        const bounds = (selector) => {
          const element = document.querySelector(selector);
          if (!element) return null;
          const rect = element.getBoundingClientRect();
          return {
            x: Math.round(rect.x),
            y: Math.round(rect.y),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          };
        };
        return {
          viewport: window.innerWidth,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          hero: bounds('.oddio-v2-cinematic-hero'),
          bottomPlayer: bounds('.mp2-player'),
          sidebar: bounds('.mp2-sidebar'),
          rail: bounds('.mp2-listening'),
          header: bounds('.mp2-header'),
        };
      });
      const playerButton = await page
        .locator('.mp2-player-controls > button.mp2-main-play')
        .evaluate((button) => {
          const style = getComputedStyle(button);
          const rect = button.getBoundingClientRect();
          return {
            background: style.backgroundImage,
            backgroundColor: style.backgroundColor,
            color: style.color,
            width: rect.width,
            height: rect.height,
          };
        });
      const size = width <= 640 ? 44 : 46;
      if (
        !(playerButton.background.includes('rgb(8, 76, 97)') ||
          playerButton.backgroundColor === 'rgb(8, 76, 97)') ||
        playerButton.color !== 'rgb(255, 255, 255)' ||
        playerButton.width !== size ||
        playerButton.height !== size
      ) {
        throw new Error(
          'Player button styling regression on ' +
            locale +
            '/' +
            label +
            ': ' +
            JSON.stringify(playerButton),
        );
      }
      if (width > 640) {
        // Mode controls should expose their actual state, not just change icon color.
        // This also verifies that a keyboard/screen-reader user can distinguish
        // shuffle from Repeat all and Repeat one in both languages.
        const modes = page.locator('.mp2-player-controls > button.mp2-mode-button');
        const shuffleButton = modes.first();
        const repeatButton = modes.last();
        await shuffleButton.click();
        await page.waitForFunction(
          () =>
            document
              .querySelector('.mp2-player-controls > button.mp2-mode-button')
              ?.getAttribute('aria-pressed') === 'true',
        );
        await shuffleButton.click();
        await page.waitForFunction(
          () =>
            document
              .querySelector('.mp2-player-controls > button.mp2-mode-button')
              ?.getAttribute('aria-pressed') === 'false',
        );
        for (const [pressed, label] of [
          ['true', locale === 'ar' ? 'تكرار قائمة التشغيل' : 'Repeat queue'],
          ['true', locale === 'ar' ? 'تكرار الأغنية الحالية' : 'Repeat current track'],
          ['false', locale === 'ar' ? 'التكرار مغلق' : 'Repeat off'],
        ]) {
          await repeatButton.click();
          await page.waitForFunction(
            ({ pressed, label }) => {
              const buttons = document.querySelectorAll(
                '.mp2-player-controls > button.mp2-mode-button',
              );
              const repeat = buttons[buttons.length - 1];
              return (
                repeat?.getAttribute('aria-pressed') === pressed &&
                repeat?.getAttribute('aria-label') === label
              );
            },
            { pressed, label },
          );
        }
      }
      measurements.push({ locale, label, ...sizes, playerButton });
      process.stdout.write(`Captured ${locale}/${label}: overflow=${sizes.overflow}px\n`);
    } finally {
      await context.close();
    }
  }
  for (const { locale, route, label, width, height } of browseVariants) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    try {
      const response = await page.goto(`${base}/${locale}/${route}`, {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });
      if (response?.status() !== 200) {
        throw new Error(`Unexpected ${locale}/${route} HTTP ${response?.status()}`);
      }
      await page.locator('.mp2-header').waitFor({ state: 'visible' });
      await page.locator('.mp2-player').waitFor({ state: 'visible' });
      // Next.js streams a route fallback at domcontentloaded. Capture the
      // actual discovery UI instead of treating its skeleton as the design.
      if (route === 'discover') {
        await page.locator('.oddio-v2-discover .oddio-explore-heading h1').waitFor({
          state: 'visible',
          timeout: 30000,
        });
      }
      if (route === 'podcasts') {
        await page.locator('.oddio-v2-podcast-hero h1').waitFor({
          state: 'visible',
          timeout: 30000,
        });
      }
      await page.screenshot({
        path: `${output}/${locale}-${route}-${label}.png`,
        fullPage: true,
        animations: 'disabled',
      });
      const geometry = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        playerBottom: Math.round(
          window.innerHeight -
            document.querySelector('.mp2-player').getBoundingClientRect().bottom,
        ),
        navItems: document.querySelectorAll('.mp2-sidebar a[aria-current="page"]').length,
      }));
      // The redesigned player is intentionally a floating card: 13px off
      // the desktop edge and 8px off mobile (before safe-area padding).
      const expectedBottom = width > 640 ? 13 : 8;
      if (
        geometry.overflow > 2 ||
        Math.abs(geometry.playerBottom - expectedBottom) > 3
      ) {
        throw new Error(
          `Layout regression on ${locale}/${route}: ${JSON.stringify(geometry)}`,
        );
      }
      if (route === 'search' && width <= 640) {
        const input = page.locator('.oddio-search-input');
        const popup = page.locator('#oddio-search-suggestions');
        const filters = page.locator('.oddio-search-page > form');
        await input.waitFor({ state: 'visible', timeout: 30000 });
        const before = await filters.evaluate(
          (element) => element.getBoundingClientRect().top + window.scrollY,
        );
        await input.fill('حواديت');
        await popup.waitFor({ state: 'visible', timeout: 10000 });
        const measured = await popup.evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          const form = document.querySelector('.oddio-search-form');
          const afterForm = form?.getBoundingClientRect();
          return {
            position: getComputedStyle(element).position,
            left: bounds.left,
            right: bounds.right,
            top: bounds.top,
            formBottom: afterForm?.bottom ?? 0,
            height: bounds.height,
            maxHeight: Number.parseFloat(getComputedStyle(element).maxHeight),
            viewport: window.innerWidth,
          };
        });
        const after = await filters.evaluate(
          (element) => element.getBoundingClientRect().top + window.scrollY,
        );
        if (
          measured.position !== 'absolute' ||
          Math.abs(after - before) > 2 ||
          measured.left < -1 ||
          measured.right > width + 1 ||
          Math.abs(measured.top - measured.formBottom - 12) > 3 ||
          measured.maxHeight > 400 ||
          measured.maxHeight < 95
        ) {
          throw new Error(
            `Mobile search suggestions must overlay results: ${JSON.stringify({
              before,
              after,
              ...measured,
            })}`,
          );
        }
        await input.press('Escape');
        await popup.waitFor({ state: 'hidden', timeout: 5000 });
      }
      if (route === 'podcasts' && width <= 640) {
        const actions = await page
          .locator('.oddio-v2-podcast-hero .flex.flex-wrap.items-center.gap-3')
          .evaluate((element) => {
            const links = Array.from(element.querySelectorAll(':scope > a'));
            const first = links[0]?.getBoundingClientRect();
            const second = links[1]?.getBoundingClientRect();
            return {
              display: getComputedStyle(element).display,
              count: links.length,
              first: first && { x: first.x, y: first.y, width: first.width },
              second: second && { x: second.x, y: second.y, width: second.width },
            };
          });
        if (
          actions.display !== 'grid' ||
          actions.count < 4 ||
          !actions.first ||
          !actions.second ||
          Math.abs(actions.first.y - actions.second.y) > 3 ||
          actions.first.x === actions.second.x
        ) {
          throw new Error(
            `Podcast mobile actions must form two readable columns: ${JSON.stringify(actions)}`,
          );
        }
      }
      measurements.push({ locale, route, label, ...geometry });
      process.stdout.write(`Captured ${locale}/${route}/${label}\n`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
await writeFile(
  `${output}/measurements.json`,
  JSON.stringify(measurements, null, 2) + '\n',
);
