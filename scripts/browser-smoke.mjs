import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const credentials = JSON.parse(await readFile('.demo-credentials.json', 'utf8'));
const origin = process.env.UJUMU_E2E_ORIGIN ?? 'http://localhost:5173';
let chromeProcess = null;
try { await fetch('http://127.0.0.1:9222/json/version'); } catch {
  chromeProcess = spawn(process.env.CHROME_BIN ?? '/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=9222', `--user-data-dir=/tmp/ujumu-browser-smoke-${process.pid}`, 'about:blank'], { stdio: 'ignore' });
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt++) { try { const response = await fetch('http://127.0.0.1:9222/json/version'); if (response.ok) { ready = true; break; } } catch {} await new Promise((resolve) => setTimeout(resolve, 250)); }
  if (!ready) throw new Error('Could not start headless Chrome. Set CHROME_BIN to a Chrome/Chromium executable.');
}
const targetResponse = await fetch(`http://127.0.0.1:9222/json/new?${origin}/login`, { method: 'PUT' });
if (!targetResponse.ok) throw new Error(`Chrome target creation failed: ${targetResponse.status}`);
const target = await targetResponse.json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
let commandId = 0;
const pending = new Map();
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  }
});
function send(method, params = {}) {
  const id = ++commandId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text ?? 'Browser evaluation failed');
  return result.result?.value;
}
async function waitFor(expression, description, timeout = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = await evaluate(expression);
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for ${description}`);
}
const failures = [];
const checks = [];
try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: `${origin}/login` });
  await waitFor("Boolean(document.querySelector('#login-email') && document.querySelector('#login-password')) || location.pathname === '/dashboard'", 'login form or existing authenticated session');
  const alreadyAuthenticated = await evaluate("location.pathname === '/dashboard'");
  if (!alreadyAuthenticated) {
    await evaluate(`(() => {
      const set = (selector, value) => { const el = document.querySelector(selector); const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; setter.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('#login-email', ${JSON.stringify(credentials.email)});
      set('#login-password', ${JSON.stringify(credentials.password)});
      document.querySelector('form').requestSubmit();
    })()`);
  }
  await waitFor("location.pathname === '/dashboard' && document.querySelector('h1')?.innerText.includes('Reconciliation Dashboard')", 'authenticated dashboard');
  checks.push(alreadyAuthenticated ? 'Existing authenticated demo session' : 'Mobile login');
  checks.push('Authenticated dashboard');

  const pages = [
    ['/businesses', 'Client Businesses'],
    ['/transactions', 'M-Pesa Transactions'],
    ['/imports', 'M-Pesa Statements'],
    ['/customers', 'Customers'],
    ['/invoices', 'Invoices & Expected Payments'],
    ['/reconciliation', 'Reconciliation Workspace'],
    ['/exceptions', 'Exceptions Inbox'],
    ['/reports', 'Reconciliation Reports'],
    ['/settings', 'Account & Practice Settings'],
    ['/dashboard', 'Reconciliation Dashboard'],
  ];
  for (const [path, heading] of pages) {
    await evaluate(`(() => { const menu = document.querySelector('button[aria-label="Open navigation menu"]'); if (menu) menu.click(); })()`);
    await waitFor(`Boolean(document.querySelector('a[href="${path}"]'))`, `navigation link ${path}`);
    await evaluate(`document.querySelector('a[href="${path}"]').click()`);
    await waitFor(`document.querySelector('h1')?.innerText.trim() === ${JSON.stringify(heading)}`, `${heading} page`);
    const metrics = await evaluate(`({ width: innerWidth, documentWidth: document.documentElement.scrollWidth, heading: document.querySelector('h1')?.innerText.trim() })`);
    checks.push(`Mobile page ${heading}`);
    console.log(`PASS Mobile page ${heading}`);
    if (metrics.documentWidth > metrics.width + 1) failures.push(`${heading}: horizontal page overflow (${metrics.documentWidth}px > ${metrics.width}px)`);
    if (path === '/businesses') {
      await evaluate(`document.querySelector('[aria-label="Select active client business"]')?.click()`);
      await waitFor("document.querySelectorAll('[role=option]').length > 0", 'client business dropdown options');
      const businessOptions = await evaluate("[...document.querySelectorAll('[role=option]')].map((option) => option.innerText.trim())");
      const expectedBusinesses = await evaluate(`(async () => {
        const workspaceResponse = await fetch('/api/v1/workspaces', { credentials: 'include' });
        const workspacePayload = await workspaceResponse.json();
        const lists = await Promise.all(workspacePayload.data.workspaces.map(async (workspace) => {
          const response = await fetch('/api/v1/workspaces/' + workspace.id + '/businesses', { credentials: 'include' });
          const payload = await response.json();
          return payload.data.businesses.filter((business) => business.isActive).map((business) => business.name);
        }));
        return lists.flat();
      })()`);
      if (!businessOptions.length) failures.push('Client business dropdown is empty');
      if (JSON.stringify([...businessOptions].sort()) !== JSON.stringify([...expectedBusinesses].sort())) failures.push('Client business dropdown does not include every active business across the user workspaces');
      await evaluate("document.querySelector('h1')?.click()");
      await evaluate(`document.querySelector('[aria-label="Workspace member to add"]')?.click()`);
      await waitFor("document.querySelectorAll('[role=option]').length > 0", 'eligible workspace member dropdown options');
      const memberOptions = await evaluate("[...document.querySelectorAll('[role=option]')].map((option) => option.innerText.trim())");
      if (!memberOptions.length) failures.push('Eligible workspace member dropdown is empty');
      checks.push('Client dropdown includes all workspaces and member picker loads eligible members');
    }
    if (path === '/transactions') {
      const hasAllocateAction = await evaluate("[...document.querySelectorAll('button')].some((button) => button.innerText.trim() === 'Allocate')");
      if (!hasAllocateAction) {
        const samplePaymentsVisible = await evaluate("document.body.innerText.includes('QX123ABC45') && document.body.innerText.includes('QX123ABC46')");
        if (!samplePaymentsVisible) failures.push('Sample imported payments are missing from the transaction register');
        else { checks.push('Sample imported payments are visible; no incoming balance remains unallocated'); }
      } else {
        await evaluate("[...document.querySelectorAll('button')].find((button) => button.innerText.trim() === 'Allocate')?.click()");
        await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Allocate M-Pesa Payment')", 'manual allocation dialog');
        const allocationAmount = await evaluate("Boolean(document.querySelector('#allocation-amount'))");
        if (!allocationAmount) failures.push('Manual allocation dialog is missing its amount field');
        await evaluate(`document.querySelector('[aria-label="Invoice to allocate payment to"]')?.click()`);
        await waitFor("document.querySelectorAll('[role=option]').length > 0", 'outstanding invoice dropdown options');
        const invoiceOptions = await evaluate("[...document.querySelectorAll('[role=option]')].map((option) => option.innerText.trim())");
        if (!invoiceOptions.length) failures.push('Manual allocation invoice dropdown is empty');
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await evaluate("[...document.querySelectorAll('[role=dialog] button')].find((button) => button.innerText.trim() === 'Cancel')?.click()");
        checks.push('Manual allocation dialog opens with available outstanding invoices');
      }
      const hasLinkAction = await evaluate("[...document.querySelectorAll('button')].some((button) => button.innerText.trim() === 'Link payment')");
      if (!hasLinkAction) failures.push('Imported reversal does not expose the Link payment action');
      else {
        await evaluate("[...document.querySelectorAll('button')].find((button) => button.innerText.trim() === 'Link payment')?.click()");
        await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Link Imported Reversal')", 'imported reversal linking dialog');
        const hasOriginalPaymentPicker = await evaluate("Boolean(document.querySelector('#reversal-original-payment'))");
        if (!hasOriginalPaymentPicker) failures.push('Imported reversal dialog is missing its original-payment picker');
        await evaluate(`document.querySelector('[aria-label="Original incoming payment"]')?.click()`);
        await waitFor("document.querySelectorAll('[role=option]').length > 0", 'original payment dropdown options');
        const originalPaymentOptions = await evaluate("[...document.querySelectorAll('[role=option]')].map((option) => option.innerText.trim())");
        if (!originalPaymentOptions.length) failures.push('Imported reversal original-payment dropdown is empty');
        await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
        await evaluate("[...document.querySelectorAll('[role=dialog] button')].find((button) => button.innerText.trim() === 'Cancel')?.click()");
        checks.push('Imported reversal picker lists original incoming payments');
      }
    }
    if (path === '/imports') {
      await evaluate(`document.querySelector('#import-payment-account')?.click()`);
      await waitFor("document.querySelectorAll('[role=option]').length > 0", 'M-Pesa payment account dropdown options');
      const paymentAccountOptions = await evaluate("[...document.querySelectorAll('[role=option]')].map((option) => option.innerText.trim())");
      if (!paymentAccountOptions.length) failures.push('M-Pesa payment account dropdown is empty');
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      checks.push('Import payment-account dropdown lists active accounts');
    }
    if (path === '/reconciliation') {
      await waitFor("Boolean(document.querySelector('h3') && [...document.querySelectorAll('h3')].some((heading) => heading.innerText.trim() === 'Match proposals'))", 'reconciliation proposal detail');
      const pendingAccepts = await evaluate("[...document.querySelectorAll('button')].filter((button) => button.innerText.trim() === 'Accept and allocate').length");
      const alreadyAccepted = await evaluate("document.body.innerText.includes('MANUALLY ACCEPTED')");
      if (pendingAccepts > 1) {
        await evaluate("[...document.querySelectorAll('button')].find((button) => button.innerText.trim() === 'Accept and allocate')?.click()");
        await new Promise((resolve) => setTimeout(resolve, 1200));
        await waitFor(`([...document.querySelectorAll('button')].filter((button) => button.innerText.trim() === 'Accept and allocate').length < ${pendingAccepts})`, 'exact-reference proposal allocation');
        const accepted = await evaluate("document.body.innerText.includes('MANUALLY ACCEPTED')");
        if (!accepted) failures.push('Accepted reconciliation proposal was not shown in its persisted state');
        checks.push('Accept an exact-reference proposal and create a real allocation');
      } else if (pendingAccepts === 1 && alreadyAccepted) {
        checks.push('One exact-reference proposal is allocated and another remains available for review');
      } else if (pendingAccepts === 0 && alreadyAccepted) {
        checks.push('Previously accepted reconciliation allocations remain visible');
      } else if (pendingAccepts === 1) {
        checks.push('Exact-reference proposal remains available for accountant approval');
      } else {
        failures.push('Reconciliation run has neither an actionable proposal nor an accepted allocation');
      }
    }
    if (path === '/invoices') {
      const invoiceRow = await evaluate("[...document.querySelectorAll('tr')].find((row) => row.innerText.includes('SAMPLE-INV-002')) ? true : false");
      if (invoiceRow) {
        await evaluate("[...document.querySelectorAll('tr')].find((row) => row.innerText.includes('SAMPLE-INV-002'))?.querySelector('button')?.click()");
        await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Payment allocation history')", 'invoice allocation history');
        await waitFor("[...document.querySelectorAll('[role=dialog] button')].some((button) => button.innerText.trim() === 'Reverse allocation')", 'allocation reversal action');
        checks.push('Invoice detail shows allocation history and reversal action');
        await evaluate("[...document.querySelectorAll('[role=dialog] button')].find((button) => button.innerText.trim() === 'Reverse allocation')?.click()");
        await waitFor("Boolean(document.querySelector('#allocation-reversal-amount') && document.querySelector('#allocation-reversal-reason'))", 'allocation reversal form');
        checks.push('Allocation reversal form exposes amount and audit reason');
        await evaluate("[...document.querySelectorAll('[role=dialog] form button')].find((button) => button.innerText.trim() === 'Cancel')?.click()");
        await evaluate("document.querySelector('[role=dialog] button[aria-label=\"Close dialog\"]')?.click()");
      } else failures.push('Sample partial-payment invoice is missing from the invoice register');
    }
  }

  await evaluate(`document.querySelector('button[aria-label=\"Open navigation menu\"]')?.click()`);
  await evaluate(`document.querySelector('a[href=\"/reports\"]')?.click()`);
  await waitFor("document.querySelector('h1')?.innerText.trim() === 'Reconciliation Reports'", 'mobile reports page for accessibility checks');
  const mobileA11y = await evaluate(`(() => {
    const unnamedButtons = [...document.querySelectorAll('button')].filter(el => !el.innerText.trim() && !el.getAttribute('aria-label') && !el.getAttribute('title')).length;
    const unlabeledInputs = [...document.querySelectorAll('input,select,textarea')].filter(el => !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !(el.labels && el.labels.length)).length;
    return { unnamedButtons, unlabeledInputs, skipLink: Boolean(document.querySelector('a[href="#main-content"]')) };
  })()`);
  if (mobileA11y.unnamedButtons) failures.push(`Reports mobile view has ${mobileA11y.unnamedButtons} buttons without an accessible name`);
  if (mobileA11y.unlabeledInputs) failures.push(`Reports mobile view has ${mobileA11y.unlabeledInputs} inputs without an associated label`);
  if (!mobileA11y.skipLink) failures.push('Skip-to-main-content link missing');
  checks.push('Mobile accessibility smoke: named buttons/inputs and skip link');
  console.log('PASS Mobile accessibility smoke');

  await send('Emulation.setDeviceMetricsOverride', { width: 1365, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate("document.querySelector('a[href=\"/reports\"]')?.click()");
  await waitFor("document.querySelector('h1')?.innerText.trim() === 'Reconciliation Reports'", 'desktop reports page');
  const desktop = await evaluate(`({ width: innerWidth, documentWidth: document.documentElement.scrollWidth, business: document.body.innerText.includes('Acacia Traders (Sample)'), report: document.body.innerText.includes('Outstanding Invoices Ledger') })`);
  if (desktop.documentWidth > desktop.width + 1) failures.push(`Desktop report page horizontal overflow (${desktop.documentWidth}px > ${desktop.width}px)`);
  if (!desktop.business) failures.push('Selected sample business was not visible in the desktop shell');
  if (!desktop.report) failures.push('Report catalogue was not rendered');
  checks.push('Desktop reports page and sample business context');

  console.log(`Browser smoke checks: ${checks.length} passed; ${failures.length} failed.`);
  for (const check of checks) console.log(`PASS ${check}`);
  for (const failure of failures) console.error(`FAIL ${failure}`);
  if (failures.length) process.exitCode = 1;
} finally {
  await send('Target.closeTarget', { targetId: target.id }).catch(() => {});
  socket.close();
  chromeProcess?.kill('SIGTERM');
}
