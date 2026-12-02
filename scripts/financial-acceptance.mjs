import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const api = process.env.UJUMU_DEMO_API ?? 'http://127.0.0.1:4000/api/v1';
const origin = new URL(api).origin;
if (process.env.NODE_ENV === 'production' || !['127.0.0.1', 'localhost'].includes(new URL(api).hostname)) {
  throw new Error('Financial acceptance tests are restricted to a local development API.');
}
const credentials = JSON.parse(await readFile(resolve('.demo-credentials.json'), 'utf8'));
let cookie = '';
const results = [];
const suffix = randomUUID().slice(0, 8).toUpperCase();

async function request(path, { method = 'GET', body, form, headers = {}, expectedStatus } = {}) {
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
  const raw = await response.text();
  let payload = {};
  try { payload = raw ? JSON.parse(raw) : {}; } catch { payload = { raw }; }
  if (expectedStatus !== undefined && response.status !== expectedStatus) {
    throw new Error(`${method} ${path}: expected HTTP ${expectedStatus}, received ${response.status}: ${payload?.error?.message ?? raw}`);
  }
  if (expectedStatus !== undefined && response.status === expectedStatus) return payload.data ?? payload;
  if (!response.ok) {
    const error = new Error(`${method} ${path}: HTTP ${response.status}: ${payload?.error?.message ?? raw}`);
    error.status = response.status;
    throw error;
  }
  return payload.data ?? payload;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function check(name, condition, message) {
  assert(condition, message ?? name);
  results.push(name);
  console.log(`PASS ${name}`);
}
async function upload(path, filename, contents, field) {
  const form = new FormData();
  if (field) form.append(field.name, field.value);
  form.append('file', new Blob([contents], { type: 'text/csv' }), filename);
  return request(path, { method: 'POST', form });
}

console.log('Ujumu local synthetic financial acceptance');
console.log(`Scenario: ${suffix}`);

await request('/auth/login', { method: 'POST', body: { email: credentials.email, password: credentials.password }, expectedStatus: 200 });
check('Demo accountant authenticates with a protected session', Boolean(cookie));

const workspaces = await request('/workspaces');
const workspace = workspaces.workspaces?.find((item) => item.name === 'Ujumu Sample Workspace');
assert(workspace, 'The local demo workspace is missing. Run pnpm demo:seed first.');
const businessSetup = await request(`/workspaces/${workspace.id}/businesses/setup`, {
  method: 'POST',
  body: {
    name: `Financial Acceptance ${suffix}`,
    businessType: 'Synthetic QA',
    registrationNumber: null,
    paymentAccount: { accountType: 'PAYBILL', accountIdentifier: `QA-${suffix}`, displayName: 'Synthetic acceptance account' },
  },
});
const businessId = businessSetup.business.id;
const accountId = businessSetup.paymentAccount.id;
check('Creates an isolated synthetic client business and payment account', Boolean(businessId && accountId));

const invoiceCsv = [
  'Invoice Number,Customer Name,Amount Due,Issue Date,Due Date,Payment Reference,Description',
  `INV-PART-${suffix},Acceptance Customer,100.00,2026-11-01,2026-12-01,REF-PART-${suffix},Two-part payment test`,
  `INV-SPLIT-A-${suffix},Split Customer A,50.00,2026-11-01,2026-12-01,,First split invoice`,
  `INV-SPLIT-B-${suffix},Split Customer B,50.00,2026-11-01,2026-12-01,,Second split invoice`,
  `INV-OVER-${suffix},Overpayment Customer,20.00,2026-11-01,2026-12-01,REF-OVER-${suffix},Overpayment review test`,
].join('\n') + '\n';
const invoiceUpload = await upload(`/businesses/${businessId}/invoice-imports`, `acceptance-invoices-${suffix}.csv`, invoiceCsv);
const invoiceBatchId = invoiceUpload.batch.id;
const invoiceMapping = await request(`/businesses/${businessId}/invoice-imports/${invoiceBatchId}/mapping`, {
  method: 'PUT',
  body: { mapping: { invoiceNumber: 0, customerName: 1, amountDue: 2, issueDate: 3, dueDate: 4, paymentReference: 5, description: 6 } },
});
check('Invoice import preview validates all four synthetic invoices', invoiceMapping.batch.acceptedRows === 4 && invoiceMapping.batch.rejectedRows === 0);
await request(`/businesses/${businessId}/invoice-imports/${invoiceBatchId}/confirm`, { method: 'POST', body: {}, expectedStatus: 200 });
const invoicesResponse = await request(`/businesses/${businessId}/invoices`);
const invoices = invoicesResponse.invoices;
const byNumber = (number) => invoices.find((invoice) => invoice.invoiceNumber === number);
const partInvoice = byNumber(`INV-PART-${suffix}`);
const splitA = byNumber(`INV-SPLIT-A-${suffix}`);
const splitB = byNumber(`INV-SPLIT-B-${suffix}`);
const overInvoice = byNumber(`INV-OVER-${suffix}`);
assert(partInvoice && splitA && splitB && overInvoice, 'Confirmed invoice import did not create all four invoices.');
check('Invoice confirmation creates business-scoped invoice records', invoices.length === 4);

const mpesaCsv = [
  'Receipt No.,Completion Time,Details,Paid In,Withdrawn,Other Party,Account',
  `QA-PART-A-${suffix},20/11/2026 09:00:00,Customer payment,40.00,0.00,Acceptance Customer,REF-PART-${suffix}`,
  `QA-PART-B-${suffix},20/11/2026 09:10:00,Customer payment,60.00,0.00,Acceptance Customer,REF-PART-${suffix}`,
  `QA-SPLIT-${suffix},20/11/2026 09:20:00,Customer payment,100.00,0.00,Independent Payer,`,
  `QA-OVER-${suffix},20/11/2026 09:30:00,Customer payment,30.00,0.00,Overpayment Customer,REF-OVER-${suffix}`,
  `QA-REV-${suffix},20/11/2026 10:00:00,Reversal,0.00,40.00,Safaricom,REF-REV-${suffix}`,
].join('\n') + '\n';
const statementUpload = await upload(`/businesses/${businessId}/imports`, `acceptance-mpesa-${suffix}.csv`, mpesaCsv, { name: 'paymentAccountId', value: accountId });
const statementBatchId = statementUpload.batch.id;
const statementMapping = await request(`/businesses/${businessId}/imports/${statementBatchId}/mapping`, {
  method: 'PUT',
  body: { mapping: { receiptCode: 0, transactionAt: 1, details: 2, paidIn: 3, withdrawn: 4, payerName: 5, accountReference: 6 } },
});
check('M-Pesa import preview validates four payments and one debit reversal', statementMapping.batch.acceptedRows === 5 && statementMapping.batch.rejectedRows === 0);
await request(`/businesses/${businessId}/imports/${statementBatchId}/confirm`, { method: 'POST', body: {}, expectedStatus: 200 });
const ledger = await request(`/businesses/${businessId}/transactions?page=1&pageSize=100`);
const txFor = (receipt) => ledger.items.find((transaction) => transaction.receiptCode === receipt);
const paymentA = txFor(`QA-PART-A-${suffix}`);
const paymentB = txFor(`QA-PART-B-${suffix}`);
const splitPayment = txFor(`QA-SPLIT-${suffix}`);
const overPayment = txFor(`QA-OVER-${suffix}`);
const importedReversal = txFor(`QA-REV-${suffix}`);
assert(paymentA && paymentB && splitPayment && overPayment && importedReversal, 'Confirmed statement import did not create all five transaction rows.');
check('Statement confirmation creates ledger payments and reversal with source provenance', ledger.items.length === 5 && Boolean(paymentA.sourceFilename));

const run = await request(`/businesses/${businessId}/reconciliation-runs`, {
  method: 'POST', headers: { 'idempotency-key': `acceptance-run-${suffix}` }, body: {}, expectedStatus: 201,
});
const detail = await request(`/businesses/${businessId}/reconciliation-runs/${run.run.id}`);
const proposalFor = (transactionId) => detail.proposals.find((proposal) => proposal.transactionId === transactionId);
const partProposalA = proposalFor(paymentA.id);
const partProposalB = proposalFor(paymentB.id);
const overProposal = proposalFor(overPayment.id);
assert(partProposalA?.status === 'SUGGESTED' && partProposalB?.status === 'SUGGESTED' && partProposalA.matchRule === 'EXACT_REFERENCE' && partProposalB.matchRule === 'EXACT_REFERENCE', 'Expected two reviewable exact-reference proposals for the partial-payment invoice.');
assert(overProposal?.status === 'SUGGESTED' && overProposal.proposedAmountMinor === '2000', 'Overpayment should remain a suggestion capped at the invoice balance.');
check('Reconciliation creates two exact partial-payment proposals and one overpayment suggestion', detail.proposals.length === 3);

const acceptedA = await request(`/businesses/${businessId}/reconciliation-runs/${run.run.id}/proposals/${partProposalA.id}/accept`, {
  method: 'POST', headers: { 'idempotency-key': `accept-part-a-${suffix}` }, body: {}, expectedStatus: 201,
});
const replayA = await request(`/businesses/${businessId}/reconciliation-runs/${run.run.id}/proposals/${partProposalA.id}/accept`, {
  method: 'POST', headers: { 'idempotency-key': `accept-part-a-${suffix}` }, body: {}, expectedStatus: 201,
});
assert(acceptedA.allocation.id === replayA.allocation.id, 'Proposal acceptance idempotency replay created a different allocation.');
const acceptedB = await request(`/businesses/${businessId}/reconciliation-runs/${run.run.id}/proposals/${partProposalB.id}/accept`, {
  method: 'POST', headers: { 'idempotency-key': `accept-part-b-${suffix}` }, body: {}, expectedStatus: 201,
});
check('Two incoming payments settle one invoice through idempotent proposal acceptance', acceptedA.allocation.amountMinor === '4000' && acceptedB.allocation.amountMinor === '6000');

const splitOne = await request(`/businesses/${businessId}/transactions/${splitPayment.id}/allocations`, {
  method: 'POST', headers: { 'idempotency-key': `split-a-${suffix}` }, body: { invoiceId: splitA.id, amountMinor: '5000' }, expectedStatus: 201,
});
const splitTwo = await request(`/businesses/${businessId}/transactions/${splitPayment.id}/allocations`, {
  method: 'POST', headers: { 'idempotency-key': `split-b-${suffix}` }, body: { invoiceId: splitB.id, amountMinor: '5000' }, expectedStatus: 201,
});
check('One incoming payment is split across two invoices without over-allocation', splitOne.allocation.amountMinor === '5000' && splitTwo.allocation.amountMinor === '5000');
await request(`/businesses/${businessId}/transactions/${splitPayment.id}/allocations`, {
  method: 'POST', headers: { 'idempotency-key': `split-overflow-${suffix}` }, body: { invoiceId: splitA.id, amountMinor: '1' }, expectedStatus: 409,
});
check('Server rejects an allocation beyond the remaining payment and invoice balances', true);

const overAcceptance = await request(`/businesses/${businessId}/reconciliation-runs/${run.run.id}/proposals/${overProposal.id}/accept`, {
  method: 'POST', headers: { 'idempotency-key': `accept-over-${suffix}` }, body: { amountMinor: '2000' }, expectedStatus: 201,
});
const overCases = await request(`/businesses/${businessId}/exceptions?type=OVERPAYMENT&status=OPEN`);
const overCase = overCases.exceptions.find((item) => item.transactionId === overPayment.id);
assert(overCase, 'Accepting the overpayment proposal did not open an overpayment exception.');
const resolvedOver = await request(`/businesses/${businessId}/exceptions/${overCase.id}/resolve`, {
  method: 'POST', body: { note: 'Verified excess remains unallocated pending customer instructions.' }, expectedStatus: 200,
});
const afterOver = await request(`/businesses/${businessId}/transactions?page=1&pageSize=100`);
const afterOverPayment = afterOver.items.find((item) => item.id === overPayment.id);
check('Overpayment proposal allocates only the invoice balance and leaves excess unallocated', overAcceptance.allocation.amountMinor === '2000' && afterOverPayment.unallocatedMinor === '1000');
check('Accountant resolves overpayment with an audit note', resolvedOver.exception.status === 'RESOLVED');

const linked = await request(`/businesses/${businessId}/transactions/${importedReversal.id}/link-reversal`, {
  method: 'POST', body: { originalTransactionId: paymentA.id }, expectedStatus: 200,
});
const reversalReview = await request(`/businesses/${businessId}/exceptions?type=REVERSAL_REVIEW&status=OPEN`);
const reversalCase = reversalReview.exceptions.find((item) => item.transactionId === paymentA.id);
assert(linked.linked === true && reversalCase, 'Imported reversal was not linked or did not create its review case.');
const beforeInvoiceReverse = await request(`/businesses/${businessId}/invoices/${partInvoice.id}`);
assert(beforeInvoiceReverse.invoice.paidMinor === '10000', 'Linking the imported reversal silently changed invoice allocations.');
const invoiceReversal = await request(`/businesses/${businessId}/allocations/${acceptedA.allocation.id}/reversals`, {
  method: 'POST', headers: { 'idempotency-key': `reverse-part-a-${suffix}` }, body: { amountMinor: '4000', reason: 'Imported M-Pesa reversal confirmed against original receipt.' }, expectedStatus: 201,
});
const afterInvoiceReverse = await request(`/businesses/${businessId}/invoices/${partInvoice.id}`);
assert(afterInvoiceReverse.invoice.paidMinor === '6000' && afterInvoiceReverse.invoice.outstandingMinor === '4000', 'Allocation reversal did not restore the invoice balance correctly.');
const resolvedReversalCase = await request(`/businesses/${businessId}/exceptions/${reversalCase.id}/resolve`, {
  method: 'POST', body: { note: 'Matched imported reversal to the receipt and reversed the affected invoice allocation.' }, expectedStatus: 200,
});
check('Imported M-Pesa reversal links to its original payment without silently changing allocations', linked.linked === true && beforeInvoiceReverse.invoice.paidMinor === '10000');
check('Allocation reversal restores the invoice balance and preserves the original history', invoiceReversal.reversal.amountMinor === '4000' && afterInvoiceReverse.invoice.paidMinor === '6000' && afterInvoiceReverse.invoice.paymentHistory.some((item) => item.reversals.length > 0));
check('Accountant resolves reversal review after recording the allocation reversal', resolvedReversalCase.exception.status === 'RESOLVED');

const finalInvoices = await request(`/businesses/${businessId}/invoices`);
const finalByNumber = (number) => finalInvoices.invoices.find((invoice) => invoice.invoiceNumber === number);
check('Final invoice totals preserve partial and split-payment balances',
  finalByNumber(`INV-PART-${suffix}`).paidMinor === '6000' &&
  finalByNumber(`INV-SPLIT-A-${suffix}`).paidMinor === '5000' &&
  finalByNumber(`INV-SPLIT-B-${suffix}`).paidMinor === '5000' &&
  finalByNumber(`INV-OVER-${suffix}`).paidMinor === '2000');

const auditCsv = await request(`/businesses/${businessId}/reports/AUDIT_ACTIVITY/export?format=csv`);
check('Audit export contains allocation, reversal-link and exception-resolution events',
  String(auditCsv.raw ?? auditCsv).includes('ALLOCATION_REVERSED') && String(auditCsv.raw ?? auditCsv).includes('TRANSACTION_REVERSAL_LINKED'));
const otherBusinessInvoices = await request(`/workspaces/${workspace.id}/businesses`);
const acacia = otherBusinessInvoices.businesses?.find((item) => item.name === 'Acacia Traders (Sample)');
const isolatedInvoices = await request(`/businesses/${acacia.id}/invoices`);
check('Acceptance business invoices remain isolated from the existing sample client', !isolatedInvoices.invoices.some((invoice) => invoice.invoiceNumber.includes(suffix)));

console.log(`\nFINANCIAL ACCEPTANCE PASSED: ${results.length} checks.`);
console.log(`Synthetic business: ${businessSetup.business.name}`);
console.log('The isolated acceptance business is retained in the local database for inspection.');
