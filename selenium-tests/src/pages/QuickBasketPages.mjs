import { By, Key, until } from 'selenium-webdriver';

export async function safeClick(driver, el) {
  await driver.executeScript("arguments[0].scrollIntoView({ block: 'center' });", el);
  await driver.executeScript('arguments[0].click();', el);
}

export async function clearAndType(driver, cssSelector, value, timeoutMs, logStep) {
  logStep('LOCATE', `css=${cssSelector}`);
  const el = await driver.wait(until.elementLocated(By.css(cssSelector)), timeoutMs);
  await driver.wait(until.elementIsVisible(el), timeoutMs);
  logStep('ACTION', `clear & type into ${cssSelector}`);
  await driver.executeScript(
    `const input = arguments[0];
     const nextValue = arguments[1];
     input.scrollIntoView({ block: 'center' });
     input.focus();
     const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
     setter.call(input, nextValue);
     input.dispatchEvent(new Event('input', { bubbles: true }));
     input.dispatchEvent(new Event('change', { bubbles: true }));`,
    el,
    value
  );
  return el;
}

export async function clickByCss(driver, cssSelector, timeoutMs, logStep) {
  logStep('LOCATE', `css=${cssSelector}`);
  const el = await driver.wait(until.elementLocated(By.css(cssSelector)), timeoutMs);
  await driver.wait(until.elementIsVisible(el), timeoutMs);
  await driver.wait(until.elementIsEnabled(el), timeoutMs);
  logStep('ACTION', `click ${cssSelector}`);
  await safeClick(driver, el);
}

export async function clickButtonWithText(driver, containerCss, textContains, timeoutMs, logStep) {
  logStep('LOCATE', `button containing "${textContains}" inside ${containerCss}`);
  const btn = await driver.wait(async () => {
    const scope = containerCss
      ? await driver.findElement(By.css(containerCss)).catch(() => null)
      : driver;
    if (!scope) return false;
    const buttons = await scope.findElements(By.css('button'));
    for (const b of buttons) {
      try {
        const text = (await b.getText()).trim();
        const enabled = await b.isEnabled();
        const displayed = await b.isDisplayed();
        if (displayed && enabled && text.includes(textContains)) {
          return b;
        }
      } catch {
        continue;
      }
    }
    return false;
  }, timeoutMs);
  logStep('ACTION', `click button "${textContains}"`);
  await safeClick(driver, btn);
}

export async function loginUser(driver, locators, baseUrl, email, password, timeoutMs, logStep) {
  logStep('NAVIGATE', baseUrl);
  await driver.get(baseUrl);
  await clearAndType(driver, locators.auth.emailInput, email, timeoutMs, logStep);
  await clearAndType(driver, locators.auth.passwordInput, password, timeoutMs, logStep);
  await clickByCss(driver, locators.auth.submitButton, timeoutMs, logStep);
}

export async function searchAndAddProduct(driver, locators, searchQuery, productName, timeoutMs, logStep) {
  await clearAndType(driver, locators.catalog.searchInput, searchQuery, timeoutMs, logStep);
  logStep('LOCATE', `product card containing "${productName}"`);

  await driver.wait(async () => {
    const cards = await driver.findElements(By.css(locators.catalog.productCard));
    if (cards.length === 0 || cards.length > 3) {
      return false;
    }
    for (const card of cards) {
      try {
        if ((await card.getText()).includes(productName)) {
          return true;
        }
      } catch {
        return false;
      }
    }
    return false;
  }, timeoutMs);

  logStep('ACTION', `add "${productName}" to cart`);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const cards = await driver.findElements(By.css(locators.catalog.productCard));
      for (const card of cards) {
        const text = await card.getText();
        if (!text.includes(productName)) continue;
        const btns = await card.findElements(By.css('button'));
        for (const b of btns) {
          const label = (await b.getText()).trim();
          if (label === locators.catalog.addButtonText && (await b.isEnabled())) {
            await safeClick(driver, b);
            await driver.wait(async () => {
              const panel = await driver.findElement(By.css(locators.cart.panel)).catch(() => null);
              if (!panel) return false;
              return (await panel.getText()).includes(productName);
            }, 4000);
            return;
          }
        }
      }
    } catch {
      // Retry cleanly if React replaced card DOM mid-fetch
    }
  }

  throw new Error(`Failed to add "${productName}" to cart after search "${searchQuery}"`);
}

export async function waitForPanelText(driver, panelCss, expectedSubstring, timeoutMs) {
  await driver.wait(async () => {
    const panel = await driver.findElement(By.css(panelCss)).catch(() => null);
    if (!panel) return false;
    try {
      const text = await panel.getText();
      return text.includes(expectedSubstring);
    } catch {
      return false;
    }
  }, timeoutMs);
  const el = await driver.findElement(By.css(panelCss));
  return el.getText();
}

export async function findAndSelectOption(driver, selectEl, labelSubstring) {
  const value = await driver.executeScript(
    `const sel = arguments[0];
     const needle = arguments[1];
     const opt = Array.from(sel.options).find(o => o.text.includes(needle));
     if (!opt) return null;
     sel.value = opt.value;
     sel.dispatchEvent(new Event('change', { bubbles: true }));
     return opt.text;`,
    selectEl,
    labelSubstring
  );
  if (!value) {
    throw new Error(`Substitute option containing "${labelSubstring}" not found`);
  }
  return value;
}
