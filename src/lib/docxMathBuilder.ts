import {
  BorderStyle,
  Math as DocxMath,
  MathComponent,
  MathFraction,
  MathRadical,
  MathRoundBrackets,
  MathRun,
  MathSquareBrackets,
  MathSubScript,
  MathSubSuperScript,
  MathSuperScript,
  ShadingType,
  TextRun,
  XmlAttributeComponent,
  XmlComponent,
} from "docx";
import { normalizeMoeysFormulas } from "./moeysFormulaUtils";

export interface DocxTextStyleOptions {
  khmerFont?: string;
  latinFont?: string;
  size?: number; // in half-points (e.g. 22 = 11pt, 21 = 10.5pt)
  bold?: boolean;
  italics?: boolean;
  color?: string; // hex without '#', e.g. "14532D"
}

/**
 * Consistent dark-green answer key styling for native Word (.docx) export
 * matching Print/PDF bold dark-green outline boxes.
 */
export const DOCX_CORRECT_ANSWER_BORDER_COLOR = "15803D";
export const DOCX_CORRECT_ANSWER_BG_COLOR = "F0FDF4";
export const DOCX_CORRECT_ANSWER_TEXT_COLOR = "14532D";

export const DOCX_CORRECT_ANSWER_CELL_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 16, color: DOCX_CORRECT_ANSWER_BORDER_COLOR },
  bottom: { style: BorderStyle.SINGLE, size: 16, color: DOCX_CORRECT_ANSWER_BORDER_COLOR },
  left: { style: BorderStyle.SINGLE, size: 16, color: DOCX_CORRECT_ANSWER_BORDER_COLOR },
  right: { style: BorderStyle.SINGLE, size: 16, color: DOCX_CORRECT_ANSWER_BORDER_COLOR },
};

export const DOCX_CORRECT_ANSWER_CELL_SHADING = {
  type: ShadingType.CLEAR,
  color: "auto",
  fill: DOCX_CORRECT_ANSWER_BG_COLOR,
};

export const DOCX_CORRECT_ANSWER_CELL_MARGINS = {
  top: 80,
  bottom: 80,
  left: 140,
  right: 140,
};

// =========================================================================
// CUSTOM OOXML OMML RUN (<m:r>) SUPPORTING UPRIGHT UNITS, FONT SIZE & COLOR
// =========================================================================

class SimpleAttrs extends XmlAttributeComponent<Record<string, string>> {
  protected readonly xmlKeys: Record<string, string>;
  constructor(attrs: Record<string, string>) {
    super(attrs);
    const keys: Record<string, string> = {};
    for (const k of Object.keys(attrs)) {
      keys[k] = k;
    }
    this.xmlKeys = keys;
  }
}

class RawXmlElement extends XmlComponent {
  constructor(tag: string, attrs?: Record<string, string>, children?: (XmlComponent | string)[]) {
    super(tag);
    if (attrs && Object.keys(attrs).length > 0) {
      this.root.push(new SimpleAttrs(attrs));
    }
    if (children) {
      for (const child of children) {
        this.root.push(child);
      }
    }
  }
}

/**
 * Native OOXML Math Run (<m:r>) that preserves valid ECMA-376 child ordering:
 *   1. <m:rPr> (optional: <m:nor/> for upright units/text, or <m:sty m:val="p"/>)
 *   2. <w:rPr> (optional: Cambria Math font, size, bold, color)
 *   3. <m:t xml:space="preserve">text</m:t>
 *
 * In Word OMML:
 * - Single Latin variables (T, t, F, x, y) WITHOUT <m:nor/> automatically render in math italic.
 * - Numbers (273, 1.8, 32) and math operators (+, −, =, ×) render upright natively.
 * - Units/function names (°C, °F, K, sin, cos, kg, m/s) WITH upright=true (<m:nor/>) render upright.
 */
