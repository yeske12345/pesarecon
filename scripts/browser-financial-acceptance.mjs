import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';

const api = process.env.UJUMU_DEMO_API ?? 'http://127.0.0.1:4000/api/v1';
const origin = new URL(api).origin;
const browserOrigin = process.env.UJUMU_E2E_ORIGIN ?? 'http://localhost:5173';
const mobileViewport = process.env.UJUMU_E2E_MOBILE === '1';
if (!['127.0.0.1', 'localhost'].includes(new URL(browserOrigin).hostname)) {
  throw new Error('Browser financial acceptance is restricted to a local frontend origin.');
}
if (process.env.NODE_ENV === 'production' || !['127.0.0.1', 'localhost'].includes(new URL(api).hostname)) {
  throw new Error('Browser financial acceptance is restricted to a local development API.');
}
const credentials = JSON.parse(await readFile('.demo-credentials.json', 'utf8'));
let apiCookie = '';
const scenario = randomUUID().slice(0, 8).toUpperCase();
const checks = [];
const failures = [];

function check(name, condition, detail = '') {
  if (!condition) throw new Error(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
  checks.push(name);
  console.log(`PASS ${name}`);
}

async function apiRequest(path, { method = 'GET', body, form, headers = {}, expectedStatus } = {}) {
  const requestHeaders = { 'sec-fetch-site': 'same-origin', ...headers };
  if (apiCookie) requestHeaders.cookie = apiCookie;
  if (method !== 'GET') requestHeaders.origin = origin;
  if (body !== undefined) requestHeaders['content-type'] = 'application/json';
  const response = await fetch(`${api}${path}`, {
    method,
    headers: requestHeaders,
    body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) apiCookie = setCookie.split(';', 1)[0];
  const raw = await response.text();
  let payload = {};
  try { payload = raw ? JSON.parse(raw) : {}; } catch { payload = { raw }; }
  if (expectedStatus !== undefined && response.status !== expectedStatus) {
    throw new Error(`${method} ${path}: expected HTTP ${expectedStatus}, received ${response.status}: ${payload?.error?.message ?? raw}`);
  }
  if (!response.ok) throw new Error(`${method} ${path}: HTTP ${response.status}: ${payload?.error?.message ?? raw}`);
  return payload.data ?? payload;
}

async function upload(path, filename, contents, field) {
  const form = new FormData();
  if (field) form.append(field.name, field.value);
  form.append('file', new Blob([contents], { type: 'text/csv' }), filename);
  return apiRequest(path, { method: 'POST', form });
}

console.log('Ujumu browser-driven synthetic financial acceptance');
console.log(`Scenario: ${scenario}`);

await apiRequest('/auth/login', {
  method: 'POST',
  body: { email: credentials.email, password: credentials.password },
  expectedStatus: 200,
});
const workspaces = await apiRequest('/workspaces');
const workspace = workspaces.workspaces?.find((item) => item.name === 'Ujumu Sample Workspace');
if (!workspace) throw new Error('Local synthetic demo workspace is missing. Run pnpm demo:seed first.');

const setup = await apiRequest(`/workspaces/${workspace.id}/businesses/setup`, {
  method: 'POST',
  body: {
    name: `Browser Acceptance ${scenario}`,
    businessType: 'Synthetic browser QA',
    registrationNumber: null,
    paymentAccount: {
      accountType: 'PAYBILL',
      accountIdentifier: `BQA-${scenario}`,
      displayName: 'Browser acceptance synthetic account',
    },
  },
});
const businessId = setup.business.id;
const accountId = setup.paymentAccount.id;
check('Creates a dedicated synthetic browser-test client', Boolean(businessId && accountId));

const invoiceCsv = [
  'Invoice Number,Customer Name,Amount Due,Issue Date,Due Date,Payment Reference,Description',
  `BQA-PART-${scenario},Browser Partial Customer,100.00,2026-11-01,2026-12-01,BQA-REF-PART-${scenario},Two incoming payments`,
  `BQA-SPLIT-A-${scenario},Browser Split Customer A,50.00,2026-11-01,2026-12-01,,First split invoice`,
  `BQA-SPLIT-B-${scenario},Browser Split Customer B,50.00,2026-11-01,2026-12-01,,Second split invoice`,
  `BQA-INV-OVER-${scenario},Browser Overpayment Customer,20.00,2026-11-01,2026-12-01,BQA-REF-OVER-${scenario},Overpayment review`,
].join('\n') + '\n';
const invoiceUpload = await upload(`/businesses/${businessId}/invoice-imports`, `browser-acceptance-invoices-${scenario}.csv`, invoiceCsv);
const invoiceBatchId = invoiceUpload.batch.id;
const invoiceMapping = await apiRequest(`/businesses/${businessId}/invoice-imports/${invoiceBatchId}/mapping`, {
  method: 'PUT',
  body: { mapping: { invoiceNumber: 0, customerName: 1, amountDue: 2, issueDate: 3, dueDate: 4, paymentReference: 5, description: 6 } },
});
check('Synthetic invoice import validates four invoices', invoiceMapping.batch.acceptedRows === 4 && invoiceMapping.batch.rejectedRows === 0);
await apiRequest(`/businesses/${businessId}/invoice-imports/${invoiceBatchId}/confirm`, {
  method: 'POST', body: {}, expectedStatus: 200,
});

const statementCsv = [
  'Receipt No.,Completion Time,Details,Paid In,Withdrawn,Other Party,Account',
  `BQA-PART-A-${scenario},20/11/2026 09:00:00,Customer payment,40.00,0.00,Browser Partial Customer,BQA-REF-PART-${scenario}`,
  `BQA-PART-B-${scenario},20/11/2026 09:10:00,Customer payment,60.00,0.00,Browser Partial Customer,BQA-REF-PART-${scenario}`,
  `BQA-SPLIT-${scenario},20/11/2026 09:20:00,Customer payment,100.00,0.00,Independent Browser Payer,`,
  `BQA-OVER-${scenario},20/11/2026 09:30:00,Customer payment,30.00,0.00,Browser Overpayment Customer,BQA-REF-OVER-${scenario}`,
  `BQA-REV-${scenario},20/11/2026 10:00:00,Reversal,0.00,40.00,Safaricom,BQA-REF-REV-${scenario}`,
].join('\n') + '\n';
const statementUpload = await upload(
  `/businesses/${businessId}/imports`,
  `browser-acceptance-mpesa-${scenario}.csv`,
  statementCsv,
  { name: 'paymentAccountId', value: accountId },
);
const statementBatchId = statementUpload.batch.id;
const statementMapping = await apiRequest(`/businesses/${businessId}/imports/${statementBatchId}/mapping`, {
  method: 'PUT',
  body: { mapping: { receiptCode: 0, transactionAt: 1, details: 2, paidIn: 3, withdrawn: 4, payerName: 5, accountReference: 6 } },
});
check('Synthetic M-Pesa import validates four credits and one debit reversal', statementMapping.batch.acceptedRows === 5 && statementMapping.batch.rejectedRows === 0);
await apiRequest(`/businesses/${businessId}/imports/${statementBatchId}/confirm`, {
  method: 'POST', body: {}, expectedStatus: 200,
});

const runResult = await apiRequest(`/businesses/${businessId}/reconciliation-runs`, {
  method: 'POST',
  headers: { 'idempotency-key': `browser-acceptance-run-${scenario}` },
  body: {},
  expectedStatus: 201,
});
const runId = runResult.run.id;
const runDetail = await apiRequest(`/businesses/${businessId}/reconciliation-runs/${runId}`);
const txResponse = await apiRequest(`/businesses/${businessId}/transactions?page=1&pageSize=100`);
const txFor = (receipt) => txResponse.items.find((item) => item.receiptCode === receipt);
const partA = txFor(`BQA-PART-A-${scenario}`);
const partB = txFor(`BQA-PART-B-${scenario}`);
const splitPayment = txFor(`BQA-SPLIT-${scenario}`);
const overPayment = txFor(`BQA-OVER-${scenario}`);
const importedReversal = txFor(`BQA-REV-${scenario}`);
const proposalFor = (transactionId) => runDetail.proposals.find((proposal) => proposal.transactionId === transactionId);
const proposals = {
  partA: proposalFor(partA?.id),
  partB: proposalFor(partB?.id),
  over: proposalFor(overPayment?.id),
};

if (!partA || !partB || !splitPayment || !overPayment || !importedReversal) {
  throw new Error('Synthetic statement import did not produce all five expected ledger transactions.');
}
check('Creates a reconciliation run with two partial-payment proposals and one overpayment proposal',
  proposals.partA?.status === 'SUGGESTED' &&
  proposals.partB?.status === 'SUGGESTED' &&
  proposals.over?.status === 'SUGGESTED');

const invoiceNumber = {
  part: `BQA-PART-${scenario}`,
  splitA: `BQA-SPLIT-A-${scenario}`,
  splitB: `BQA-SPLIT-B-${scenario}`,
  over: `BQA-INV-OVER-${scenario}`,
};
const businessName = setup.business.name;
let chromeProcess = null;
let socket = null;
let targetId = null;

try {
  try { await fetch('http://127.0.0.1:9222/json/version'); } catch {
    chromeProcess = spawn(process.env.CHROME_BIN ?? '/usr/bin/google-chrome', [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=9222',
      `--user-data-dir=/tmp/ujumu-browser-financial-${process.pid}`, 'about:blank',
    ], { stdio: 'ignore' });
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      try {
        const response = await fetch('http://127.0.0.1:9222/json/version');
        if (response.ok) { ready = true; break; }
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (!ready) throw new Error('Could not start headless Chrome. Set CHROME_BIN to a Chrome/Chromium executable.');
  }

  const targetResponse = await fetch(`http://127.0.0.1:9222/json/new?${browserOrigin}/login`, { method: 'PUT' });
  if (!targetResponse.ok) throw new Error(`Chrome target creation failed: ${targetResponse.status}`);
  const target = await targetResponse.json();
  targetId = target.id;
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });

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
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const value = await evaluate(expression);
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    const excerpt = await evaluate('document.body.innerText.slice(-2200)').catch(() => '');
    throw new Error(`Timed out waiting for ${description}. Page: ${excerpt}`);
  }

  async function setValue(selector, value) {
    const result = await evaluate(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      if (!element) return false;
      const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
      if (!setter) return false;
      setter.call(element, ${JSON.stringify(value)});
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    if (!result) throw new Error(`Could not set browser field ${selector}`);
  }

  async function chooseOption(label, text) {
    const opened = await evaluate(`(() => { const item = document.querySelector(${JSON.stringify(`[aria-label="${label}"]`)}); item?.click(); return Boolean(item); })()`);
    if (!opened) throw new Error(`Missing select control: ${label}`);
    await waitFor(`[...document.querySelectorAll('[role="option"]')].some(option => option.innerText.includes(${JSON.stringify(text)}))`, `option ${text}`);
    const clicked = await evaluate(`(() => { const option = [...document.querySelectorAll('[role="option"]')].find(item => item.innerText.includes(${JSON.stringify(text)})); option?.click(); return Boolean(option); })()`);
    if (!clicked) throw new Error(`Could not select option: ${text}`);
  }

  async function clickDialogButton(label) {
    const clicked = await evaluate(`(() => { const dialog = document.querySelector('[role="dialog"]'); const button = [...(dialog?.querySelectorAll('button') ?? [])].find(item => item.innerText.trim() === ${JSON.stringify(label)}); button?.click(); return Boolean(button); })()`);
    if (!clicked) throw new Error(`Dialog button not found: ${label}`);
  }

  async function clickRowButton(text, label) {
    const clicked = await evaluate(`(() => {
      const row = [...document.querySelectorAll('tr')].find(item => item.innerText.includes(${JSON.stringify(text)}));
      const button = [...(row?.querySelectorAll('button') ?? [])].find(item => item.innerText.trim() === ${JSON.stringify(label)});
      button?.click();
      return Boolean(button);
    })()`);
    if (!clicked) throw new Error(`Could not find ${label} in the row for ${text}`);
  }

  async function clickNearestButton(text, label) {
    const clicked = await evaluate(`(() => {
      const leaf = [...document.querySelectorAll('*')].find(item => item.children.length === 0 && item.textContent.trim() === ${JSON.stringify(text)});
      let parent = leaf;
      while (parent && parent !== document.body) {
        const button = [...parent.querySelectorAll('button')].find(item => item.innerText.trim() === ${JSON.stringify(label)});
        if (button) { const details={clicked:true,disabled:button.disabled}; button.click(); return details; }
        parent = parent.parentElement;
      }
      return {clicked:false,leafText:leaf?.textContent};
    })()`);
    console.log(`Browser action ${label} for ${text}:`, JSON.stringify(clicked));
    if (!clicked?.clicked) throw new Error(`Could not find ${label} next to ${text}`);
  }

  async function navigate(path, heading) {
    const clicked = await evaluate(`(() => { const link = [...document.querySelectorAll('a[href]')].find(item => item.getAttribute('href') === ${JSON.stringify(path)}); link?.click(); return Boolean(link); })()`);
    if (!clicked) throw new Error(`Navigation link missing: ${path}`);
    await waitFor(`location.pathname === ${JSON.stringify(path)} && document.querySelector('h1')?.innerText.trim() === ${JSON.stringify(heading)}`, `page ${heading}`);
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: mobileViewport ? 390 : 1365,
    height: mobileViewport ? 844 : 900,
    deviceScaleFactor: 1,
    mobile: mobileViewport,
  });
  await send('Page.navigate', { url: `${browserOrigin}/login` });
  await waitFor("Boolean(document.querySelector('#login-email') && document.querySelector('#login-password')) || location.pathname === '/dashboard'", 'login form');
  if (await evaluate("location.pathname !== '/dashboard'")) {
    await setValue('#login-email', credentials.email);
    await setValue('#login-password', credentials.password);
    await evaluate("document.querySelector('form')?.requestSubmit()");
  }
  await waitFor("location.pathname === '/dashboard' && document.querySelector('h1')?.innerText.includes('Reconciliation Dashboard')", 'authenticated dashboard');
  check('Browser login and authenticated dashboard render', true);

  await chooseOption('Select active client business', businessName);
  await waitFor(`document.body.innerText.includes(${JSON.stringify(businessName)})`, 'selected synthetic client business');
  check('Business switcher selects the fresh synthetic client', true);

  await navigate('/reconciliation', 'Reconciliation Workspace');
  await waitFor(`document.body.innerText.includes(${JSON.stringify(`BQA-PART-A-${scenario}`)}) && document.body.innerText.includes(${JSON.stringify(`BQA-PART-B-${scenario}`)}) && document.body.innerText.includes(${JSON.stringify(`BQA-OVER-${scenario}`)})`, 'new synthetic reconciliation proposals');

  await clickNearestButton(`BQA-PART-A-${scenario}`, 'Accept and allocate');
  await waitFor(`!(() => { const leaf=[...document.querySelectorAll('*')].find(item=>item.children.length===0&&item.textContent.trim()===${JSON.stringify(`BQA-PART-A-${scenario}`)}); const card=leaf?.closest('div.rounded-lg.border'); return Boolean(card&&[...card.querySelectorAll('button')].some(button=>button.innerText.trim()==='Accept and allocate')); })()`, 'first partial-payment proposal accepted');
  await clickNearestButton(`BQA-PART-B-${scenario}`, 'Accept and allocate');
  await waitFor(`!(() => { const leaf=[...document.querySelectorAll('*')].find(item=>item.children.length===0&&item.textContent.trim()===${JSON.stringify(`BQA-PART-B-${scenario}`)}); const card=leaf?.closest('div.rounded-lg.border'); return Boolean(card&&[...card.querySelectorAll('button')].some(button=>button.innerText.trim()==='Accept and allocate')); })()`, 'second partial-payment proposal accepted');
  check('Browser accepts both partial payments against one invoice', true);

  await clickNearestButton(`BQA-OVER-${scenario}`, 'Accept and allocate');
  await waitFor(`!(() => { const leaf=[...document.querySelectorAll('*')].find(item=>item.children.length===0&&item.textContent.trim()===${JSON.stringify(`BQA-OVER-${scenario}`)}); const card=leaf?.closest('div.rounded-lg.border'); return Boolean(card&&[...card.querySelectorAll('button')].some(button=>button.innerText.trim()==='Accept and allocate')); })()`, 'overpayment proposal accepted');
  check('Browser accepts only the invoice balance from an overpayment', true);

  await navigate('/transactions', 'M-Pesa Transactions');
  await setValue('[aria-label="Search transactions by receipt, payer, or reference"]', `BQA-SPLIT-${scenario}`);
  await waitFor(`[...document.querySelectorAll('tr')].some(row=>row.innerText.includes(${JSON.stringify(`BQA-SPLIT-${scenario}`)}))`, 'split-payment transaction');
  await clickRowButton(`BQA-SPLIT-${scenario}`, 'Allocate');
  await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Allocate M-Pesa Payment')", 'manual allocation dialog');
  await chooseOption('Invoice to allocate payment to', invoiceNumber.splitA);
  await setValue('#allocation-amount', '50.00');
  await clickDialogButton('Allocate payment');
  await waitFor("!document.querySelector('[role=dialog]')", 'first split allocation saved');
  await waitFor(`[...document.querySelectorAll('tr')].some(row=>row.innerText.includes(${JSON.stringify(`BQA-SPLIT-${scenario}`)}))`, 'split payment remains available');
  await clickRowButton(`BQA-SPLIT-${scenario}`, 'Allocate');
  await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Allocate M-Pesa Payment')", 'second manual allocation dialog');
  await chooseOption('Invoice to allocate payment to', invoiceNumber.splitB);
  await setValue('#allocation-amount', '50.00');
  await clickDialogButton('Allocate payment');
  await waitFor("!document.querySelector('[role=dialog]')", 'second split allocation saved');
  check('Browser splits one incoming payment across two invoices', true);

  await navigate('/exceptions', 'Exceptions Inbox');
  await chooseOption('Filter exceptions by type', 'OVERPAYMENT');
  await waitFor("document.querySelectorAll('tbody tr').length > 0", 'overpayment exception');
  const note = 'Reviewed in the browser acceptance journey; excess remains unallocated pending payer instructions.';
  const resolved = await evaluate(`(() => { const row = document.querySelector('tbody tr'); if(!row)return false; const input=row.querySelector('input[aria-label^="Resolution note for "]'); if(!input)return false; const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; setter.call(input,${JSON.stringify(note)}); input.dispatchEvent(new Event('input',{bubbles:true})); input.dispatchEvent(new Event('change',{bubbles:true})); [...row.querySelectorAll('button')].find(button=>button.innerText.trim()==='Resolve')?.click(); return true; })()`);
  if (!resolved) throw new Error('Overpayment resolution control was not available.');
  await waitFor("document.querySelector('tbody tr')?.innerText.includes('RESOLVED')", 'overpayment exception resolved');
  check('Browser resolves the overpayment exception with an audit note', true);

  await navigate('/transactions', 'M-Pesa Transactions');
  await setValue('[aria-label="Search transactions by receipt, payer, or reference"]', `BQA-REV-${scenario}`);
  await waitFor(`[...document.querySelectorAll('tr')].some(row=>row.innerText.includes(${JSON.stringify(`BQA-REV-${scenario}`)}))`, 'imported reversal transaction');
  await clickRowButton(`BQA-REV-${scenario}`, 'Link payment');
  await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Link Imported Reversal')", 'reversal linking dialog');
  await chooseOption('Original incoming payment', `BQA-PART-A-${scenario}`);
  await clickDialogButton('Link reversal');
  await waitFor("!document.querySelector('[role=dialog]')", 'imported reversal linked');
  await setValue('[aria-label="Search transactions by receipt, payer, or reference"]', `BQA-REV-${scenario}`);
  await waitFor("document.querySelector('tbody tr')?.innerText.includes('Linked')", 'linked reversal badge');
  check('Browser links imported reversal to the original incoming payment', true);

  await navigate('/invoices', 'Invoices & Expected Payments');
  await setValue('[aria-label="Search invoices by number or customer"]', invoiceNumber.part);
  await waitFor(`[...document.querySelectorAll('tr')].some(row=>row.innerText.includes(${JSON.stringify(invoiceNumber.part)}))`, 'partially paid invoice row');
  await clickRowButton(invoiceNumber.part, 'View');
  await waitFor(`document.querySelector('[role=dialog]')?.innerText.includes(${JSON.stringify(invoiceNumber.part)}) && document.querySelector('[role=dialog]')?.innerText.includes('Payment allocation history')`, 'invoice allocation history');
  await clickNearestButton(`BQA-PART-A-${scenario}`, 'Reverse allocation');
  await waitFor("Boolean(document.querySelector('#allocation-reversal-amount') && document.querySelector('#allocation-reversal-reason'))", 'allocation reversal form');
  await setValue('#allocation-reversal-reason', 'Imported M-Pesa reversal confirmed against the original receipt in browser acceptance.');
  await clickDialogButton('Confirm reversal');
  await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Imported M-Pesa reversal confirmed against the original receipt')", 'allocation reversal recorded');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  check('Browser reverses the partial allocation with an audit reason', true);

  await navigate('/exceptions', 'Exceptions Inbox');
  await chooseOption('Filter exceptions by type', 'REVERSAL REVIEW');
  await waitFor("document.querySelectorAll('tbody tr').length > 0", 'reversal review exception');
  const reversalResolved = await evaluate(`(() => { const row = document.querySelector('tbody tr'); if(!row)return false; const input=row.querySelector('input[aria-label^="Resolution note for "]'); if(!input)return false; const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; setter.call(input,'Original receipt matched; corresponding invoice allocation reversed and reviewed.'); input.dispatchEvent(new Event('input',{bubbles:true})); input.dispatchEvent(new Event('change',{bubbles:true})); [...row.querySelectorAll('button')].find(button=>button.innerText.trim()==='Resolve')?.click(); return true; })()`);
  if (!reversalResolved) throw new Error('Reversal review resolution control was not available.');
  await waitFor("document.querySelector('tbody tr')?.innerText.includes('RESOLVED')", 'reversal review resolved');
  check('Browser resolves the reversal review after the allocation reversal', true);
} finally {
  if (socket) {
    try { await send('Target.closeTarget', { targetId }); } catch {}
    socket.close();
  }
  chromeProcess?.kill('SIGTERM');
}

