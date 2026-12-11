
module.exports = {
  testEnvironment: "node",
  // Find TypeScript tests in the tests folder.
  testMatch: ["**/tests/**/*.test.ts"],
  collectCoverageFrom: [
    "src/**/*.ts",
    "!src/**/*.d.ts",
    // Temporary: restore LaTeX coverage when compilation is tested separately.
    "!src/lib/latex/**",
  ],
  coverageReporters: ["text", "lcov", "json", "json-summary"],
  // Let Babel handle JavaScript and TypeScript files.
  transform: {
    "^.+\\.[jt]sx?$": "babel-jest",
  },
  // Skip third-party files except for the uuid package.
  transformIgnorePatterns: [
    "/node_modules/(?!uuid/)",
  ],
};