class StyledMathRun extends XmlComponent {
  constructor(
    text: string,
    opts?: { upright?: boolean; size?: number; bold?: boolean; color?: string }
  ) {
    super("m:r");

    if (opts?.upright && opts?.bold) {
      this.root.push(
        new RawXmlElement("m:rPr", undefined, [
          new RawXmlElement("m:nor"),
          new RawXmlElement("m:sty", { "m:val": "b" }),
        ])
      );
    } else if (opts?.upright) {
      this.root.push(new RawXmlElement("m:rPr", undefined, [new RawXmlElement("m:nor")]));
    } else if (opts?.bold) {
      this.root.push(
        new RawXmlElement("m:rPr", undefined, [
          new RawXmlElement("m:sty", { "m:val": "bi" }),
        ])
      );
    }

    const wRPrChildren: XmlComponent[] = [
      new RawXmlElement("w:rFonts", {
        "w:ascii": "Cambria Math",
        "w:hAnsi": "Cambria Math",
        "w:cs": "Cambria Math",
      }),
    ];
    if (opts?.bold) {
      wRPrChildren.push(new RawXmlElement("w:b"));
    }
    if (opts?.color) {
      wRPrChildren.push(
        new RawXmlElement("w:color", { "w:val": opts.color.replace(/^#/, "") })
      );
    }
    if (opts?.size) {
      const sz = String(opts.size);
      wRPrChildren.push(new RawXmlElement("w:sz", { "w:val": sz }));
      wRPrChildren.push(new RawXmlElement("w:szCs", { "w:val": sz }));
    }
    this.root.push(new RawXmlElement("w:rPr", undefined, wRPrChildren));

    const needsPreserve = /^\s|\s$/.test(text);
    this.root.push(
      new RawXmlElement(
        "m:t",
        needsPreserve ? { "xml:space": "preserve" } : undefined,
        [text]
      )
    );
  }
}

function makeMathRun(
  text: string,
  opts?: { upright?: boolean; size?: number; bold?: boolean; color?: string }
): MathComponent {
  if (!text) return new MathRun("");
  return new StyledMathRun(text, opts) as unknown as MathComponent;
}

// =========================================================================
// LATEX & PLAIN-MATH TO OMML AST PARSER
// =========================================================================

const LATEX_SYMBOL_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\\times\b/g, "×"],
  [/\\cdot\b/g, "·"],
  [/\\div\b/g, "÷"],
  [/\\pm\b/g, "±"],
  [/\\mp\b/g, "∓"],
  [/\\leq\b|\\le\b/g, "≤"],
  [/\\geq\b|\\ge\b/g, "≥"],
  [/\\neq\b|\\ne\b/g, "≠"],
  [/\\approx\b/g, "≈"],
  [/\\equiv\b/g, "≡"],
  [/\\infty\b/g, "∞"],
  [/\\rightarrow\b|\\to\b/g, "→"],
  [/\\leftarrow\b/g, "←"],
  [/\\Rightarrow\b/g, "⇒"],
  [/\\leftrightarrow\b/g, "↔"],
  [/\\Delta\b/g, "Δ"],
  [/\\delta\b/g, "δ"],
  [/\\pi\b/g, "π"],
  [/\\alpha\b/g, "α"],
  [/\\beta\b/g, "β"],
  [/\\gamma\b/g, "γ"],
  [/\\Gamma\b/g, "Γ"],
  [/\\theta\b/g, "θ"],
  [/\\Theta\b/g, "Θ"],
  [/\\omega\b/g, "ω"],
  [/\\Omega\b/g, "Ω"],
  [/\\lambda\b/g, "λ"],
  [/\\Lambda\b/g, "Λ"],
  [/\\mu\b/g, "μ"],
  [/\\phi\b/g, "φ"],
  [/\\Phi\b/g, "Φ"],
  [/\\sigma\b/g, "σ"],
  [/\\Sigma\b/g, "Σ"],
  [/\\rho\b/g, "ρ"],
  [/\\tau\b/g, "τ"],
  [/\\epsilon\b/g, "ε"],
  [/\\eta\b/g, "η"],
  [/\\nu\b/g, "ν"],
  [/\\degree\b|\\deg\b|\^\{\\circ\}|\^\\circ/g, "°"],
  [/\\left\s*/g, ""],
  [/\\right\s*/g, ""],
  [/\\,|\\;|\\:|\\quad\b/g, " "],
];

const UPRIGHT_FUNCTIONS = new Set([
  "sin",
  "cos",
  "tan",
  "cot",
  "sec",
  "csc",
  "log",
  "ln",
  "exp",
  "lim",
  "max",
  "min",
]);

const UPRIGHT_UNITS = new Set([
  "°C",
  "°F",
  "°R",
  "kg",
  "mg",
  "km",
  "cm",
  "mm",
  "nm",
  "Hz",
  "kHz",
  "MHz",
  "kW",
  "MW",
  "kJ",
  "Pa",
  "kPa",
  "atm",
  "mol",
  "rad",
  "min",
  "hr",
]);

function normalizeMathInput(raw: string): string {
  let s = raw.trim();
  for (const [pattern, replacement] of LATEX_SYMBOL_REPLACEMENTS) {
    s = s.replace(pattern, replacement);
  }
  // Convert inline HTML sub/sup if any leaked into a formula
  s = s.replace(/<sup>(.*?)<\/sup>/gi, "^{$1}");
  s = s.replace(/<sub>(.*?)<\/sub>/gi, "_{$1}");
  // Normalize multiplication asterisk inside equations
  s = s.replace(/\s*\*\s*/g, " × ");
  return s.trim();
}

function readBalancedGroup(
  src: string,
  startIdx: number,
  openChar: string,
  closeChar: string
): { content: string; nextIdx: number } | null {
  if (src[startIdx] !== openChar) return null;
  let depth = 0;
  for (let i = startIdx; i < src.length; i++) {
    if (src[i] === openChar) depth++;
    else if (src[i] === closeChar) {
      depth--;
      if (depth === 0) {
        return {
          content: src.slice(startIdx + 1, i),
          nextIdx: i + 1,
        };
      }
    }
  }
  return null;
}

/**
 * Splits a math expression by top-level `/` (not inside parentheses or braces)
 * so expressions like `(F - 32) / 1.8` or `t / 273` or `d / t` become real
 * stacked Word OMML `MathFraction` nodes!
 */
function findTopLevelSlashIndex(src: string): number {
  let parenDepth = 0;
  let braceDepth = 0;
  let bracketDepth = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "(") parenDepth++;
    else if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === "{") braceDepth++;
    else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === "[") bracketDepth++;
    else if (ch === "]") bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === "/" && parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
      return i;
    }
  }
  return -1;
}

