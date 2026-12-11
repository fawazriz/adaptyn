import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

// Use the recommended JavaScript and TypeScript lint rules.
export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "babel.config.js",
      "jest.config.cjs",
      "tests/tsconfig.json",
    ],
  },
  {
    // Allow require calls in tests that load mocked modules.
    files: ["tests/**/*.ts"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
);
