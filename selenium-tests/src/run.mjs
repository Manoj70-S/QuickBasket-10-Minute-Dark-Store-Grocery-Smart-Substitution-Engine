import fs from 'node:fs';
import path from 'node:path';
import { Builder, By, until } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import edge from 'selenium-webdriver/edge.js';
import { loadCsv, loadJson, ROOT_DIR } from './dataLoader.mjs';
import { writeReports } from './reporter.mjs';
import {
  clearAndType,
  clickButtonWithText,
  findAndSelectOption,
  loginUser,
  safeClick,
  searchAndAddProduct,
  waitForPanelText
} from './pages/QuickBasketPages.mjs';

const args = new Set(process.argv.slice(2));
const config = loadJson('config.json');
const locators = loadJson('locators.json');
const authRows = loadCsv('auth-data.csv');
const scenarioRows = loadCsv('test-cases.csv');

const headless = args.has('--headless') ? true : Boolean(config.headless);
const timeoutMs = Number(config.explicitTimeoutMs || 10000);
const screenshotDir = path.join(ROOT_DIR, config.screenshotDir);
fs.mkdirSync(screenshotDir, { recursive: true });

async function createSession(logStep) {
  const browserName = String(config.browser).toLowerCase();
  logStep('CREATE SESSION', `Launching ${browserName} WebDriver (headless=${headless})`);
  const builder = new Builder().forBrowser(browserName);

  if (browserName === 'chrome') {
    const opts = new chrome.Options();
    opts.addArguments(`--window-size=${config.windowWidth},${config.windowHeight}`);
    opts.addArguments('--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage');
    if (headless) {
      opts.addArguments('--headless=new');
    }
    builder.setChromeOptions(opts);
  } else if (browserName === 'microsoftedge' || browserName === 'edge') {
    const opts = new edge.Options();
    opts.addArguments(`--window-size=${config.windowWidth},${config.windowHeight}`);
    if (headless) {
      opts.addArguments('--headless=new');
    }
    builder.setEdgeOptions(opts);
  }

  return builder.build();
}

async function saveScreenshot(driver, testId) {
  try {
    const b64 = await driver.takeScreenshot();
    const fileName = `${testId}.png`;
    fs.writeFileSync(path.join(screenshotDir, fileName), b64, 'base64');
    return `screenshots/${fileName}`;
  } catch {
    return null;
  }
}

async function runScenario(testId, scenario, dataSource, fn) {
  const start = Date.now();
  const steps = [];
  const assertions = [];
  const drivers = [];

  const logStep = (phase, message) => {
    steps.push({ phase, message });
    console.log(`  [${testId}] [${phase}] ${message}`);
  };

  const assertCheck = (name, condition, expected, actual) => {
    const passed = Boolean(condition);
    assertions.push({ name, passed, expected: String(expected), actual: String(actual) });
    console.log(`  [${testId}] [ASSERT] ${passed ? 'PASS' : 'FAIL'} — ${name} (expected=${expected}, actual=${actual})`);
    if (!passed) {
      throw new Error(`Assertion failed: ${name} (expected=${expected}, actual=${actual})`);
    }
  };

  const assertContains = (name, haystack, needle) => {
    const found = haystack.includes(needle);
    assertCheck(name, found, needle, found ? needle : 'not found');
  };

  const openDriver = async () => {
    const d = await createSession(logStep);
    drivers.push(d);
    return d;
  };

  let status = 'PASS';
  let error = null;
  let screenshot = null;

  try {
    await fn({ openDriver, logStep, assertCheck, assertContains });
    if (drivers.length > 0) {
      screenshot = await saveScreenshot(drivers[0], testId);
    }
  } catch (err) {
    status = 'FAIL';
    error = err instanceof Error ? err.message : String(err);
    if (drivers.length > 0) {
      screenshot = await saveScreenshot(drivers[0], `${testId}-FAIL`);
    }
  } finally {
    for (const d of drivers) {
      try {
        logStep('QUIT SESSION', 'Closing WebDriver session cleanly');
        await d.quit();
      } catch {
        // Ignore teardown errors
      }
    }
  }

  return {
    testId,
    scenario,
    dataSource,
    status,
    durationMs: Date.now() - start,
    steps,
    assertions,
    error,
    screenshot
  };
}