function stripOuterParens(expr: string): string {
  const trimmed = expr.trim();
  if (!trimmed.startsWith("(") || !trimmed.endsWith(")")) return trimmed;
  const grp = readBalancedGroup(trimmed, 0, "(", ")");
  if (grp && grp.nextIdx === trimmed.length) {
    return grp.content.trim();
  }
  return trimmed;
}

/**
 * Finds the top-level comparison/relation operator (`=`, `≈`, `≤`, `≥`, `≠`, `<`, `>`, `→`, `⇒`)
 * so we can parse LHS and RHS independently (e.g. `t = (F - 32) / 1.8` turns RHS into a clean fraction!).
 */
function splitByTopLevelOperators(
  src: string,
  operators: string[]
): Array<{ type: "expr" | "op"; value: string }> {
  const parts: Array<{ type: "expr" | "op"; value: string }> = [];
  let parenDepth = 0;
  let braceDepth = 0;
  let bracketDepth = 0;
  let buf = "";

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "(") parenDepth++;
    else if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === "{") braceDepth++;
    else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === "[") bracketDepth++;
    else if (ch === "]") bracketDepth = Math.max(0, bracketDepth - 1);

    if (parenDepth === 0 && braceDepth === 0 && bracketDepth === 0 && operators.includes(ch)) {
      // Do not split leading unary minus
      if ((ch === "-" || ch === "−") && buf.trim() === "" && parts.length === 0) {
        buf += ch;
        continue;
      }
      if (buf.trim()) {
        parts.push({ type: "expr", value: buf.trim() });
      }
      parts.push({ type: "op", value: ch });
      buf = "";
      continue;
    }

    buf += ch;
  }

  if (buf.trim()) {
    parts.push({ type: "expr", value: buf.trim() });
  }
  return parts;
}

