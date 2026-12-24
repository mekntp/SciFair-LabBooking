/**
 * ESLint v9 flat configuration for MUIDS Lab Oops OS — Project 13 (SciFair Lab Booking).
 * Matches `npm run lint` (`eslint App_Script/*.js tests/*.js`).
 *
 * GAS server files share a single implicit global namespace across `00_Config.js`..`99_ProductionReset.js`,
 * so cross-file function references and entry-point declarations are allowed cleanly while still flagging
 * duplicate keys, unreachable code, invalid regexes, and broken control flow.
 */
const noUnsanitized = require('eslint-plugin-no-unsanitized');

const gasGlobals = {
  SpreadsheetApp: 'readonly',
  DocumentApp: 'readonly',
  DriveApp: 'readonly',
  GmailApp: 'readonly',
  MailApp: 'readonly',
  Session: 'readonly',
  ScriptApp: 'readonly',
  UrlFetchApp: 'readonly',
  HtmlService: 'readonly',
  PropertiesService: 'readonly',
  CacheService: 'readonly',
  LockService: 'readonly',
  Utilities: 'readonly',
  Logger: 'readonly',
  ContentService: 'readonly',
  Docs: 'readonly',
  Drive: 'readonly',
  console: 'readonly'
};

const nodeTestGlobals = {
  require: 'readonly',
  module: 'readonly',
  exports: 'readonly',
  __dirname: 'readonly',
  __filename: 'readonly',
  process: 'readonly',
  Buffer: 'readonly',
  console: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly'
};

module.exports = [
  {
    ignores: [
      'node_modules/**',
      'Archive/**',
      'Input/**',
      'playwright-report/**',
      'test-results/**'
    ]
  },
  {
    files: ['App_Script/*.js'],
    plugins: {
      'no-unsanitized': noUnsanitized
    },
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'script',
      globals: gasGlobals
    },
    rules: {
      'no-unsanitized/method': 'warn',
      'no-unsanitized/property': 'warn',
      'no-dupe-keys': 'error',
      'no-dupe-args': 'error',
      'no-duplicate-case': 'error',
      'no-unreachable': 'warn',
      'no-unsafe-finally': 'error',
      'no-invalid-regexp': 'error',
      'no-irregular-whitespace': 'warn',
      'valid-typeof': 'error',
      'no-undef': 'off',
      'no-unused-vars': 'off'
    }
  },
  {
    files: ['tests/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: nodeTestGlobals
    },
    rules: {
      'no-dupe-keys': 'error',
      'no-dupe-args': 'error',
      'no-duplicate-case': 'error',
      'no-unreachable': 'warn',
      'no-unsafe-finally': 'error',
      'no-invalid-regexp': 'error',
      'valid-typeof': 'error',
      'no-undef': 'error',
      'no-unused-vars': 'off'
    }
  }
];