async function ensureServerHealthy() {
  const res = await fetch(config.apiHealthUrl);
  if (!res.ok) {
    throw new Error(`Backend health endpoint returned HTTP ${res.status}`);
  }
}

async function executeAll() {
  const suiteStart = Date.now();
  await ensureServerHealthy();

  const results = [];

  // 1. Data-driven Auth scenarios from data/auth-data.csv
  for (const row of authRows) {
    const res = await runScenario(row.testId, row.scenario, 'data/auth-data.csv', async ({ openDriver, logStep, assertCheck }) => {
      const driver = await openDriver();
      await loginUser(driver, locators, config.baseUrl, row.email, row.password, timeoutMs, logStep);

      if (row.expectedStatus === 'ERROR') {
        logStep('LOCATE', `error alert ${locators.auth.errorAlert}`);
        const el = await driver.wait(until.elementLocated(By.css(locators.auth.errorAlert)), timeoutMs);
        const text = await el.getText();
        assertCheck('Error banner matches CSV', text.includes(row.expectedText), row.expectedText, text);
      } else {
        logStep('LOCATE', `role pill ${locators.auth.rolePill}`);
        const el = await driver.wait(until.elementLocated(By.css(locators.auth.rolePill)), timeoutMs);
        const text = (await el.getText()).trim();
        assertCheck('Authenticated role matches CSV', text === row.expectedText, row.expectedText, text);
      }
    });
    results.push(res);
  }

  // 2. Data-driven E-Commerce scenarios from data/test-cases.csv
  for (const row of scenarioRows) {
    const res = await runScenario(row.testId, row.scenario, 'data/test-cases.csv', async ({ openDriver, logStep, assertContains }) => {
      if (row.actionType === 'CHECK_COUPON_REJECT') {
        const driver = await openDriver();
        await loginUser(driver, locators, config.baseUrl, row.shopperEmail, row.shopperPassword, timeoutMs, logStep);
        await searchAndAddProduct(driver, locators, row.product1Search, row.product1Name, timeoutMs, logStep);

        const cartText = await waitForPanelText(driver, locators.cart.panel, row.expectedAmount, timeoutMs);
        assertContains('Cart subtotal matches CSV', cartText, row.expectedAmount);

        await clearAndType(driver, locators.cart.couponInput, row.couponCode, timeoutMs, logStep);
        await clickButtonWithText(driver, locators.cart.panel, 'Apply', timeoutMs, logStep);
        const errEl = await driver.wait(until.elementLocated(By.css(locators.cart.couponError)), timeoutMs);
        const errText = await errEl.getText();
        assertContains('Coupon rejection reason matches CSV', errText, row.expectedBadgeOrCode);

        // Clean cart so subsequent CSV tests start from an empty basket.
        await clickButtonWithText(driver, locators.cart.panel, locators.cart.clearButtonText, timeoutMs, logStep);
        await waitForPanelText(driver, locators.cart.panel, 'Your Basket (0)', timeoutMs);
        return;
      }

      if (row.actionType === 'PARTIAL_CANCEL_OIL') {
        const driver = await openDriver();
        await loginUser(driver, locators, config.baseUrl, row.shopperEmail, row.shopperPassword, timeoutMs, logStep);
        await searchAndAddProduct(driver, locators, row.product1Search, row.product1Name, timeoutMs, logStep);
        await searchAndAddProduct(driver, locators, row.product2Search, row.product2Name, timeoutMs, logStep);

        await clearAndType(driver, locators.cart.couponInput, row.couponCode, timeoutMs, logStep);
        await clickButtonWithText(driver, locators.cart.panel, 'Apply', timeoutMs, logStep);
        await waitForPanelText(driver, locators.cart.panel, row.couponCode, timeoutMs);
        await clickButtonWithText(driver, locators.cart.panel, locators.cart.placeOrderPrefix, timeoutMs, logStep);

        await waitForPanelText(driver, locators.orders.detailPanel, row.product2Name, timeoutMs);
        logStep('LOCATE', `line item "${row.product2Name}" cancel button`);
        const cancelBtn = await driver.wait(async () => {
          const lines = await driver.findElements(By.css(locators.orders.lineItem));
          for (const line of lines) {
            try {
              if ((await line.getText()).includes(row.product2Name)) {
                const btns = await line.findElements(By.css('button'));
                for (const b of btns) {
                  if ((await b.getText()).includes(locators.orders.cancelOneText)) {
                    return b;
                  }
                }
              }
            } catch {
              continue;
            }
          }
          return false;
        }, timeoutMs);
        logStep('ACTION', `cancel 1 unit of "${row.product2Name}"`);
        await safeClick(driver, cancelBtn);

        const detailText = await waitForPanelText(driver, locators.orders.detailPanel, row.expectedAmount, timeoutMs);
        assertContains('Proportional coupon refund matches CSV', detailText, row.expectedAmount);
        assertContains('Refund reason matches CSV', detailText, row.expectedRefundReason);
        return;
      }

      if (row.actionType === 'SUBSTITUTE_REJECT') {
        const shopperDriver = await openDriver();
        const pickerDriver = await openDriver();

        await loginUser(shopperDriver, locators, config.baseUrl, row.shopperEmail, row.shopperPassword, timeoutMs, logStep);
        await searchAndAddProduct(shopperDriver, locators, row.product1Search, row.product1Name, timeoutMs, logStep);
        await searchAndAddProduct(shopperDriver, locators, row.product2Search, row.product2Name, timeoutMs, logStep);
        await clickButtonWithText(shopperDriver, locators.cart.panel, locators.cart.placeOrderPrefix, timeoutMs, logStep);
        const placedText = await waitForPanelText(shopperDriver, locators.orders.detailPanel, row.product1Name, timeoutMs);
        const idMatch = placedText.match(/Order #(\d+)/);
        if (!idMatch) throw new Error('Could not parse Order ID from placed detail panel');
        const orderLabel = `Order #${idMatch[1]}`;

        await loginUser(pickerDriver, locators, config.baseUrl, row.pickerEmail, row.pickerPassword, timeoutMs, logStep);
        await waitForPanelText(pickerDriver, locators.picker.queuePanel, orderLabel, timeoutMs);

        const getOrderCard = async () => {
          const cards = await pickerDriver.findElements(By.css(locators.picker.orderCard));
          for (const c of cards) {
            if ((await c.getText()).includes(orderLabel)) return c;
          }
          return null;
        };

        const claimBtn = await pickerDriver.wait(async () => {
          const card = await getOrderCard();
          if (!card) return false;
          const btns = await card.findElements(By.css('button'));
          for (const b of btns) {
            if ((await b.getText()).includes(locators.picker.claimText)) return b;
          }
          return false;
        }, timeoutMs);
        logStep('ACTION', `picker claims ${orderLabel}`);
        await safeClick(pickerDriver, claimBtn);

        const selectEl = await pickerDriver.wait(async () => {
          const card = await getOrderCard();
          if (!card) return false;
          const selects = await card.findElements(By.css(`select[aria-label="Substitute for ${row.product1Name}"]`));
          return selects.length > 0 ? selects[0] : false;
        }, timeoutMs);
        const pickedLabel = await findAndSelectOption(pickerDriver, selectEl, row.substituteName);
        logStep('ACTION', `selected substitute "${pickedLabel}" & propose OOS`);

        const oosBtn = await selectEl.findElement(
          By.xpath(`./ancestor::div[contains(@class,"meter-card")]//button[contains(normalize-space(), '${locators.picker.proposeOosText}')]`)
        );
        await safeClick(pickerDriver, oosBtn);

        // Shopper receives live substitution prompt via SSE and clicks Reject & Refund
        await waitForPanelText(shopperDriver, locators.orders.detailPanel, row.substituteName, timeoutMs);
        await clickButtonWithText(shopperDriver, locators.orders.detailPanel, locators.orders.rejectSubText, timeoutMs, logStep);

        const finalText = await waitForPanelText(shopperDriver, locators.orders.detailPanel, row.expectedRefundReason, timeoutMs);
        assertContains('Store-fault free delivery preserved', finalText, row.expectedBadgeOrCode);
        assertContains('Refund amount matches CSV', finalText, row.expectedAmount);
        assertContains('Refund reason matches CSV', finalText, row.expectedRefundReason);
        return;
      }

      if (row.actionType === 'DELIVER_FULL') {
        const shopperDriver = await openDriver();
        const pickerDriver = await openDriver();

        await loginUser(shopperDriver, locators, config.baseUrl, row.shopperEmail, row.shopperPassword, timeoutMs, logStep);
        await searchAndAddProduct(shopperDriver, locators, row.product1Search, row.product1Name, timeoutMs, logStep);
        await clickButtonWithText(shopperDriver, locators.cart.panel, locators.cart.placeOrderPrefix, timeoutMs, logStep);
        const placedDetail = await waitForPanelText(shopperDriver, locators.orders.detailPanel, row.product1Name, timeoutMs);
        const idMatch = placedDetail.match(/Order #(\d+)/);
        if (!idMatch) throw new Error('Could not parse created Order ID from detail header');
        const orderLabel = `Order #${idMatch[1]}`;

        await loginUser(pickerDriver, locators, config.baseUrl, row.pickerEmail, row.pickerPassword, timeoutMs, logStep);
        await waitForPanelText(pickerDriver, locators.picker.queuePanel, orderLabel, timeoutMs);

        const clickInCard = async (btnText) => {
          const btn = await pickerDriver.wait(async () => {
            const cards = await pickerDriver.findElements(By.css(locators.picker.orderCard));
            for (const c of cards) {
              try {
                if (!(await c.getText()).includes(orderLabel)) continue;
                const btns = await c.findElements(By.css('button'));
                for (const b of btns) {
                  if ((await b.isEnabled()) && (await b.getText()).includes(btnText)) {
                    return b;
                  }
                }
              } catch {
                return false;
              }
            }
            return false;
          }, timeoutMs);
          logStep('ACTION', `picker clicks "${btnText}" on ${orderLabel}`);
          await safeClick(pickerDriver, btn);
        };

        await clickInCard(locators.picker.claimText);
        await clickInCard(locators.picker.markPickedText);
        await clickInCard(locators.picker.packText);
        await clickInCard(locators.picker.dispatchText);
        await clickInCard(locators.picker.deliverText);

        // Verify on Shopper view that order transitioned to DELIVERED with ₹0.00 refunded.
        const shopperOrderText = await waitForPanelText(
          shopperDriver,
          locators.orders.detailPanel,
          row.expectedFinalStatus,
          timeoutMs
        );
        assertContains('Final order status matches CSV', shopperOrderText, row.expectedFinalStatus);
        assertContains('Zero refund on delivered order', shopperOrderText, row.expectedAmount);
        return;
      }

      if (row.actionType === 'CHECK_ADMIN_METRICS') {
        const driver = await openDriver();
        await loginUser(driver, locators, config.baseUrl, row.adminEmail, row.adminPassword, timeoutMs, logStep);
        const metricsText = await waitForPanelText(driver, locators.admin.metricsPanel, row.expectedBadgeOrCode, timeoutMs);
        assertContains('Admin metrics heading visible', metricsText, row.expectedBadgeOrCode);
        assertContains('Admin shows total refunded amount', metricsText, row.expectedAmount);
        assertContains('Admin shows refund breakdown reason', metricsText, row.expectedRefundReason);
        return;
      }

      throw new Error(`Unknown CSV actionType "${row.actionType}" in row ${row.testId}`);
    });
    results.push(res);
  }

  const report = writeReports(config, results, {
    executedAt: new Date().toISOString(),
    browser: config.browser,
    headless,
    durationMs: Date.now() - suiteStart,
    dataFiles: ['data/config.json', 'data/locators.json', 'data/auth-data.csv', 'data/test-cases.csv']
  });

  console.log('\n============================================================');
  console.log(`  SELENIUM REPORT: ${report.passed}/${results.length} PASSED (${report.failed} FAILED)`);
  console.log(`  HTML : ${report.htmlPath}`);
  console.log(`  JSON : ${report.jsonPath}`);
  console.log(`  CSV  : ${report.csvPath}`);
  console.log('============================================================\n');

  if (report.failed > 0) {
    process.exitCode = 1;
  }
}

executeAll().catch((err) => {
  console.error('Selenium suite crashed:', err);
  process.exit(1);
});
