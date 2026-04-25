/**
 * Commitlint canonical config — Gentleman Programming ecosystem
 * Source of truth: adrii-docs/templates/commitlint.config.js
 * Rollout via: ~/.claude/scripts/rollout-all.sh --only commitlint
 *
 * Extends @commitlint/config-conventional with stricter rules:
 *   - subject-case: lowercase ONLY (no sentence-case, no PascalCase, no UPPER)
 *     Reason: enforces consistent commit history readability across all repos.
 *     Valid:   "feat: add user login"
 *     Invalid: "feat: Add user login"  (sentence-case)
 *     Invalid: "feat: USER login"      (upper-case)
 */
module.exports = {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'subject-case': [2, 'always', 'lower-case'],
  },
};