function parseMathToComponents(
  expr: string,
  styleOpts: { size?: number; bold?: boolean; color?: string }
): MathComponent[] {
  const trimmed = expr.trim();
  if (!trimmed) return [];

  // 1. Split by top-level relational operators (=, ≈, ≤, ≥, ≠, <, >, →, ⇒)
  const relParts = splitByTopLevelOperators(trimmed, ["=", "≈", "≤", "≥", "≠", "<", ">", "→", "⇒"]);
  if (relParts.length > 1) {
    const out: MathComponent[] = [];
    for (const part of relParts) {
      if (part.type === "op") {
        out.push(makeMathRun(` ${part.value} `, styleOpts));
      } else {
        out.push(...parseMathToComponents(part.value, styleOpts));
      }
    }
    return out;
  }

  // 2. Split by top-level additive operators (+, -, −, ±) ONLY if there is a top-level `/`
  //    or so additive terms stay cleanly separated (e.g. `t + 273`, `1.8t + 32`, `a + b/c`)
  const addParts = splitByTopLevelOperators(trimmed, ["+", "-", "−", "±"]);
  if (addParts.length > 1) {
    const out: MathComponent[] = [];
    for (const part of addParts) {
      if (part.type === "op") {
        const displayOp = part.value === "-" ? "−" : part.value;
        out.push(makeMathRun(` ${displayOp} `, styleOpts));
      } else {
        out.push(...parseMathToComponents(part.value, styleOpts));
      }
    }
    return out;
  }

  // 3. Top-level inline division `/` -> real stacked Word OMML MathFraction!
  //    Example: `(F - 32) / 1.8` -> MathFraction(F − 32, 1.8), `t / 273` -> MathFraction(t, 273)
  const slashIdx = findTopLevelSlashIndex(trimmed);
  if (slashIdx > 0 && slashIdx < trimmed.length - 1) {
    const leftRaw = trimmed.slice(0, slashIdx).trim();
    const rightRaw = trimmed.slice(slashIdx + 1).trim();
    if (leftRaw && rightRaw) {
      const numChildren = parseMathToComponents(stripOuterParens(leftRaw), styleOpts);
      const denChildren = parseMathToComponents(stripOuterParens(rightRaw), styleOpts);
      if (numChildren.length > 0 && denChildren.length > 0) {
        return [
          new MathFraction({
            numerator: numChildren,
            denominator: denChildren,
          }),
        ];
      }
    }
  }

  // 4. Token-level recursive parser for \frac, \sqrt, \text, (), [], ^, _, numbers, variables, units
  const components: MathComponent[] = [];
  let i = 0;

  const parseAtomOrGroup = (): MathComponent[] => {
    while (i < trimmed.length && trimmed[i] === " ") i++;
    if (i >= trimmed.length) return [];

    if (trimmed[i] === "{") {
      const grp = readBalancedGroup(trimmed, i, "{", "}");
      if (grp) {
        i = grp.nextIdx;
        return parseMathToComponents(grp.content, styleOpts);
      }
    }
    if (trimmed[i] === "(") {
      const grp = readBalancedGroup(trimmed, i, "(", ")");
      if (grp) {
        i = grp.nextIdx;
        return [
          new MathRoundBrackets({
            children: parseMathToComponents(grp.content, styleOpts),
          }),
        ];
      }
    }
    // Consume signed number or single token for unbraced script like x^2, 10^-3, H_2, v_0
    const slice = trimmed.slice(i);
    const numMatch = slice.match(/^[-−+]?\d+(?:\.\d+)?/);
    if (numMatch) {
      i += numMatch[0].length;
      return [makeMathRun(numMatch[0].replace("-", "−"), styleOpts)];
    }
    const ch = trimmed[i++];
    return [makeMathRun(ch, styleOpts)];
  };

  while (i < trimmed.length) {
    const ch = trimmed[i];

    // Skip extra spaces (operators manage their own spacing)
    if (ch === " ") {
      i++;
      continue;
    }

    // \frac{num}{den}
    if (trimmed.startsWith("\\frac", i)) {
      i += 5;
      while (i < trimmed.length && trimmed[i] === " ") i++;
      const numGrp = readBalancedGroup(trimmed, i, "{", "}");
      if (numGrp) {
        i = numGrp.nextIdx;
        while (i < trimmed.length && trimmed[i] === " ") i++;
        const denGrp = readBalancedGroup(trimmed, i, "{", "}");
        if (denGrp) {
          i = denGrp.nextIdx;
          const numComp = parseMathToComponents(numGrp.content, styleOpts);
          const denComp = parseMathToComponents(denGrp.content, styleOpts);
          components.push(
            new MathFraction({
              numerator: numComp.length ? numComp : [makeMathRun(" ", styleOpts)],
              denominator: denComp.length ? denComp : [makeMathRun(" ", styleOpts)],
            })
          );
          continue;
        }
      }
    }

    // \sqrt[n]{body} or \sqrt{body}
    if (trimmed.startsWith("\\sqrt", i)) {
      i += 5;
      while (i < trimmed.length && trimmed[i] === " ") i++;
      let degComp: MathComponent[] | undefined;
      if (trimmed[i] === "[") {
        const degGrp = readBalancedGroup(trimmed, i, "[", "]");
        if (degGrp) {
          i = degGrp.nextIdx;
          degComp = parseMathToComponents(degGrp.content, styleOpts);
        }
      }
      while (i < trimmed.length && trimmed[i] === " ") i++;
      const bodyGrp = readBalancedGroup(trimmed, i, "{", "}");
      if (bodyGrp) {
        i = bodyGrp.nextIdx;
        const bodyComp = parseMathToComponents(bodyGrp.content, styleOpts);
        components.push(
          new MathRadical({
            children: bodyComp.length ? bodyComp : [makeMathRun(" ", styleOpts)],
            ...(degComp ? { degree: degComp } : {}),
          })
        );
        continue;
      }
    }

    // Unicode √(body) or √x
    if (ch === "√") {
      i++;
      while (i < trimmed.length && trimmed[i] === " ") i++;
      let bodyComp: MathComponent[];
      if (trimmed[i] === "(") {
        const grp = readBalancedGroup(trimmed, i, "(", ")");
        if (grp) {
          i = grp.nextIdx;
          bodyComp = parseMathToComponents(grp.content, styleOpts);
        } else {
          bodyComp = parseAtomOrGroup();
        }
      } else {
        bodyComp = parseAtomOrGroup();
      }
      components.push(
        new MathRadical({
          children: bodyComp.length ? bodyComp : [makeMathRun(" ", styleOpts)],
        })
      );
      continue;
    }

    // \text{...} or \mathrm{...} -> upright text inside OMML
    if (trimmed.startsWith("\\text", i) || trimmed.startsWith("\\mathrm", i)) {
      const cmdLen = trimmed.startsWith("\\mathrm", i) ? 7 : 5;
      i += cmdLen;
      while (i < trimmed.length && trimmed[i] === " ") i++;
      const txtGrp = readBalancedGroup(trimmed, i, "{", "}");
      if (txtGrp) {
        i = txtGrp.nextIdx;
        components.push(makeMathRun(txtGrp.content, { ...styleOpts, upright: true }));
        continue;
      }
    }

    // Brace group {...}
    if (ch === "{") {
      const grp = readBalancedGroup(trimmed, i, "{", "}");
      if (grp) {
        i = grp.nextIdx;
        components.push(...parseMathToComponents(grp.content, styleOpts));
        continue;
      }
    }

    // Parentheses (...)
    if (ch === "(") {
      const grp = readBalancedGroup(trimmed, i, "(", ")");
      if (grp) {
        i = grp.nextIdx;
        const inner = parseMathToComponents(grp.content, styleOpts);
        const bracketNode: MathComponent = new MathRoundBrackets({
          children: inner.length ? inner : [makeMathRun(" ", styleOpts)],
        });
        components.push(attachScriptsIfPresent(bracketNode));
        continue;
      }
    }

    // Square brackets [...]
    if (ch === "[") {
      const grp = readBalancedGroup(trimmed, i, "[", "]");
      if (grp) {
        i = grp.nextIdx;
        const inner = parseMathToComponents(grp.content, styleOpts);
        const bracketNode: MathComponent = new MathSquareBrackets({
          children: inner.length ? inner : [makeMathRun(" ", styleOpts)],
        });
        components.push(attachScriptsIfPresent(bracketNode));
        continue;
      }
    }

    // Degree units (°C, °F, °R) -> upright
    if ((ch === "°" || ch === "º") && i + 1 < trimmed.length && /[CFR]/.test(trimmed[i + 1])) {
      const unit = `°${trimmed[i + 1]}`;
      i += 2;
      components.push(makeMathRun(` ${unit}`, { ...styleOpts, upright: true }));
      continue;
    }

    // Numbers (digits and decimal point) -> upright by Word OMML default
    const numMatch = trimmed.slice(i).match(/^\d+(?:\.\d+)?/);
    if (numMatch) {
      i += numMatch[0].length;
      const numNode = makeMathRun(numMatch[0], styleOpts);
      components.push(attachScriptsIfPresent(numNode));
      continue;
    }

    // Operators ×, ·, ÷, +, −, -
    if (ch === "×" || ch === "·" || ch === "÷") {
      i++;
      components.push(makeMathRun(` ${ch} `, styleOpts));
      continue;
    }
    if (ch === "-" || ch === "−") {
      i++;
      components.push(makeMathRun("−", styleOpts));
      continue;
    }

    // Multi-letter words: check upright math functions (sin, cos) & units (kg, Hz) vs variable products (1.8t, mc, IR)
    const wordMatch = trimmed.slice(i).match(/^[A-Za-z]+/);
    if (wordMatch) {
      const word = wordMatch[0];
      if (UPRIGHT_FUNCTIONS.has(word) || UPRIGHT_UNITS.has(word)) {
        i += word.length;
        const fnNode = makeMathRun(word, { ...styleOpts, upright: true });
        components.push(attachScriptsIfPresent(fnNode));
        continue;
      }
      // Single letter (or variable sequence like `mc`, `IR`, `t`): emit one variable letter at a time
      // so scripts bind cleanly (e.g., `mc^2` -> `m` + `c^2`) and every variable renders in math italic!
      i += 1;
      const varNode = makeMathRun(word[0], styleOpts);
      components.push(attachScriptsIfPresent(varNode));
      continue;
    }

    // Greek / other single math character
    i++;
    const symNode = makeMathRun(ch, styleOpts);
    components.push(attachScriptsIfPresent(symNode));
  }

  function attachScriptsIfPresent(base: MathComponent): MathComponent {
    let sub: MathComponent[] | null = null;
    let sup: MathComponent[] | null = null;

    while (i < trimmed.length && (trimmed[i] === "^" || trimmed[i] === "_")) {
      const marker = trimmed[i++];
      const scriptComp = parseAtomOrGroup();
      if (marker === "_") {
        sub = scriptComp;
      } else {
        sup = scriptComp;
      }
    }

    if (sub && sup) {
      return new MathSubSuperScript({
        children: [base],
        subScript: sub,
        superScript: sup,
      });
    }
    if (sup) {
      return new MathSuperScript({
        children: [base],
        superScript: sup,
      });
    }
    if (sub) {
      return new MathSubScript({
        children: [base],
        subScript: sub,
      });
    }
    return base;
  }

  return components;
}

