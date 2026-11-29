import type { ExceptionsRepository } from "./exceptions.repository.js";
export type ExceptionsService = ExceptionsRepository;
export function createExceptionsService(repository: ExceptionsRepository): ExceptionsService {
  return {
    listForBusiness: (businessId,userId,filters) => repository.listForBusiness(businessId,userId,filters),
    assign: (input) => repository.assign(input),
    resolve: (input) => repository.resolve(input),
  };
}

export type { ExceptionView, ExceptionFilters } from "./exceptions.repository.js";
