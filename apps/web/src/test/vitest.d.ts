import type * as matchers from "@testing-library/jest-dom/matchers";

declare module "@vitest/expect" {
  interface Assertion<T = any>
    extends matchers.TestingLibraryMatchers<any, T> {}
  interface AsymmetricMatchersContaining
    extends matchers.TestingLibraryMatchers<any, any> {}
}
