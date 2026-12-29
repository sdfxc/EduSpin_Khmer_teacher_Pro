/**
 * Official Cambodian Ministry of Education, Youth and Sport (MoEYS)
 * Physics Formula Notation Normalizer.
 *
 * Enforces standard MoEYS temperature symbols:
 *   - T : Absolute temperature in Kelvin (K)
 *   - t : Temperature in Celsius (°C)
 *   - F : Temperature in Fahrenheit (°F)
 *
 * Standard formulas:
 *   - T = t + 273      (and t = T - 273)
 *   - F = 1.8t + 32    (and t = (F - 32) / 1.8)
 *
 * Never uses non-MoEYS function-style symbols like T(K), T(°C), T(°F), T_K, T_C, T_F.
 * Preserves standalone units like "25 °C", "298 K", "(°C)", "(K)", "(°F)".
 */

export function normalizeMoeysFormulas(input: string): string {
  if (!input || typeof input !== 'string') return input;

  let text = input;

  // 1. Replace function-style and subscript-style temperature symbols with MoEYS single-letter symbols
  // Kelvin: T(K), t(K), T_K, T_{K}, T(Kelvin) -> T
  text = text.replace(/\b[Tt]\s*\(\s*(?:K|Kelvin)\s*\)/g, 'T');
  text = text.replace(/\b[Tt]_\{\s*K\s*\}/g, 'T');
  text = text.replace(/\b[Tt]_K\b/g, 'T');

  // Celsius: T(°C), T(ºC), T(^{o}C), T(^\circ C), T(C), t(°C), t(C), T_C, T_{C}, T_{°C} -> t
  text = text.replace(/\b[Tt]\s*\(\s*(?:[°º]\s*C|\^\{?\\?(?:circ|o)\}?\s*C|C)\s*\)/g, 't');
  text = text.replace(/\b[Tt]_\{\s*(?:[°º]\s*C|\^\{?\\?(?:circ|o)\}?\s*C|C)\s*\}/g, 't');
  text = text.replace(/\b[Tt]_C\b/g, 't');

  // Fahrenheit: T(°F), T(ºF), T(^{o}F), T(^\circ F), T(F), F(°F), F(F), t(°F), T_F, T_{F}, T_{°F} -> F
  text = text.replace(/\b[TtFf]\s*\(\s*(?:[°º]\s*F|\^\{?\\?(?:circ|o)\}?\s*F|F)\s*\)/g, 'F');
  text = text.replace(/\b[Tt]_\{\s*(?:[°º]\s*F|\^\{?\\?(?:circ|o)\}?\s*F|F)\s*\}/g, 'F');
  text = text.replace(/\b[Tt]_F\b/g, 'F');

  // 2. Clean MoEYS Fahrenheit formula multiplication forms: "F = 1.8 × t + 32" or "F = 1.8 * t + 32" -> "F = 1.8t + 32"
  text = text.replace(/\bF\s*=\s*1\.8\s*(?:[×*·]|\\times|\\cdot)\s*t\s*\+\s*32\b/g, 'F = 1.8t + 32');
  text = text.replace(/\bF\s*=\s*(?:\(\s*9\s*\/\s*5\s*\)|\\frac\{9\}\{5\}|9\s*\/\s*5)\s*(?:[×*·]|\\times|\\cdot)?\s*t\s*\+\s*32\b/g, 'F = 1.8t + 32');
  text = text.replace(/\bt\s*=\s*(?:\(\s*F\s*[-−]\s*32\s*\)\s*(?:\/|÷)\s*1\.8|\\frac\{\s*F\s*[-−]\s*32\s*\}\{\s*1\.8\s*\})/g, 't = (F - 32) / 1.8');

  // 3. Clean MoEYS Kelvin-Celsius formula spacing when 273.15 is accidentally written as generic formula T = t + 273.15
  // Keep explicit precision numbers intact unless directly in the standard identity T = t + 273.15
  text = text.replace(/\bT\s*=\s*t\s*\+\s*273\.15\b/g, 'T = t + 273');
  text = text.replace(/\bt\s*=\s*T\s*[-−]\s*273\.15\b/g, 't = T - 273');

  return text;
}

/**
 * Recursively normalizes all string fields on a generated question object
 * so both new AI generations and existing stored questions use MoEYS notation.
 */
export function normalizeQuestionMoeys<T extends Record<string, any>>(q: T): T {
  if (!q || typeof q !== 'object') return q;
  const normalized: Record<string, any> = { ...q };

  if (typeof normalized.text === 'string') {
    normalized.text = normalizeMoeysFormulas(normalized.text);
  }
  if (typeof normalized.question === 'string') {
    normalized.question = normalizeMoeysFormulas(normalized.question);
  }
  if (typeof normalized.explanation === 'string') {
    normalized.explanation = normalizeMoeysFormulas(normalized.explanation);
  }
  if (typeof normalized.solutionStepByStep === 'string') {
    normalized.solutionStepByStep = normalizeMoeysFormulas(normalized.solutionStepByStep);
  }
  if (Array.isArray(normalized.options)) {
    normalized.options = normalized.options.map((opt: any) =>
      typeof opt === 'string' ? normalizeMoeysFormulas(opt) : opt
    );
  }

  return normalized as T;
}
