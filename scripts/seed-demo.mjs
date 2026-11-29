import { randomBytes, randomUUID } from 'node:crypto';
import { readFile, writeFile, chmod } from 'node:fs/promises';
import { resolve } from 'node:path';

const api = process.env.UJUMU_DEMO_API ?? 'http://127.0.0.1:4000/api/v1';
const origin = process.env.UJUMU_DEMO_ORIGIN ?? new URL(api).origin;
const credentialsPath = resolve('.demo-credentials.json');
const email = process.env.DEMO_EMAIL ?? 'demo@ujumu.local';

if (process.env.NODE_ENV === 'production' || !['127.0.0.1', 'localhost'].includes(new URL(api).hostname)) {
  throw new Error('Demo seeding is restricted to a local development API.');
}

let credentials;
try {
  credentials = JSON.parse(await readFile(credentialsPath, 'utf8'));
} catch {
  credentials = { email, password: randomBytes(24).toString('base64url') };
  await writeFile(credentialsPath, `${JSON.stringify(credentials, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  await chmod(credentialsPath, 0o600);
}
if (credentials.email !== email) throw new Error('DEMO_EMAIL differs from the saved local demo account. Keep the original email or remove the local credentials file and use a new email.');

let cookie = '';
async function request(path, { method = 'GET', body, form, headers = {} } = {}) {
  const requestHeaders = { 'sec-fetch-site': 'same-origin', ...headers };
  if (cookie) requestHeaders.cookie = cookie;
  if (method !== 'GET') requestHeaders.origin = origin;
  if (body !== undefined) requestHeaders['content-type'] = 'application/json';
  const response = await fetch(`${api}${path}`, {
    method,
    headers: requestHeaders,
    body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';', 1)[0];
  const text = await response.text();
  let payload;
  try { payload = text ? JSON.parse(text) : {}; } catch { payload = { raw: text }; }
  if (!response.ok) {
    const message = payload?.error?.message ?? `HTTP ${response.status}`;
    const error = new Error(`${method} ${path}: ${message}`);
    error.status = response.status;
    throw error;
  }
  return payload.data ?? payload;
}

async function authenticate() {
  try {
    await request('/auth/register', { method: 'POST', body: { email: credentials.email, password: credentials.password, fullName: 'Ujumu Demo Accountant' } });
    console.log('Created the local demo accountant.');
  } catch (error) {
    if (error.status !== 409) throw error;
    await request('/auth/login', { method: 'POST', body: { email: credentials.email, password: credentials.password } });
    console.log('Signed in to the existing local demo accountant.');
  }
}

async function ensureWorkspace() {
  const result = await request('/workspaces');
  const existing = result.workspaces?.find((workspace) => workspace.name === 'Ujumu Sample Workspace');
  if (existing) return existing.id;
  const created = await request('/workspaces', { method: 'POST', body: { name: 'Ujumu Sample Workspace' } });
  return created.workspace.id;
}

async function ensureBusiness(workspaceId, name, businessType, accountType, accountIdentifier, displayName) {
  const directory = await request(`/workspaces/${workspaceId}/businesses`);
  const existing = directory.businesses?.find((business) => business.name === name);
  if (existing) return existing.id;
  const created = await request(`/workspaces/${workspaceId}/businesses/setup`, {
    method: 'POST',
    body: {
      name,
      businessType,
      registrationNumber: null,
      paymentAccount: { accountType, accountIdentifier, displayName },
    },
  });
  return created.business.id;
}

async function uploadFile(path, filename, contents, extraField) {
  const form = new FormData();
  if (extraField) form.append(extraField.name, extraField.value);
  form.append('file', new Blob([contents], { type: 'text/csv' }), filename);
  return request(path, { method: 'POST', form });
}

async function seedMpesa(businessId, accountId) {
  const imports = await request(`/businesses/${businessId}/imports`);
  let batch = imports.imports?.find((item) => item.originalFilename === 'sample-mpesa-statement.csv');
  if (batch && ['COMPLETED', 'COMPLETED_WITH_ERRORS', 'CONFIRMED'].includes(batch.status)) return;
  if (!batch) {
    const csv = await readFile(resolve('apps/web/public/sample-mpesa-statement.csv'));
    const uploaded = await uploadFile(`/businesses/${businessId}/imports`, 'sample-mpesa-statement.csv', csv, { name: 'paymentAccountId', value: accountId });
    batch = uploaded.batch;
  }
  if (batch.status === 'UPLOADED') {
    await request(`/businesses/${businessId}/imports/${batch.id}/mapping`, {
      method: 'PUT',
      body: { mapping: { receiptCode: 0, transactionAt: 1, details: 2, paidIn: 3, withdrawn: 4, payerName: 7, accountReference: 9 } },
    });
  }
  if (batch.status !== 'CONFIRMED') {
    await request(`/businesses/${businessId}/imports/${batch.id}/confirm`, { method: 'POST', body: {} });
  }
}

async function seedPartialAllocation(businessId) {
  const [transactions, invoices] = await Promise.all([
    request(`/businesses/${businessId}/transactions?page=1&pageSize=100`),
    request(`/businesses/${businessId}/invoices`),
  ]);
  const invoiceDetails = await Promise.all((invoices.invoices ?? []).map((invoice) =>
    request(`/businesses/${businessId}/invoices/${invoice.id}`),
  ));
  if (invoiceDetails.some((detail) => detail.invoice.paymentHistory?.length)) return;

  for (const invoice of invoices.invoices ?? []) {
    if (!invoice.paymentReference || BigInt(invoice.outstandingMinor) <= 0n) continue;
    const transaction = (transactions.items ?? []).find((item) =>
      item.transactionType === 'PAYMENT' && item.direction === 'CREDIT' &&
      item.reference === invoice.paymentReference && BigInt(item.unallocatedMinor) > 0n,
    );
    if (!transaction) continue;
    const amountMinor = [5000n, BigInt(transaction.unallocatedMinor), BigInt(invoice.outstandingMinor)].reduce((smallest, value) => value < smallest ? value : smallest);
    if (amountMinor <= 0n) continue;
    await request(`/businesses/${businessId}/transactions/${transaction.id}/allocations`, {
      method: 'POST',
      headers: { 'idempotency-key': `demo-seed-allocation-${randomUUID()}` },
      body: { invoiceId: invoice.id, amountMinor: amountMinor.toString() },
    });
    console.log('Created one synthetic partial payment allocation.');
    return;
  }
}

async function seedInvoices(businessId, filename, csv) {
  const imports = await request(`/businesses/${businessId}/invoice-imports`);
  let batch = imports.imports?.find((item) => item.originalFilename === filename);
  if (batch && ['COMPLETED', 'COMPLETED_WITH_ERRORS', 'CONFIRMED'].includes(batch.status)) return;
  if (!batch) {
    const uploaded = await uploadFile(`/businesses/${businessId}/invoice-imports`, filename, csv);
    batch = uploaded.batch;
  }
  if (batch.status === 'UPLOADED') {
    await request(`/businesses/${businessId}/invoice-imports/${batch.id}/mapping`, {
      method: 'PUT',
      body: { mapping: { invoiceNumber: 0, customerName: 1, amountDue: 2, issueDate: 3, dueDate: 4, paymentReference: 5, description: 6 } },
    });
  }
  if (batch.status !== 'CONFIRMED') {
    await request(`/businesses/${businessId}/invoice-imports/${batch.id}/confirm`, { method: 'POST', body: {} });
  }
}

await authenticate();
const workspaceId = await ensureWorkspace();
const firstBusinessId = await ensureBusiness(workspaceId, 'Acacia Traders (Sample)', 'Retail', 'PAYBILL', '600100', 'Acacia Sample Paybill');
const secondBusinessId = await ensureBusiness(workspaceId, 'Jirani Services (Sample)', 'Professional Services', 'TILL', '512345', 'Jirani Sample Till');
const accounts = await request(`/businesses/${firstBusinessId}/payment-accounts`);
const accountId = accounts.paymentAccounts?.[0]?.id;
if (!accountId) throw new Error('The sample Paybill account could not be loaded.');

await seedMpesa(firstBusinessId, accountId);
const invoiceCsv = await readFile(resolve('apps/web/public/sample-invoices.csv'), 'utf8');
await seedInvoices(firstBusinessId, 'sample-invoices.csv', invoiceCsv);
const secondInvoiceCsv = invoiceCsv
  .replaceAll('SAMPLE-INV-', 'JIRANI-INV-')
  .replaceAll('Sample Customer', 'Jirani Sample Client')
  .replaceAll('ORDER-', 'JIRANI-ORDER-');
await seedInvoices(secondBusinessId, 'sample-jirani-invoices.csv', secondInvoiceCsv);
await seedPartialAllocation(firstBusinessId);

const demoRunKey = 'demo-seed-reconciliation-v2';
const existingRuns = await request(`/businesses/${firstBusinessId}/reconciliation-runs`);
if (!existingRuns.runs?.some((run) => run.idempotencyKey === demoRunKey)) {
  await request(`/businesses/${firstBusinessId}/reconciliation-runs`, {
    method: 'POST',
    headers: { 'idempotency-key': demoRunKey },
    body: {},
  });
  console.log('Created the current reconciliation snapshot after sample allocations.');
}

console.log('\nUjumu sample workspace is ready.');
console.log(`Workspace: Ujumu Sample Workspace`);
console.log(`Businesses: Acacia Traders (Sample), Jirani Services (Sample)`);
console.log(`Login email: ${credentials.email}`);
console.log('Synthetic imports are clearly named and contain no real customer contact details.');
console.log('Login details are stored in .demo-credentials.json (mode 0600, git-ignored).');