const finalInvoicesResponse = await apiRequest(`/businesses/${businessId}/invoices`);
const byNumber = (number) => finalInvoicesResponse.invoices.find((invoice) => invoice.invoiceNumber === number);
const finalPart = byNumber(invoiceNumber.part);
const finalSplitA = byNumber(invoiceNumber.splitA);
const finalSplitB = byNumber(invoiceNumber.splitB);
const finalOver = byNumber(invoiceNumber.over);
const finalPartDetail = finalPart ? await apiRequest(`/businesses/${businessId}/invoices/${finalPart.id}`) : null;
check('API confirms partial-payment invoice balance after browser reversal', finalPart?.paidMinor === '6000' && finalPart?.outstandingMinor === '4000');
check('API confirms both split invoices are fully paid', finalSplitA?.paidMinor === '5000' && finalSplitB?.paidMinor === '5000');
check('API confirms capped overpayment allocation and preserved excess', finalOver?.paidMinor === '2000');

const finalTransactions = await apiRequest(`/businesses/${businessId}/transactions?page=1&pageSize=100`);
const finalReversal = finalTransactions.items.find((item) => item.receiptCode === `BQA-REV-${scenario}`);
const finalPartA = finalTransactions.items.find((item) => item.receiptCode === `BQA-PART-A-${scenario}`);
check('API confirms imported reversal is linked to the original payment', Boolean(finalReversal?.reversalOfTransactionId && finalReversal.reversalOfTransactionId === finalPartA?.id));
const overExceptions = await apiRequest(`/businesses/${businessId}/exceptions?type=OVERPAYMENT&status=RESOLVED`);
const reversalExceptions = await apiRequest(`/businesses/${businessId}/exceptions?type=REVERSAL_REVIEW&status=RESOLVED`);
check('API confirms both financial exception types are resolved', overExceptions.exceptions.length === 1 && reversalExceptions.exceptions.length === 1);
check('API confirms reversal reduced the first payment allocation without rewriting history',
  Boolean(finalPartDetail?.invoice.paymentHistory?.some((item) => item.receiptCode === `BQA-PART-A-${scenario}` && item.reversals.length === 1)));

console.log(`\nBROWSER FINANCIAL ACCEPTANCE PASSED: ${checks.length} checks.`);
console.log(`Synthetic business: ${businessName}`);
console.log('The isolated synthetic business is retained in the local database for inspection.');
