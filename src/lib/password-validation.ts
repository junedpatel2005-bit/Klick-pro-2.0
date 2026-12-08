export const SPECIAL_CHAR_REGEX = /[^A-Za-z0-9\s]/;

export const PASSWORD_POLICY_SUMMARY =
  "Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number, and a special character.";

export interface PasswordRule {
  key: "minLength" | "uppercase" | "lowercase" | "number" | "special";
  label: string;
  errorMessage: string;
  test: (password: string) => boolean;
}

export const PASSWORD_RULES: readonly PasswordRule[] = [
  {
    key: "minLength",
    label: "At least 8 characters",
    errorMessage: "Password must be at least 8 characters.",
    test: (password) => password.length >= 8,
  },
  {
    key: "uppercase",
    label: "At least 1 uppercase letter (A-Z)",
    errorMessage: "Password must include an uppercase letter.",
    test: (password) => /[A-Z]/.test(password),
  },
  {
    key: "lowercase",
    label: "At least 1 lowercase letter (a-z)",
    errorMessage: "Password must include a lowercase letter.",
    test: (password) => /[a-z]/.test(password),
  },
  {
    key: "number",
    label: "At least 1 number (0-9)",
    errorMessage: "Password must include a number.",
    test: (password) => /\d/.test(password),
  },
  {
    key: "special",
    label: "At least 1 special character (!@#$%...)",
    errorMessage: "Password must include a special character.",
    test: (password) => SPECIAL_CHAR_REGEX.test(password),
  },
];

export interface PasswordRuleCheck {
  key: PasswordRule["key"];
  label: string;
  met: boolean;
}

/** Evaluates all password requirements for live UI feedback. */
export function getPasswordChecks(password: string): PasswordRuleCheck[] {
  return PASSWORD_RULES.map((rule) => ({
    key: rule.key,
    label: rule.label,
    met: rule.test(password),
  }));
}

/** Returns the first failing password requirement message, or null when valid. */
export function getFirstPasswordError(password: string): string | null {
  if (!password) return "Password is required.";
  for (const rule of PASSWORD_RULES) {
    if (!rule.test(password)) return rule.errorMessage;
  }
  return null;
}
