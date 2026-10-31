import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: ["node_modules/**", "uploads/**", "coverage/**"] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2023, sourceType: "module", globals: globals.node },
    rules: {
      "no-unused-vars": ["warn", { argsIgnorePattern: "^_|^next$", varsIgnorePattern: "^_" }],
      "no-console": ["warn", { allow: ["error"] }],
      eqeqeq: ["error", "always", { null: "ignore" }],
      "prefer-const": "warn",
    },
  },
  {
    // CLI scripts and the pre-logger env bootstrap legitimately print to the console.
    files: ["scripts/**", "config/env.js"],
    rules: { "no-console": "off" },
  },
];
