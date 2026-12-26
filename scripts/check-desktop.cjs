// Exercise the installed app, including its sandboxed preload and bundled worker.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron } = require('playwright-core');
const { PNG } = require('pngjs');

async function checkDesktop() {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'visualizer-test-'));
  const installed = process.argv[2];
  const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--user-data-dir=' + profile];
  if (!installed) args.push(path.resolve(__dirname, '..'));
  let app;
  try {
    app = await _electron.launch({ executablePath: installed || require('electron'), args, timeout: 60000 });
    const page = await app.firstWindow();
    page.setDefaultTimeout(30000);
    const button = name => page.getByRole('button', { name, exact: true });
    async function openKitchen() {
      await page.getByText('Oak & Olive Kitchen', { exact: true }).first().click();
      await page.locator('.kitchen-entry, .header-actions .primary').first().waitFor();
      if (await page.locator('.kitchen-entry').count()) await page.locator('.kitchen-entry').click();
      await button('Render').waitFor();
    }
    await openKitchen();
    await button('Render').click();
    await page.getByLabel('Camera angle').selectOption('Interior');
    await page.getByLabel('Quality preset').selectOption('draft');
    const device = page.getByLabel('Cycles render device');
    await page.locator('.render-hint').filter({ hasNotText: 'Checking' }).waitFor();
    const info = await page.evaluate(() => window.visualizerDesktop.cyclesDevices());
    assert.equal(await device.inputValue(), 'cpu');
    // isDisabled() follows the enclosing label to its select. Inspect the option itself.
    const hybrid = device.locator('option[value="hybrid"]');
    assert.equal(await hybrid.evaluate(option => option.disabled), !info.gpu);
    await button('Create render').click();
    await page.locator('.render-progress [role="status"], .render-error').filter({ hasNotText: 'Preparing scene' }).waitFor();
    if (await page.locator('.render-error').count()) throw new Error(await page.locator('.render-error').innerText());
    assert.match(await page.locator('.render-progress').innerText(), /Cycles · CPU/);
    await button('Cancel render').click();
    await button('Create render').click();
    await page.locator('.render-preview img, .render-error').first().waitFor({ timeout: 180000 });
    if (await page.locator('.render-error').count()) throw new Error(await page.locator('.render-error').innerText());
    const preview = page.locator('.render-preview');
    assert.match(await preview.innerText(), /Cycles CPU/);
    const buffer = Buffer.from(await preview.locator('img').evaluate(el => el.src.split(',')[1]), 'base64');
    const image = PNG.sync.read(buffer);
    assert.equal(image.width, 640);
    assert.equal(image.height, 400);
    assert.ok(buffer.length > 10000, 'Expected a kitchen image with visible detail.');
    await page.reload();
    await openKitchen();
    await button('Renders').click();
    await preview.locator('img').waitFor();
    assert.match(await preview.innerText(), /Cycles CPU/);
    console.log('Verified device choice, cancellation, kitchen render, and gallery persistence.');
  } finally {
    await app?.close();
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}

checkDesktop().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