export function createOmmlEquation(
  rawMathExpr: string,
  styleOpts: { size?: number; bold?: boolean; color?: string } = {}
): DocxMath {
  const normalized = normalizeMathInput(rawMathExpr);
  const children = parseMathToComponents(normalized, styleOpts);
  return new DocxMath({
    children: children.length > 0 ? children : [makeMathRun(normalized, styleOpts)],
  });
}

// =========================================================================
// MIXED KHMER + FORMULA TEXT SEGMENTATION TO (TextRun | DocxMath)[]
// =========================================================================

/**
 * Splits plain text into Khmer runs vs Latin/number runs so Khmer uses Khmer OS Siemreap
 * and Latin/digits/units use Times New Roman, supporting simple inline HTML formatting.
 */
function buildStyledPlainTextRuns(
  segment: string,
  opts: DocxTextStyleOptions
): TextRun[] {
  if (!segment) return [];
  const khmerFont = opts.khmerFont || "Khmer OS Siemreap";
  const latinFont = opts.latinFont || "Times New Roman";
  const size = opts.size || 22;

  // Handle basic inline HTML tags (<b>, <strong>, <i>, <em>, <sup>, <sub>)
  const htmlTagRegex = /(<\/?(?:b|strong|i|em|sup|sub)>)/gi;
  const tokens = segment.split(htmlTagRegex);

  let isBold = !!opts.bold;
  let isItalics = !!opts.italics;
  let isSuper = false;
  let isSub = false;

  const runs: TextRun[] = [];
  const khmerRegex = /([\u1780-\u17FF\u19E0-\u19FF]+)|([^\u1780-\u17FF\u19E0-\u19FF]+)/g;

  for (const tok of tokens) {
    if (!tok) continue;
    const lower = tok.toLowerCase();
    if (lower === "<b>" || lower === "<strong>") {
      isBold = true;
      continue;
    }
    if (lower === "</b>" || lower === "</strong>") {
      isBold = !!opts.bold;
      continue;
    }
    if (lower === "<i>" || lower === "<em>") {
      isItalics = true;
      continue;
    }
    if (lower === "</i>" || lower === "</em>") {
      isItalics = !!opts.italics;
      continue;
    }
    if (lower === "<sup>") {
      isSuper = true;
      continue;
    }
    if (lower === "</sup>") {
      isSuper = false;
      continue;
    }
    if (lower === "<sub>") {
      isSub = true;
      continue;
    }
    if (lower === "</sub>") {
      isSub = false;
      continue;
    }

    // Strip any stray HTML tags left over
    const cleanText = tok.replace(/<[^>]+>/g, "");
    if (!cleanText) continue;

    let m: RegExpExecArray | null;
    khmerRegex.lastIndex = 0;
    while ((m = khmerRegex.exec(cleanText)) !== null) {
      const khmerPart = m[1];
      const otherPart = m[2];
      const partText = khmerPart || otherPart;
      if (!partText) continue;

      const isKhmer = !!khmerPart;
      runs.push(
        new TextRun({
          text: partText,
          font: isKhmer
            ? { name: khmerFont, cs: khmerFont, ascii: khmerFont, hAnsi: khmerFont }
            : { name: latinFont, ascii: latinFont, hAnsi: latinFont, cs: khmerFont },
          size,
          bold: isBold,
          italics: isItalics,
          color: opts.color ? opts.color.replace(/^#/, "") : undefined,
          superScript: isSuper || undefined,
          subScript: isSub || undefined,
        })
      );
    }
  }

  return runs;
}

/**
 * Regex matching math/physics formulas inside plain or LaTeX-delimited Khmer text:
 * 1. Explicit LaTeX delimiters: $$...$$, $...$, \[...\], \(...\)
 * 2. Bare LaTeX commands: \frac{...}{...}, \sqrt[n]{...}, \sqrt{...}
 * 3. Plain-text physics/algebra equations without `$`, e.g.:
 *      T = t + 273
 *      t = T - 273
 *      T = t × 273
 *      T = t / 273
 *      F = 1.8t + 32
 *      t = (F - 32) / 1.8
 *      V = I × R
 *      v = d / t
 *      x^2 - 5x + 6 = 0
 * 4. Standalone expressions with powers, subscripts, or radicals:
 *      x^2, 10^{-3}, H_2O, CO_2, √2, √(a+b), m/s^2
 */
const MATH_SEGMENT_REGEX = new RegExp(
  [
    // 1. Explicit LaTeX delimiters
    "\\$\\$[\\s\\S]+?\\$\\$",
    "\\$(?!\\s)[^$\\n]+?(?<!\\s)\\$",
    "\\\\\\[[\\s\\S]+?\\\\\\]",
    "\\\\\\([\\s\\S]+?\\\\\\)",
    // 2. Bare LaTeX fraction or radical
    "\\\\frac\\{[^{}]+\\}\\{[^{}]+\\}",
    "\\\\sqrt(?:\\[[^\\]]+\\])?\\{[^{}]+\\}",
    // 3. Plain-text equation with relational operator (=, ≈, ≤, ≥, ≠) linking math expressions (no Khmer chars)
    "(?<![\\w\\u1780-\\u17FF])(?:[A-Za-zΔαβγθωΩλμρπ][A-Za-z0-9_^{}()°º]*|\\d+(?:\\.\\d+)?(?:\\s*[A-Za-z°º][A-Za-z0-9_^{}]*)?|\\([A-Za-z0-9Δπ+\\-−×·*/÷.\\s^_{}]+\\))(?:\\s*[+\\-−×·*/÷]\\s*(?:[A-Za-z0-9ΔαβγθωΩλμρπ_^{}()°.]+|\\([A-Za-z0-9Δπ+\\-−×·*/÷.\\s^_{}]+\\)))*\\s*[=≈≤≥≠]\\s*(?:[-−+]?\\s*(?:[A-Za-z0-9ΔαβγθωΩλμρπ_^{}()°.]+|\\([A-Za-z0-9Δπ+\\-−×·*/÷.\\s^_{}]+\\)))(?:\\s*(?:[+\\-−×·*/÷=≈≤≥≠])\\s*(?:[A-Za-z0-9ΔαβγθωΩλμρπ_^{}()°.]+|\\([A-Za-z0-9Δπ+\\-−×·*/÷.\\s^_{}]+\\)))*",
    // 4. Standalone superscript/subscript/radical expressions (e.g., x^2, 10^3, H_2O, √2, √(x+1))
    "√\\([^)]+\\)|√[A-Za-z0-9]+",
    "(?<![A-Za-z0-9_])(?:[A-Za-z0-9]+(?:\\^(?:\\{[^}]+\\}|[-−+]?[A-Za-z0-9]+)|_(?:\\{[^}]+\\}|[A-Za-z0-9]+))+[A-Za-z0-9]*)",
  ].join("|"),
  "g"
);

function stripMathDelimiters(raw: string): string {
  if (raw.startsWith("$$") && raw.endsWith("$$")) return raw.slice(2, -2).trim();
  if (raw.startsWith("$") && raw.endsWith("$")) return raw.slice(1, -1).trim();
  if (raw.startsWith("\\[") && raw.endsWith("\\]")) return raw.slice(2, -2).trim();
  if (raw.startsWith("\\(") && raw.endsWith("\\)")) return raw.slice(2, -2).trim();
  return raw.trim();
}

/**
 * Checks whether a matched plain-text formula is genuinely mathematical
 * (and not an accidental English word or trailing punctuation).
 */
function isValidFormulaMatch(matchText: string): boolean {
  const trimmed = matchText.trim();
  if (!trimmed) return false;
  // Never wrap Khmer characters inside OMML
  if (/[\u1780-\u17FF]/.test(trimmed)) return false;
  // Explicit LaTeX delimiters or macros are always valid
  if (
    trimmed.startsWith("$") ||
    trimmed.startsWith("\\(") ||
    trimmed.startsWith("\\[") ||
    trimmed.includes("\\frac") ||
    trimmed.includes("\\sqrt") ||
    trimmed.includes("√")
  ) {
    return true;
  }
  // Equations with =, ≈, ≤, ≥, ≠ must have at least one letter or operator/number on both sides
  if (/[=≈≤≥≠]/.test(trimmed)) {
    const [lhs, rhs] = trimmed.split(/[=≈≤≥≠]/);
    if (!lhs?.trim() || !rhs?.trim()) return false;
    // Skip URL query params like `v=123` or `id=abc`
    if (/^(?:id|v|t|q|p|key|tab|lang|room|class)=/i.test(trimmed) && !/[+\-−×·*/÷\d]/.test(lhs)) {
      // Allow single physics variables like `t = T - 273` or `t = 25` or `v = d / t`
      if (!/\s/.test(trimmed) && /^[a-z]{2,}=/i.test(trimmed)) return false;
    }
    return true;
  }
  // Superscript or subscript tokens (x^2, H_2O, 10^3)
  if (/[\^_]/.test(trimmed)) {
    // Skip snake_case identifiers like `fill_blank` or `true_false`
    if (/^[a-z]+_[a-z]+$/i.test(trimmed) && !/\d/.test(trimmed)) {
      // Allow short physics subscripts like `v_x`, `T_c`, `F_g` (1 char before/after underscore)
      const parts = trimmed.split("_");
      if (parts.length === 2 && parts[0].length <= 2 && parts[1].length <= 2) {
        return true;
      }
      return false;
    }
    return true;
  }
  return false;
}

/**
 * Converts mixed Khmer/Latin/Math/Physics text into an array of native `docx`
 * paragraph children (`TextRun | DocxMath`), where every formula becomes a real,
 * editable Microsoft Word Equation (`<m:oMath>`), variables render in italics,
 * numbers & units render upright, and MoEYS physics notation is enforced.
 */
export function convertFormulaTextToDocxChildren(
  rawText: string,
  opts: DocxTextStyleOptions = {}
): Array<TextRun | DocxMath> {
  if (!rawText) return [];

  // 1. Enforce official Cambodian MoEYS physics formula notation first
  const normalizedText = normalizeMoeysFormulas(String(rawText));

  // 2. Normalize HTML <br> to spaces for inline text runs (caller splits multiline paragraphs)
  const cleanLine = normalizedText
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"');

  const children: Array<TextRun | DocxMath> = [];
  const mathStyle = {
    size: opts.size || 22,
    bold: !!opts.bold,
    color: opts.color,
  };

  let lastIndex = 0;
  MATH_SEGMENT_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = MATH_SEGMENT_REGEX.exec(cleanLine)) !== null) {
    let matchedRaw = match[0];
    const startIdx = match.index;

    // Trim trailing sentence punctuation (e.g., `.`, `,`, `?`, `;`, `:`) outside explicit `$`
    let trailingPunct = "";
    if (!matchedRaw.startsWith("$") && !matchedRaw.startsWith("\\(") && !matchedRaw.startsWith("\\[")) {
      const punctMatch = matchedRaw.match(/([.,?;:]+)$/);
      if (punctMatch) {
        trailingPunct = punctMatch[1];
        matchedRaw = matchedRaw.slice(0, -trailingPunct.length);
      }
    }

    if (!isValidFormulaMatch(matchedRaw)) {
      continue;
    }

    // Emit preceding plain Khmer/Latin text
    if (startIdx > lastIndex) {
      const before = cleanLine.slice(lastIndex, startIdx);
      children.push(...buildStyledPlainTextRuns(before, opts));
    }

    // Emit native Word OMML Equation (<m:oMath>)
    const exprBody = stripMathDelimiters(matchedRaw);
    if (exprBody) {
      children.push(createOmmlEquation(exprBody, mathStyle));
    }

    if (trailingPunct) {
      children.push(...buildStyledPlainTextRuns(trailingPunct, opts));
    }

    lastIndex = match.index + match[0].length;
  }

  // Emit any remaining trailing text
  if (lastIndex < cleanLine.length) {
    children.push(...buildStyledPlainTextRuns(cleanLine.slice(lastIndex), opts));
  }

  return children.length > 0 ? children : buildStyledPlainTextRuns(cleanLine, opts);
}
