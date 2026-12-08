import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["node_modules/**", "dist/**", "data/**", "paper/**", "test-results/**", "playwright-report/**"] },
  js.configs.recommended,
  {
    files: ["app/main.js", "app/preload.js", "app/engine.js", "app/project-crypto.js", "app/claude.js", "tests/**/*.js", "scripts/**/*.js", ".claude/**/*.js"],
    languageOptions: { ecmaVersion: 2023, sourceType: "commonjs", globals: { ...globals.node } }
  },
  {
    files: ["app/renderer.js"],
    languageOptions: { ecmaVersion: 2023, sourceType: "script", globals: { ...globals.browser, check: "readonly", suggest: "readonly", resolveDrug: "readonly", toMg: "readonly", lookup: "readonly", FORMULAS: "readonly", flagFor: "readonly" } }
  },
  {
    files: ["**/*.mjs", "tests/**/*.test.js", "e2e/**/*.js"],
    languageOptions: { ecmaVersion: 2023, sourceType: "module", globals: { ...globals.node } }
  },
  {
    // e2e code passes functions into the app window, so browser globals are fine there
    files: ["e2e/**/*.mjs"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } }
  },
  {
    rules: {
      "no-unused-vars": ["error", { args: "none", caughtErrors: "none" }],
      "no-empty": ["error", { allowEmptyCatch: true }],
      eqeqeq: ["error", "smart"],
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error"
    }
  }
];
