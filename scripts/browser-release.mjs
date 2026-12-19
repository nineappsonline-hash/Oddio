#!/usr/bin/env node
/**
 * Browser-level release smoke tests (demo-only). Checks UI interactivity,
 * route integrity, focus, RTL and responsive layout. This does NOT validate
 * real Supabase/R2 account flows or audible audio playback.
 */
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';

const base = (process.env.SMOKE_BASE_URL || 'http://127.0.0.1:3100').replace(/\/$/, '');
const engines = { chromium, firefox, webkit };
const engine = process.env.BROWSER_ENGINE || 'chromium';
if (!(engine in engines)) throw new Error('Unsupported browser test engine');
const browser = await engines[engine].launch({ headless: true });
let failures = 0;
const tests = [];
async function waitForAttribute(locator, attribute, expected, timeoutMs = 5000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if ((await locator.getAttribute(attribute)) === expected) return;
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  assert.equal(await locator.getAttribute(attribute), expected);
}
async function test(name, fn) {
  try {
    await fn();
    tests.push({ name, status: 'PASS' });
    process.stdout.write(`PASS ${name}\n`);
  } catch (error) {
    failures++;
    tests.push({ name, status: 'FAIL' });
    process.stderr.write(
      `FAIL ${name}: ${error instanceof Error ? error.message : String(error)}\n`,
    );
  }
}

