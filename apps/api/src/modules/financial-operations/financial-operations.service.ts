import type { FinancialOperationsRepository } from "./financial-operations.repository.js";

export type FinancialOperationsService = FinancialOperationsRepository;

export function createFinancialOperationsService(repository: FinancialOperationsRepository): FinancialOperationsService {
  return {
    createManualAllocation: (input) => repository.createManualAllocation(input),
    acceptProposal: (input) => repository.acceptProposal(input),
    rejectProposal: (input) => repository.rejectProposal(input),
    reverseAllocation: (input) => repository.reverseAllocation(input),
    linkTransactionReversal: (input) => repository.linkTransactionReversal(input),
    acceptProposalsBulk: (input) => repository.acceptProposalsBulk(input),
  };
}