try {
  for (const locale of ['en', 'ar']) {
    for (const viewport of [
      { width: 1366, height: 900 },
      { width: 390, height: 844 },
    ]) {
      const label = `${engine}/${locale}/${viewport.width === 390 ? 'mobile' : 'desktop'}`;
      const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
      let page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (error) => pageErrors.push(error.message));

      await test(`${label} editorial home layout and viewport`, async () => {
        const response = await page.goto(`${base}/${locale}`, {
          waitUntil: 'domcontentloaded',
        });
        assert.equal(response?.status(), 200);
        await page.locator('.oddio-home-feature-grid').waitFor();
        assert.equal(await page.locator('.oddio-featured-stage').count(), 1);
        // MagicPath home has genuinely new shell geometry (not just CSS skin).
        await page.locator('.mp2-header .mp2-search').waitFor({ state: 'visible' });
        await page.waitForFunction((expectRail) => {
          const rail = document.querySelector('.mp2-listening');
          if (!rail) return false;
          const bounds = rail.getBoundingClientRect();
          const visible = getComputedStyle(rail).display !== 'none' && bounds.width > 0;
          return visible === expectRail;
        }, viewport.width > 1120);
        await page.locator('.mp2-player:visible').waitFor();
        const playerGeometry = await page.locator('.mp2-player').evaluate((node) => {
          const rect = node.getBoundingClientRect();
          return {
            bottom: window.innerHeight - rect.bottom,
            position: getComputedStyle(node).position,
          };
        });
        assert.equal(playerGeometry.position, 'fixed');
        assert.ok(
          Math.abs(playerGeometry.bottom - (viewport.width <= 1023 ? 76 : 13)) <= 3,
          'player must stay above the navigation dock or desktop edge',
        );
        assert.equal(await page.locator('.oddio-home-dashboard h1').count(), 1);
        assert.equal(await page.locator('.oddio-home-dashboard').count(), 1);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        assert.ok(overflow <= 2, `home layout horizontal overflow: ${overflow}px`);
        assert.equal(pageErrors.length, 0, pageErrors.join('; '));
      });

      await test(`${label} soundspace controls`, async () => {
        const response = await page.goto(`${base}/${locale}/soundspace`, {
          waitUntil: 'domcontentloaded',
        });
        assert.equal(response?.status(), 200);
        assert.equal(await page.locator('html').getAttribute('lang'), locale);
        assert.equal(
          await page.locator('html').getAttribute('dir'),
          locale === 'ar' ? 'rtl' : 'ltr',
        );
        await page.getByRole('heading', { level: 1 }).waitFor();
        const surpriseLabel = locale === 'ar' ? 'فاجئني' : 'Surprise me';
        const surprise = page.getByRole('button', { name: surpriseLabel, exact: true });
        await surprise.click();
        await waitForAttribute(surprise, 'aria-pressed', 'true');
        const focusLabel =
          locale === 'ar' ? 'وضع الاستماع الهادئ' : 'Distraction-free mode';
        await page.getByRole('button', { name: focusLabel }).click();
        const restoreLabel = locale === 'ar' ? 'إظهار الاختيارات' : 'Show controls';
        await page.getByRole('button', { name: restoreLabel }).click();
        await waitForAttribute(surprise, 'aria-pressed', 'true');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        assert.ok(overflow <= 2, `horizontal overflow: ${overflow}px`);
      });

      if (viewport.width === 390) {
        await test(`${label} stays stable at 320/390/430px and on input focus`, async () => {
          // Regression for iPhone's accidental zoom on <16px fields and
          // layouts that become wider than the visual viewport after routing.
          const routes = [
            '/',
            '/discover',
            '/search',
            '/podcasts',
            '/studio/tracks/new',
            '/admin/review',
          ];
          try {
            for (const width of [320, 390, 430]) {
              await page.setViewportSize({ width, height: 780 });
              for (const route of routes) {
                const protectedRoute =
                  route.startsWith('/admin/') || route.startsWith('/studio/');
                if (protectedRoute) {
                  const redirected = page.waitForURL(
                    (url) => url.pathname === `/${locale}/login`,
                    { waitUntil: 'domcontentloaded' },
                  );
                  await page
                    .goto(`${base}/${locale}${route}`, {
                      waitUntil: 'domcontentloaded',
                    })
                    .catch((error) => {
                      if (
                        !/ERR_ABORTED|NS_BINDING_ABORTED|interrupted by another navigation/.test(
                          String(error),
                        )
                      )
                        throw error;
                    });
                  await redirected;
                  await page.locator('form[data-login-hydrated="true"]').waitFor();
                } else {
                  const response = await page.goto(`${base}/${locale}${route}`, {
                    waitUntil: 'domcontentloaded',
                  });
                  assert.ok(
                    response?.status() && response.status() < 500,
                    `route ${route} HTTP ${response?.status()}`,
                  );
                }
                await page.locator('body').waitFor({ state: 'visible' });
                const layout = await page.evaluate(() => {
                  const root = document.documentElement;
                  const fields = [
                    ...document.querySelectorAll(
                      'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]):not([type="hidden"]):not([type="color"]):not([type="submit"]):not([type="button"]),textarea,select',
                    ),
                  ].filter((el) => {
                    const style = getComputedStyle(el);
                    return (
                      style.visibility !== 'hidden' &&
                      style.display !== 'none' &&
                      el.getBoundingClientRect().width > 0
                    );
                  });
                  return {
                    viewportWidth: window.innerWidth,
                    documentWidth: root.scrollWidth,
                    undersizedFields: fields
                      .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16)
                      .map((el) => el.outerHTML.slice(0, 120)),
                  };
                });
                assert.ok(
                  layout.documentWidth <= layout.viewportWidth + 2,
                  `${route} at ${width}px has horizontal overflow ${layout.documentWidth} > ${layout.viewportWidth}`,
                );
                assert.deepEqual(
                  layout.undersizedFields,
                  [],
                  `${route} at ${width}px has inputs that trigger iOS focus zoom`,
                );
              }
            }
          } finally {
            await page.setViewportSize(viewport);
          }
        });
      }

      if (viewport.width === 390) {
        await test(
          label + ' branded artwork and mobile header keep the right proportions',
          async () => {
            await page.goto(base + '/' + locale + '/discover', {
              waitUntil: 'domcontentloaded',
            });
            try {
              for (const width of [320, 390, 430]) {
                await page.setViewportSize({ width, height: 844 });
                const header = await page.locator('.mp2-header').boundingBox();
                const menu = await page.locator('.mp2-mobile-menu-trigger').boundingBox();
                const search = await page.locator('.mp2-search').boundingBox();
                const account = await page.locator('.mp2-header-account').boundingBox();
                assert.ok(
                  header && menu && search && account,
                  'mobile header controls must be visible',
                );
                assert.ok(
                  menu.x >= 10 &&
                    menu.x + menu.width + 8 <= Math.min(search.x, account.x),
                  'menu must have its own space',
                );
                assert.ok(
                  search.width >= 130 &&
                    Math.max(search.x + search.width, account.x + account.width) <= width,
                  'search must fit inside the viewport',
                );
                assert.ok(
                  await page.evaluate(
                    () => document.documentElement.scrollWidth - innerWidth <= 2,
                  ),
                );
              }
              const fallback = page
                .locator('.art-frame [data-oddio-artwork-fallback] img')
                .first();
              await fallback.scrollIntoViewIfNeeded();
              await page.waitForFunction(() =>
                Array.from(
                  document.querySelectorAll(
                    '.art-frame [data-oddio-artwork-fallback] img',
                  ),
                ).some((image) => image.complete && image.naturalWidth > 0),
              );
              assert.ok(
                (await fallback.getAttribute('src'))?.includes(
                  'oddio-gradient-play-logo.png',
                ),
              );
              await page.mouse.move(0, 0);
              const cardPlay = page.locator('.art-frame .oddio-card-play').first();
              const style = await cardPlay.evaluate((element) => {
                const rect = element.getBoundingClientRect();
                const style = getComputedStyle(element);
                return {
                  width: rect.width,
                  height: rect.height,
                  background: style.backgroundColor,
                  color: style.color,
                };
              });
              assert.deepEqual(style, {
                width: 44,
                height: 44,
                background: 'rgb(120, 168, 173)',
                color: 'rgb(17, 20, 22)',
              });
            } finally {
              await page.setViewportSize(viewport);
            }
          },
        );
      }

      if (viewport.width === 390) {
        await test(`${label} mobile drawer stays left and closes on Escape`, async () => {
          await page.goto(`${base}/${locale}`, { waitUntil: 'domcontentloaded' });
          const headerMenu = page.getByRole('button', {
            name: locale === 'ar' ? 'افتح القائمة' : 'Open menu',
          });
          const menuLeft = await headerMenu.evaluate(
            (element) => element.getBoundingClientRect().left,
          );
          assert.ok(menuLeft < 50, `mobile menu trigger should be left: ${menuLeft}px`);
          await headerMenu.click();
          const dialog = page.getByRole('dialog', {
            name: locale === 'ar' ? 'القائمة' : 'Menu',
          });
          await dialog.waitFor({ state: 'visible' });
          // Wait for the opening transform to settle before inspecting the
          // actual drawer geometry; visible does not imply animation finished.
          await page.waitForFunction(
            () => {
              const element = document.querySelector('[role="dialog"][aria-label]');
              if (!element) return false;
              return Math.abs(element.getBoundingClientRect().left) <= 2;
            },
            null,
            { timeout: 3000 },
          );
          const left = await dialog.evaluate(
            (element) => element.getBoundingClientRect().left,
          );
          assert.ok(Math.abs(left) <= 2, `drawer not anchored left: ${left}px`);
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'detached' });
          assert.equal(
            await page
              .locator('#oddio-mobile-menu-trigger')
              .getAttribute('aria-expanded'),
            'false',
          );
        });
      }

      await test(`${label} full player, lyrics, queue and controls`, async () => {
        await page.goto(`${base}/${locale}`, { waitUntil: 'domcontentloaded' });
        const play = page.locator('.oddio-stage-play');
        await play.waitFor({ state: 'visible' });
        await play.click();
        const mini = page.locator('.mp2-player[role="region"]');
        await mini.waitFor({ state: 'visible' });
        // The mobile mini-player includes a full-size background hotspot
        // under the title and controls; click its actual visible expand
        // control, rather than the covered background hotspot.
        await mini
          .getByRole('button', { name: /expand|كبّر|توسيع|تكبير|فتح/i })
          .first()
          .click();
        const dialog = page.getByRole('dialog', { name: /player|مشغل/i });
        await dialog.waitFor({ state: 'visible' });
        assert.equal(await page.evaluate(() => document.body.style.overflow), 'hidden');
        await page.keyboard.press('Tab');
        assert.equal(
          await dialog.evaluate((element) => element.contains(document.activeElement)),
          true,
          'keyboard focus must remain inside the full-player dialog',
        );
        const overflow = await dialog.evaluate(
          (element) => element.scrollWidth - element.clientWidth,
        );
        assert.ok(overflow <= 2, `full-player horizontal overflow: ${overflow}px`);

        // Tabs live in the desktop side panel; mobile has its own lyrics
        // disclosure and queue controls instead of those hidden tabs.
        if (viewport.width >= 1024) {
          await dialog
            .getByRole('button', {
              name: locale === 'ar' ? /قائمة التشغيل|قائمة الانتظار/ : /^Queue$/i,
            })
            .first()
            .click();
          const tabs = dialog.getByRole('tab');
          await tabs.last().click();
          assert.equal(await tabs.last().getAttribute('aria-selected'), 'true');
          await tabs.first().click();
          assert.equal(await tabs.first().getAttribute('aria-selected'), 'true');
          await dialog
            .getByRole('button', {
              name: /Close panel and return to player|إغلاق القائمة والرجوع للمشغل/,
            })
            .click();
        }

        if (viewport.width === 390) {
          const lyricsButton = dialog.locator(
            'button[aria-controls="oddio-mobile-lyrics"]',
          );
          await lyricsButton.click();
          assert.equal(await lyricsButton.getAttribute('aria-expanded'), 'true');
          await dialog.locator('#oddio-mobile-lyrics').waitFor({ state: 'visible' });
          await page.keyboard.press('Escape');
          assert.equal(await lyricsButton.getAttribute('aria-expanded'), 'false');
          await dialog.waitFor({ state: 'visible' });
        }

        const shuffle = dialog.getByRole('button', {
          name: locale === 'ar' ? /عشوائي/ : /shuffle/i,
        });
        const prior = await shuffle.getAttribute('aria-pressed');
        await shuffle.click();
        assert.notEqual(await shuffle.getAttribute('aria-pressed'), prior);
        const repeat = dialog.getByRole('button', {
          name: locale === 'ar' ? /تكرار/ : /repeat/i,
        });
        assert.equal(await repeat.getAttribute('aria-pressed'), 'false');
        await repeat.click();
        assert.equal(await repeat.getAttribute('aria-pressed'), 'true');

        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        assert.equal(await page.evaluate(() => document.body.style.overflow), '');

        await page.evaluate(() =>
          window.scrollTo(0, document.documentElement.scrollHeight),
        );
        const playerOverlapsFooter = await page.evaluate(() => {
          const footerContent = document.querySelector('footer > div:last-child');
          const miniPlayer = document.querySelector('.mp2-player[role="region"]');
          if (!footerContent || !miniPlayer) return null;
          const footer = footerContent.getBoundingClientRect();
          const player = miniPlayer.getBoundingClientRect();
          // The mini-player now lives in the top workspace, not at the foot
          // of the viewport. Compare actual intersections rather than assuming
          // the player is positioned below the footer.
          return (
            player.top < footer.bottom &&
            player.bottom > footer.top &&
            player.left < footer.right &&
            player.right > footer.left
          );
        });
        assert.equal(
          playerOverlapsFooter,
          false,
          'fixed bottom player must not cover footer content',
        );
        const documentOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        assert.ok(
          documentOverflow <= 2,
          `page horizontal overflow: ${documentOverflow}px`,
        );
      });

      if (viewport.width === 390) {
        await test(label + ' hardware volume and direct queue on 320px', async () => {
          await page.setViewportSize({ width: 320, height: 760 });
          try {
            await page.goto(base + '/' + locale, { waitUntil: 'load' });
            const play = page.locator('.oddio-stage-play');
            const mini = page.locator('.mp2-player[role="region"]');
            const title = mini.locator('.mp2-player-track-name strong');
            // Hydration can race the very first fixture click on slow WebKit.
            // Once selected, do not click again (which would toggle playback).
            await play.click();
            if (!(await title.isVisible())) {
              try {
                await title.waitFor({ state: 'visible', timeout: 1500 });
              } catch {
                if (!(await title.isVisible())) await play.click();
              }
            }
            await title.waitFor({ state: 'visible' });
            const volume = mini.getByRole('button', {
              name: locale === 'ar' ? 'مستوى الصوت' : 'Volume',
              exact: true,
            });
            assert.equal(
              await volume.isVisible(),
              false,
              'mobile volume is hardware controlled',
            );
            const queue = mini.getByRole('button', {
              name: locale === 'ar' ? 'قائمة التشغيل' : 'Queue',
              exact: true,
            });
            const touchTarget = await queue.boundingBox();
            assert.ok(touchTarget && touchTarget.height >= 44 && touchTarget.width >= 44);
            await queue.click();
            const activeQueue = page
              .getByRole('dialog', { name: /player|مشغل/i })
              .locator('#oddio-tab-queue');
            await waitForAttribute(activeQueue, 'aria-selected', 'true');
            await page.keyboard.press('Escape');
          } finally {
            await page.setViewportSize(viewport);
          }
        });
      }

      await test(`${label} player keeps selected track across client-side navigation`, async () => {
        await page.goto(`${base}/${locale}`, { waitUntil: 'domcontentloaded' });
        await page.locator('.oddio-stage-play').click();
        const mini = page.locator('.mp2-player[role="region"]');
        const pause = mini.getByRole('button', {
          name: locale === 'ar' ? 'إيقاف مؤقت' : 'Pause',
          exact: true,
        });
        // Freeze the selection before routing. Demo audio may end or fail
        // independently of navigation; transport behavior is tested separately.
        await pause.click();
        const selected = await mini
          .locator('.mp2-player-track-name strong')
          .textContent();
        const documentMarker = await page.evaluate(() => {
          const marker = String(performance.timeOrigin);
          document.documentElement.dataset.navigationProbe = marker;
          return marker;
        });
        assert.ok(selected?.trim(), 'track should be selected before navigating');
        if (viewport.width === 390) {
          await page.locator('#oddio-mobile-menu-trigger').click();
        }
        await page.locator(`.mp2-sidebar a[href="/${locale}/discover"]`).click();
        await page.waitForURL(`${base}/${locale}/discover`);
        assert.equal(
          await page.locator('html').getAttribute('data-navigation-probe'),
          documentMarker,
          'navigation must not reload the document',
        );
        await page.waitForFunction(
          (title) =>
            document
              .querySelector('.mp2-player-track-name strong')
              ?.textContent?.trim() === title,
          selected.trim(),
        );
        // Browse routes share the new shell, so transport controls should
        // remain mounted while preserving the selected track.
        await page.locator('.mp2-player').waitFor({ state: 'visible' });
        assert.ok(
          await page.locator('.mp2-player-track-name').getByText(selected.trim()).count(),
          'selected song must remain in the bottom player across navigation',
        );
        assert.equal(
          await page
            .locator('.mp2-sidebar a[aria-current="page"][href$="/discover"]')
            .count(),
          1,
          'current navigation item should follow the client route',
        );
      });

      // Isolate the audio player's pending network requests from unrelated
      // route checks. WebKit can report canceled playback/lyrics fetches when a
      // playing page navigates away; those are not discover/search failures.
      await page.close();
      pageErrors.length = 0;
      page = await context.newPage();
      page.on('pageerror', (error) => pageErrors.push(error.message));

      if (locale === 'en' && viewport.width === 1366) {
        await test('music track detail shares the persistent bottom player', async () => {
          await page.goto(`${base}/en`, { waitUntil: 'domcontentloaded' });
          const trackLink = page.locator('a[href^="/en/tracks/"]').first();
          if (!(await trackLink.count())) {
            process.stdout.write(
              'No public music track link in homepage fixture; skipping detail layout check.\\n',
            );
            return;
          }
          const href = await trackLink.getAttribute('href');
          assert.ok(href, 'missing track href');
          const response = await page.goto(`${base}${href}`, {
            waitUntil: 'domcontentloaded',
          });
          assert.equal(response?.status(), 200);
          await page.locator('.mp2-player').waitFor({ state: 'visible' });
          await page.locator('.mp2-header').waitFor({ state: 'visible' });
          assert.equal(
            await page.locator('.oddio-top-mini-player').count(),
            0,
            'track detail must not revert to legacy top mini player',
          );
          if (engine === 'chromium') {
            await page.screenshot({
              path: 'artifacts/oddio-magicpath/en-track-detail-desktop.png',
              fullPage: true,
              animations: 'disabled',
            });
          }
        });
      }

      await test(`${label} discover and search without crashes`, async () => {
        const discover = await page.goto(`${base}/${locale}/discover`, {
          waitUntil: 'domcontentloaded',
        });
        assert.equal(discover?.status(), 200);
        await page.locator('.mp2-header').waitFor({ state: 'visible' });
        await page.locator('.mp2-player').waitFor({ state: 'visible' });
        const search = await page.goto(`${base}/${locale}/search`, {
          waitUntil: 'domcontentloaded',
        });
        assert.equal(search?.status(), 200);
        const input = page.locator('main input[type="search"][name="q"]');
        const query = 'zzzzunlikelyreleasequery123';
        const submit = page.locator('main form[role="search"] button[type="submit"]');
        // Hydration may reset a value filled before React attaches the
        // controlled input, especially in Firefox. Retry the real input
        // interaction after hydration; never force-click a disabled button.
        for (let attempt = 0; attempt < 5; attempt += 1) {
          await input.fill(query);
          try {
            await submit.waitFor({ state: 'visible', timeout: 3000 });
            await page.waitForFunction(
              () => {
                const form = document.querySelector('main form[role="search"]');
                const field = form?.querySelector('input[name="q"]');
                const button = form?.querySelector('button[type="submit"]');
                return (
                  field?.value === 'zzzzunlikelyreleasequery123' &&
                  button &&
                  !button.disabled
                );
              },
              null,
              { timeout: 3000 },
            );
            break;
          } catch (error) {
            if (attempt === 4) throw error;
          }
        }
        await submit.click();
        await page.waitForURL(
          (url) =>
            url.pathname === `/${locale}/search` &&
            url.searchParams.get('q') === 'zzzzunlikelyreleasequery123',
          { timeout: 30_000 },
        );
        // Next.js may stream the route after the URL changes; wait for the
        // actual no-results state rather than racing the navigation shell.
        await page
          .locator('main')
          .getByText('zzzzunlikelyreleasequery123', { exact: true })
          .last()
          .waitFor({ timeout: 15_000 });
        assert.equal(pageErrors.length, 0, pageErrors.join('; '));
      });

      await test(`${label} Flow and radio mixes are interactive`, async () => {
        await page.goto(`${base}/${locale}/discover`, {
          waitUntil: 'domcontentloaded',
        });
        const title = locale === 'ar' ? 'شغّل Oddio Flow' : 'Start Oddio Flow';
        const start = page.getByRole('button', { name: title, exact: true });
        await start.waitFor({ state: 'visible', timeout: 15_000 });
        // Guest Flow intentionally uses the public server-rendered list
        // and does NOT make a personalized discovery API request.
        await start.click();
        await page
          .locator('.mp2-player[role="region"]')
          .waitFor({ state: 'visible', timeout: 15_000 });
        const weeklyTitle =
          locale === 'ar' ? 'شغّل Discover Weekly' : 'Play Discover Weekly';
        // Daily and weekly mixes are intentionally hidden for guest visitors:
        // without a signed-in taste profile these would imply personalization.
        assert.equal(
          await page.getByRole('button', { name: weeklyTitle, exact: true }).count(),
          0,
        );
        const hidden = page.getByRole('button', {
          name: locale === 'ar' ? 'مش مهتم' : 'Not interested',
        });
        assert.equal(await hidden.count(), 0, 'feedback starts collapsed');
        const options = page.locator('[data-discovery-options]').first();
        await options.click();
        await waitForAttribute(options, 'aria-expanded', 'true');
        await hidden.waitFor({ state: 'visible' });
        await page.keyboard.press('Escape');
        await waitForAttribute(options, 'aria-expanded', 'false');
        await options.click();
        await hidden.click();
        const clear = page.getByRole('button', {
          name: locale === 'ar' ? 'مسح الاستبعادات' : 'Clear hidden music',
        });
        await clear.waitFor({ state: 'visible' });
        await clear.click();
        assert.equal(await clear.count(), 0);
      });

      // A station can initiate streaming; isolate it before later navigation.
      await page.close();
      pageErrors.length = 0;
      page = await context.newPage();
      page.on('pageerror', (error) => pageErrors.push(error.message));

      if (locale === 'en' && viewport.width === 1366) {
        await test('Phase 5 genre/mood radio and prompt mix endpoints', async () => {
          const home = await page.request.get(`${base}/api/home`);
          assert.equal(home.status(), 200);
          const body = await home.json();
          for (const [kind, items] of [
            ['genre', body.data?.genres],
            ['mood', body.data?.moods],
          ]) {
            const category = items?.find((item) => item.count > 0 && item.active);
            if (!category) continue;
            const response = await page.request.get(
              `${base}/api/discovery/mix?kind=${kind}&seed=${encodeURIComponent(category.id)}`,
            );
            assert.equal(response.status(), 200);
            const payload = await response.json();
            assert.ok(Array.isArray(payload.data?.tracks));
            for (const track of payload.data.tracks) {
              assert.ok(
                kind === 'genre'
                  ? (track.genreIds ?? [track.genreId]).includes(category.id)
                  : track.moodIds.includes(category.id),
                `${kind} radio returned an unrelated track`,
              );
            }
          }
          const promptResponse = await page.request.post(`${base}/api/discovery/prompt`, {
            data: { prompt: 'calm pop' },
            headers: { origin: base },
          });
          assert.equal(promptResponse.status(), 200);
          const promptResult = await promptResponse.json();
          assert.ok(Array.isArray(promptResult.data?.tracks));
          await page.goto(`${base}/en/discover`, { waitUntil: 'domcontentloaded' });
          await page.getByRole('button', { name: 'Create mix', exact: true }).waitFor();
          assert.equal(pageErrors.length, 0, pageErrors.join('; '));
        });
      }

      await test(`${label} bilingual search filters survive pagination and submission`, async () => {
        await page.goto(`${base}/${locale}/search?sort=newest`, {
          waitUntil: 'domcontentloaded',
        });
        const filters = page.locator('form:has(select[name="genre"])');
        await filters.waitFor({ state: 'visible' });
        assert.equal(await filters.locator('select[name="sort"]').inputValue(), 'newest');
        const genres = filters.locator('select[name="genre"] option');
        const count = await genres.count();
        assert.ok(count > 1, 'active genres should be available in search filters');
        const chosen = await genres.nth(1).getAttribute('value');
        assert.ok(chosen);
        await filters.locator('select[name="genre"]').selectOption(chosen);
        await filters
          .getByRole('button', {
            name: locale === 'ar' ? 'تطبيق الفلاتر' : 'Apply filters',
          })
          .click();
        await page.waitForURL((url) => url.searchParams.get('genre') === chosen);
        assert.equal(await filters.locator('select[name="genre"]').inputValue(), chosen);
        assert.equal(await filters.locator('select[name="sort"]').inputValue(), 'newest');
      });

      await test(`${label} podcast listening history navigation and controls`, async () => {
        const response = await page.goto(`${base}/${locale}/podcasts/history`, {
          waitUntil: 'domcontentloaded',
        });
        assert.equal(response?.status(), 200);
        await page.getByRole('heading', { level: 1 }).waitFor();
        const history = page.getByRole('region', {
          name: locale === 'ar' ? 'سجل استماع البودكاست' : 'Podcast listening history',
        });
        await history.waitFor({ state: 'visible' });
        const filter = history.getByRole('button', {
          name: locale === 'ar' ? /لسه مكملتهاش/ : /In progress/,
        });
        await filter.click();
        assert.equal(await filter.getAttribute('aria-pressed'), 'true');
        const input = history.getByRole('textbox', {
          name: locale === 'ar' ? 'ابحث في سجل الاستماع' : 'Search listening history',
        });
        await input.fill('no-such-episode');
        assert.equal(await input.inputValue(), 'no-such-episode');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        assert.ok(overflow <= 2, `history layout horizontal overflow: ${overflow}px`);
      });

      await test(`${label} podcast For You discovery and responsive layout`, async () => {
        const response = await page.goto(`${base}/${locale}/podcasts/for-you`, {
          waitUntil: 'domcontentloaded',
        });
        assert.equal(response?.status(), 200);
        await page.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
        const noShows = page.getByRole('heading', {
          name:
            locale === 'ar' ? 'مفيش برامج متاحة دلوقتي' : 'No shows available right now',
        });
        if (await noShows.count()) {
          await noShows.waitFor({ state: 'visible' });
        } else {
          const recommended = page.getByRole('region', {
            name: locale === 'ar' ? 'برامج مقترحة' : 'Recommended shows',
          });
          await recommended.waitFor({ state: 'visible' });
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        assert.ok(overflow <= 2, `discovery page horizontal overflow: ${overflow}px`);
      });

      await test(
        label + ' Podcast categories keep the 2.0 shell and podcast navigation',
        async () => {
          const response = await page.goto(base + '/' + locale + '/podcasts/categories', {
            waitUntil: 'domcontentloaded',
          });
          assert.equal(response?.status(), 200);
          await page.locator('.mp2-player').waitFor({ state: 'visible' });
          assert.equal(
            await page
              .locator('.oddio-top-mini-player:visible, .oddio-idle-player:visible')
              .count(),
            0,
          );
          if (viewport.width === 390)
            await page.locator('#oddio-mobile-menu-trigger').click();
          const navigation = page.getByRole('navigation', {
            name: locale === 'ar' ? 'تصفّح البودكاست' : 'Explore podcasts',
          });
          await navigation
            .locator('a[href$="/podcasts/categories"]')
            .waitFor({ state: 'visible' });
          // Use the accessible link without waiting on unrelated media or
          // background requests on the destination route.
          const historyLink = navigation.locator('a[href$="/podcasts/history"]');
          await historyLink.press('Enter');
          await page.waitForURL((url) => url.pathname.endsWith('/podcasts/history'), {
            waitUntil: 'domcontentloaded',
          });
          await page.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
          await page.locator('.mp2-player').waitFor({ state: 'visible' });
          assert.ok(
            await page.evaluate(
              () => document.documentElement.scrollWidth - innerWidth <= 2,
            ),
          );
        },
      );

      await test(`${label} podcast notifications page and guest API privacy`, async () => {
        const response = await page.goto(`${base}/${locale}/podcasts/notifications`, {
          waitUntil: 'domcontentloaded',
        });
        assert.equal(response?.status(), 200);
        await page.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
        const inbox = await page.request.get(`${base}/api/podcasts/notifications`);
        assert.equal(inbox.status(), 401, 'notification inbox must require login');
        const change = await page.request.patch(`${base}/api/podcasts/notifications`, {
          headers: { origin: base },
          data: { action: 'read_all' },
        });
        assert.equal(change.status(), 401, 'guests cannot change notification state');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        assert.ok(overflow <= 2, `notification page horizontal overflow: ${overflow}px`);
      });

      await test(`${label} following shows page and anonymous follow privacy`, async () => {
        const response = await page.goto(`${base}/${locale}/podcasts/following`, {
          waitUntil: 'domcontentloaded',
        });
        assert.equal(response?.status(), 200);
        await page.getByRole('heading', { level: 1 }).waitFor({ state: 'visible' });
        const get = await page.request.get(`${base}/api/podcasts/follows`);
        assert.equal(get.status(), 401, 'follows must require user session');
        const post = await page.request.post(`${base}/api/podcasts/follows`, {
          data: { showId: '00000000-0000-4000-8000-000000000001' },
          headers: { origin: base },
        });
        assert.equal(post.status(), 401, 'anonymous users cannot follow shows');
        const remove = await page.request.delete(`${base}/api/podcasts/follows`, {
          data: { showId: '00000000-0000-4000-8000-000000000001' },
          headers: { origin: base },
        });
        assert.equal(remove.status(), 401, 'anonymous users cannot unfollow shows');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        assert.ok(overflow <= 2, `following page horizontal overflow: ${overflow}px`);
      });

      if (locale === 'en' && viewport.width === 390) {
        await test(`${label} anonymous performance endpoint validates input`, async () => {
          const valid = {
            metrics: [{ name: 'audio_startup', value: 450 }],
            pageGroup: 'home',
            deviceGroup: 'mobile',
            browserGroup: 'chromium',
            locale: 'en',
          };
          const accepted = await page.request.post(`${base}/api/performance`, {
            data: valid,
            headers: { origin: base },
          });
          // Demo mode intentionally records nothing.
          assert.equal(accepted.status(), 204);
          const invalid = await page.request.post(`${base}/api/performance`, {
            data: { ...valid, metrics: [{ name: 'not_a_metric', value: 1 }] },
            headers: { origin: base },
          });
          assert.equal(invalid.status(), 400);
          const rejectedOrigin = await page.request.post(`${base}/api/performance`, {
            data: valid,
            headers: { origin: 'https://untrusted.invalid' },
          });
          assert.notEqual(rejectedOrigin.status(), 204);
        });
      }

      await test(`${label} anonymous discovery preference sync is protected`, async () => {
        const read = await page.request.get(`${base}/api/discovery/preferences`);
        assert.equal(read.status(), 401);
        const update = await page.request.put(`${base}/api/discovery/preferences`, {
          data: { trackIds: [], genreIds: [] },
          headers: { origin: base },
        });
        assert.equal(update.status(), 401);
      });

      await test(`${label} anonymous library stays protected`, async () => {
        await page.goto(`${base}/${locale}/library`, { waitUntil: 'domcontentloaded' });
        await page.waitForURL(new RegExp(`/${locale}/login\\?next=`), {
          timeout: 15_000,
        });
        assert.ok(page.url().includes('/login?next='));
        // Listening recaps must remain protected and never expose a user's
        // history in anonymous responses (including an explicitly chosen year).
        for (const privatePath of ['library/recap', 'library/rewind?year=2026']) {
          await page.goto(`${base}/${locale}/${privatePath}`, {
            waitUntil: 'domcontentloaded',
          });
          // A streamed Next.js redirect can return HTTP 200; assert the
          // actual guest navigation and absence of a share action.
          await page.waitForURL((url) => url.pathname === `/${locale}/login`, {
            timeout: 15_000,
          });
          assert.equal(
            await page.getByRole('button', { name: /share card|شارك البطاقة/i }).count(),
            0,
            'Anonymous visitor must not see a recap share control',
          );
        }
        // WebKit may abort a stale speculative Next.js RSC prefetch when the
        // protected route redirects. The authenticated redirect is asserted
        // above; ignore only this browser-level navigation cancellation.
        const unexpectedErrors = pageErrors.filter(
          (message) =>
            !(
              message.includes('_rsc=') &&
              message.includes('due to access control checks')
            ),
        );
        // A stale, speculatively requested Next chunk can fail on Firefox
        // even after the redirect was successful. Revisit the protected
        // route once and require a clean second navigation; don't ignore
        // real errors or treat a failed redirect as a pass.
        if (
          unexpectedErrors.length > 0 &&
          unexpectedErrors.every((error) => /Loading chunk \d+ failed/.test(error))
        ) {
          pageErrors.length = 0;
          await page.goto(`${base}/${locale}/library/recap`, {
            waitUntil: 'domcontentloaded',
          });
          await page.waitForURL((url) => url.pathname === `/${locale}/login`, {
            timeout: 15_000,
          });
          await page.waitForTimeout(250);
          assert.equal(pageErrors.length, 0, pageErrors.join('; '));
        } else {
          assert.equal(unexpectedErrors.length, 0, unexpectedErrors.join('; '));
        }
      });

      if (locale === 'en' && viewport.width === 1366) {
        await test('demo listener login and library navigation', async () => {
          // Do not submit an SSR form until React has attached its handlers.
          // Slow WebKit hydration can otherwise swallow a user click.
          await page.goto(`${base}/en/login?next=%2Fen%2Flibrary`, {
            waitUntil: 'domcontentloaded',
          });
          const loginForm = page.locator('form[data-login-hydrated="true"]');
          await loginForm.waitFor({
            state: 'visible',
            timeout: 20_000,
          });
          await loginForm.locator('#login-email').fill('listener@demo.local');
          await loginForm.locator('#login-password').fill('demo1234');
          const loginResponse = page.waitForResponse(
            (response) =>
              new URL(response.url()).pathname === '/api/auth/login' &&
              response.request().method() === 'POST',
            { timeout: 25_000 },
          );
          // Scope submit to the login form; the global first submit button
          // can belong to the persistent header search form.
          await loginForm.locator('button[type="submit"]').click();
          const loginResult = await loginResponse;
          assert.equal(loginResult.status(), 200, 'Demo credentials must authorize');
          const storedSession = (await context.cookies()).find(
            (cookie) => cookie.name === 'aim_session',
          );
          assert.ok(storedSession, 'Session cookie was rejected by the test browser');
          try {
            await page.waitForURL((url) => url.pathname === '/en/library', {
              timeout: 20_000,
              waitUntil: 'domcontentloaded',
            });
          } catch (error) {
            const alerts = await page.locator('[role="alert"]').allTextContents();
            throw new Error(
              `Session cookie exists but browser did not reach Library. Current URL: ${page.url()}; alerts: ${alerts.join(' | ')}; runtime errors: ${pageErrors.join(' | ')}; ${error instanceof Error ? error.message : String(error)}`,
            );
          }
          await page.getByRole('heading', { level: 1 }).waitFor();
          await page.locator('.mp2-player').waitFor({ state: 'visible' });
          await page.locator('.mp2-header').waitFor({ state: 'visible' });
          assert.equal(
            await page
              .locator('.mp2-sidebar a[href="/en/library"][aria-current="page"]')
              .count(),
            1,
            'Library must be the active route in the persistent navigation',
          );
          if (engine === 'chromium') {
            await page.screenshot({
              path: 'artifacts/oddio-magicpath/en-library-signed-in-desktop.png',
              fullPage: true,
              animations: 'disabled',
            });
          }
          assert.equal(pageErrors.length, 0, pageErrors.join('; '));
        });
      }

      if (locale === 'en' && viewport.width === 1366) {
        await page.close();
        pageErrors.length = 0;
        page = await context.newPage();
        page.on('pageerror', (error) => pageErrors.push(error.message));
        await test('signed-in Rewind shows honest empty state and protects sharing', async () => {
          const currentYear = new Date().getUTCFullYear();
          const previousYear = currentYear - 1;
          // Keep the two locale documents alive separately. Navigating the
          // same tab away after SSR paint can abort its still-loading chunks
          // and attribute the old document's error to the new route.
          async function openRewind(tab, routeLocale) {
            const onboarding = tab.waitForResponse(
              (response) =>
                new URL(response.url()).pathname === '/api/onboarding/favorite-genres',
            );
            const [document, profile] = await Promise.all([
              tab.goto(`${base}/${routeLocale}/library/rewind?year=${currentYear}`, {
                waitUntil: 'load',
              }),
              onboarding,
            ]);
            assert.equal(document?.status(), 200);
            assert.equal(profile.status(), 200, 'The signed-in shell must hydrate');
            await tab.locator('.mp2-player').waitFor({ state: 'visible' });
          }
          await openRewind(page, 'en');
          await page
            .getByRole('heading', { level: 1, name: `Your ${currentYear} Music Rewind` })
            .waitFor();
          // A history row alone must not be counted as a qualified listen.
          assert.ok(
            await page
              .getByText('No recorded qualified listens for this year yet.')
              .isVisible(),
          );
          assert.equal(await page.getByRole('button', { name: 'Share card' }).count(), 0);
          assert.equal(
            await page.getByRole('button', { name: 'Save PNG image' }).count(),
            0,
          );
          await page
            .getByRole('link', { name: String(previousYear), exact: true })
            .click();
          await page.waitForURL(
            (url) => url.searchParams.get('year') === String(previousYear),
          );
          await page
            .getByRole('heading', { level: 1, name: `Your ${previousYear} Music Rewind` })
            .waitFor();
          const mobile = await context.newPage();
          const mobileErrors = [];
          mobile.on('pageerror', (error) => mobileErrors.push(error.message));
          try {
            await mobile.setViewportSize({ width: 390, height: 844 });
            await openRewind(mobile, 'ar');
            assert.equal(await mobile.locator('html').getAttribute('dir'), 'rtl');
            await mobile
              .getByRole('heading', { level: 1, name: `حصاد موسيقاك في ${currentYear}` })
              .waitFor();
            const layout = await mobile.evaluate(() => ({
              overflow: document.documentElement.scrollWidth - window.innerWidth,
              widths: {
                viewport: window.innerWidth,
                html: document.documentElement.clientWidth,
                body: document.body.getBoundingClientRect().width,
                workspace: document
                  .querySelector('.oddio-workspace')
                  ?.getBoundingClientRect().width,
              },
              offenders: Array.from(document.querySelectorAll('body *'))
                .filter((element) => {
                  const rect = element.getBoundingClientRect();
                  return (
                    rect.width > 1 &&
                    (rect.right > innerWidth + 2 || rect.left < -2) &&
                    getComputedStyle(element).position !== 'fixed'
                  );
                })
                .slice(0, 8)
                .map((element) => ({
                  tag: element.tagName,
                  className:
                    typeof element.className === 'string'
                      ? element.className.slice(0, 100)
                      : '',
                  width: Math.round(element.getBoundingClientRect().width),
                  left: Math.round(element.getBoundingClientRect().left),
                })),
            }));
            assert.ok(
              layout.overflow <= 2,
              `Arabic Rewind overflow: ${layout.overflow}px; widths: ${JSON.stringify(layout.widths)}; offenders: ${JSON.stringify(layout.offenders)}`,
            );
            assert.deepEqual(mobileErrors, [], 'Arabic Rewind must not throw');
          } finally {
            await mobile.close();
          }
          assert.deepEqual(pageErrors, [], 'English Rewind must not throw');
        });
      }

      if (engine === 'chromium' && locale === 'en' && viewport.width === 1366) {
        await test('new account picks favorite genres once and old account does not repeat', async () => {
          // Stub ONLY the onboarding API; all other pages and auth are real.
          const genres = [
            { id: '00000000-0000-4000-8000-000000000011', nameEn: 'Pop', nameAr: 'بوب' },
            { id: '00000000-0000-4000-8000-000000000012', nameEn: 'Rock', nameAr: 'روك' },
            { id: '00000000-0000-4000-8000-000000000013', nameEn: 'Jazz', nameAr: 'جاز' },
            {
              id: '00000000-0000-4000-8000-000000000014',
              nameEn: 'Ambient',
              nameAr: 'أمبيانت',
            },
          ];
          let completed = false;
          let saved = [];
          await page.route('**/api/onboarding/favorite-genres', async (route) => {
            if (route.request().method() === 'PUT') {
              const body = route.request().postDataJSON();
              assert.ok(body.genreIds.length <= 3);
              saved = body.genreIds;
              completed = true;
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                  data: { saved: true, genreIds: saved },
                  error: null,
                }),
              });
            } else {
              await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({
                  data: { available: true, show: !completed, genreIds: saved, genres },
                  error: null,
                }),
              });
            }
          });
          try {
            await page.goto(`${base}/en`, { waitUntil: 'domcontentloaded' });
            const dialog = page.getByRole('dialog', { name: /What music do you love/i });
            await dialog.waitFor({ state: 'visible', timeout: 15000 });
            await dialog.getByRole('button', { name: 'Pop' }).click();
            await dialog.getByRole('button', { name: 'Rock' }).click();
            await dialog.getByRole('button', { name: 'Jazz' }).click();
            assert.equal(
              await dialog.getByRole('button', { name: 'Ambient' }).isDisabled(),
              true,
            );
            await dialog.getByRole('button', { name: 'Start listening' }).click();
            await dialog.waitFor({ state: 'hidden' });
            assert.equal(saved.length, 3);
            await page.reload({ waitUntil: 'domcontentloaded' });
            assert.equal(
              await page.getByRole('dialog', { name: /What music do you love/i }).count(),
              0,
            );
          } finally {
            await page.unroute('**/api/onboarding/favorite-genres');
          }
        });
      }

      if (locale === 'en' && viewport.width === 1366) {
        await test('liked songs custom drag order survives a page reload', async () => {
          await page.goto(`${base}/en/library?likedSort=custom#liked`, {
            waitUntil: 'domcontentloaded',
          });
          await page.locator('[data-reorder-ready="true"]').waitFor();
          const list = page.locator('ul[aria-label="Reorderable list"]').first();
          await list.waitFor({ state: 'visible' });
          const rows = list.locator('[data-reorder-index]');
          assert.ok(
            (await rows.count()) >= 2,
            'demo listener needs at least two liked songs',
          );
          const before = await rows.evaluateAll((items) =>
            items.map((item) => item.getAttribute('data-reorder-id')),
          );
          const handles = list.getByRole('button', { name: /Drag item/ });
          const first = await handles.nth(0).boundingBox();
          const second = await rows.nth(1).boundingBox();
          assert.ok(first && second, 'drag handles and rows must have visible bounds');
          // Aim for the body of the target row, not its narrow handle:
          // browsers can shift a focused handle when a drag begins.
          await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
          await page.mouse.down();
          await page.mouse.move(
            first.x + first.width / 2,
            first.y + first.height / 2 + 10,
            { steps: 4 },
          );
          await page.mouse.move(
            second.x + Math.min(second.width - 8, 45),
            second.y + second.height / 2,
            { steps: 14 },
          );
          await page.mouse.up();
          await page.waitForFunction(
            (expected) => {
              const firstRow = document.querySelector(
                'ul[aria-label="Reorderable list"] [data-reorder-id]',
              );
              return firstRow?.getAttribute('data-reorder-id') === expected;
            },
            before[1],
            { timeout: 4000 },
          );
          const after = await rows.evaluateAll((items) =>
            items.map((item) => item.getAttribute('data-reorder-id')),
          );
          assert.equal(
            after[0],
            before[1],
            'dragging should put the second liked item first',
          );
          assert.equal(
            after[1],
            before[0],
            'dragging should move the first liked item second',
          );
          await page.reload({ waitUntil: 'domcontentloaded' });
          await page.locator('[data-reorder-ready="true"]').waitFor();
          await list.waitFor({ state: 'visible' });
          const restored = await rows.evaluateAll((items) =>
            items.map((item) => item.getAttribute('data-reorder-id')),
          );
          assert.equal(restored[0], after[0], 'custom sort must survive reload');
          assert.equal(restored[1], after[1], 'custom sort must survive reload');
        });
      }

      if (locale === 'en' && viewport.width === 1366) {
        await test('demo account discovery exclusions never claim cloud sync', async () => {
          const read = await page.request.get(`${base}/api/discovery/preferences`);
          assert.equal(read.status(), 200);
          const prefs = await read.json();
          assert.equal(prefs.data?.available, false);
          const write = await page.request.put(`${base}/api/discovery/preferences`, {
            data: { trackIds: [], genreIds: [] },
            headers: { origin: base },
          });
          assert.equal(write.status(), 200);
          const result = await write.json();
          assert.equal(result.data?.saved, false);
          await page.goto(`${base}/en/discover`, { waitUntil: 'domcontentloaded' });
          await page.getByText('Recommendation settings', { exact: true }).click();
          await page.getByText('Hidden music is currently saved locally.').waitFor({
            state: 'visible',
            timeout: 15_000,
          });
        });
      }

      if (locale === 'en' && viewport.width === 1366) {
        await test('signed-in listener can erase underlying listening history', async () => {
          await page.goto(`${base}/en/library`, { waitUntil: 'domcontentloaded' });
          const clear = page.getByRole('button', { name: 'Delete listening history' });
          if (await clear.count()) {
            page.once('dialog', (dialog) => void dialog.accept());
            const deleted = page.waitForResponse(
              (response) =>
                response.url().endsWith('/api/library/history') &&
                response.request().method() === 'DELETE',
            );
            await clear.click();
            assert.equal((await deleted).status(), 200);
          } else {
            // Earlier browser engines may already have erased the same
            // shared demo user's seeded history; DELETE must stay idempotent.
            const response = await page.request.delete(`${base}/api/library/history`, {
              headers: { origin: base },
            });
            assert.equal(response.status(), 200);
          }
          await page.reload({ waitUntil: 'domcontentloaded' });
          assert.equal(
            await page.getByRole('button', { name: 'Delete listening history' }).count(),
            0,
          );
        });
      }

      if (locale === 'en' && viewport.width === 1366) {
        await test('signed-in queue and song position persist after reloading', async () => {
          await page.goto(`${base}/en`, { waitUntil: 'load' });
          const play = page.locator('.oddio-stage-play');
          const title = page.locator('.mp2-player-track-name strong');
          await play.click();
          if (!(await title.isVisible())) {
            try {
              await title.waitFor({ state: 'visible', timeout: 1500 });
            } catch {
              if (!(await title.isVisible())) await play.click();
            }
          }
          await title.waitFor({ state: 'visible' });
          await page.waitForFunction(() =>
            Object.entries(window.localStorage).some(([key, value]) => {
              if (!key.startsWith('oddio-player-session-v1:')) return false;
              try {
                return Boolean(JSON.parse(value).track?.id);
              } catch {
                return false;
              }
            }),
          );
          const before = await page.evaluate(() =>
            Object.entries(window.localStorage)
              .filter(([key]) => key.startsWith('oddio-player-session-v1:'))
              .map(([, value]) => JSON.parse(value)),
          );
          assert.ok(
            before.some((saved) => saved.track?.id),
            'signed-in state must use persistent localStorage',
          );
          await page.reload({ waitUntil: 'domcontentloaded' });
          const mini = page.locator('.mp2-player[role="region"]');
          await mini
            .locator('.mp2-player-track-name strong')
            .waitFor({ state: 'visible' });
          assert.ok(
            await mini.getByRole('button', { name: /play|resume/i }).count(),
            'restored player must remain paused until listener presses Play',
          );
        });
      }

      await context.close();
    }
  }
} finally {
  await browser.close();
}
process.stdout.write(
  `Browser smoke: ${tests.length - failures}/${tests.length} passed\n`,
);
if (failures) process.exitCode = 1;
