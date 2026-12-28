/**
 * Browser-safe static MuMax3 (.mx3) lexer, recursive-descent arithmetic evaluator,
 * and parameter extractor without any dynamic code execution.
 *
 * Capabilities:
 * - Strips line (`//`) and multi-line block (`/* ... *\/`) comments while preserving
 *   exact 1-based source line numbers across LF, CRLF, and CR line endings.
 * - Evaluates scalar arithmetic (`+`, `-`, `*`, `/`, unary `+`/`-`, parentheses,
 *   scientific notation, built-in `pi`, and previously resolved user scalar variables)
 *   with strict division-by-zero, float64 overflow, and `-0` guards.
 * - Evaluates `vector(e1, e2, e3)` 3-tuples and `true`/`false` booleans.
 * - Extracts standard MuMax3 grid, material, thermal, solver, spintronics, and region
 *   statements case-insensitively while recording all `DefRegion` and `.SetRegion` calls.
 * - Never guesses control flow: skips `for` loops, `if`/`else` chains, scoped `{ ... }`
 *   blocks, runtime commands, unsupported calls, and unresolved expressions with explicit
 *   1-based line numbers and categorized skip reasons.
 */

import { isFiniteNumber, normalizeZero, type Vector3Tuple } from './types.ts';

export type Mx3SkippedKind =
    | 'control-flow'
    | 'runtime-command'
    | 'unsupported-expression'
    | 'region-override'
    | 'evaluation-error'
    | 'syntax-error';

export type Mx3SkipReason =
    | 'control-flow-for'
    | 'control-flow-if'
    | 'control-flow-block'
    | 'runtime-command'
    | 'unsupported-call'
    | 'region-scoped-override'
    | 'unresolved-identifier'
    | 'division-by-zero'
    | 'arithmetic-overflow'
    | 'type-mismatch'
    | 'invalid-argument'
    | 'syntax-error';

export interface Mx3SkippedStatement {
    line: number;
    statement: string;
    kind: Mx3SkippedKind;
    reason: Mx3SkipReason;
    detail: string;
}

export interface Mx3ArithmeticEvalResult {
    ok: boolean;
    value: number | null;
    reason?: Mx3SkipReason;
    error?: string;
}

export interface Mx3ScalarEntry {
    value: number;
    line: number;
    expression: string;
}

export interface Mx3VectorEntry {
    value: Vector3Tuple;
    line: number;
    expression: string;
}

export interface Mx3BooleanEntry {
    value: boolean;
    line: number;
    expression: string;
}

export type Mx3FixedLayerPosition = 'FIXEDLAYER_TOP' | 'FIXEDLAYER_BOTTOM';

export interface Mx3FixedLayerPositionEntry {
    value: Mx3FixedLayerPosition;
    line: number;
    expression: string;
}

export interface Mx3GridEntry {
    Nx: number;
    Ny: number;
    Nz: number;
    line: number;
}

export interface Mx3CellSizeEntry {
    dx: number;
    dy: number;
    dz: number;
    line: number;
}

export interface Mx3PbcEntry {
    rx: number;
    ry: number;
    rz: number;
    line: number;
}

export interface Mx3DynamicExcitationEntry {
    kind: 'sinc' | 'harmonic' | 'time-dependent';
    staticBias: Vector3Tuple;
    rfAmplitude?: number;
    fMaxHz?: number;
    t0Sec?: number;
    line: number;
    expression: string;
}

export interface Mx3DefRegionRecord {
    regionId: number;
    shapeExpression: string;
    line: number;
}

export interface Mx3SetRegionRecord {
    parameter: string;
    canonicalParameter: string | null;
    regionId: number;
    valueExpression: string;
    scalarValue: number | null;
    vectorValue: Vector3Tuple | null;
    booleanValue: boolean | null;
    line: number;
}

export interface Mx3VariableRecord {
    name: string;
    value: number | Vector3Tuple | boolean;
    kind: 'scalar' | 'vector' | 'boolean';
    line: number;
    operator: ':=' | '=';
}

export interface Mx3ExtractedParameters {
    grid?: Mx3GridEntry;
    cellSize?: Mx3CellSizeEntry;
    pbc?: Mx3PbcEntry;
    Msat?: Mx3ScalarEntry;
    Aex?: Mx3ScalarEntry;
    Ku1?: Mx3ScalarEntry;
    Kc1?: Mx3ScalarEntry;
    anisU?: Mx3VectorEntry;
    Dind?: Mx3ScalarEntry;
    Dbulk?: Mx3ScalarEntry;
    alpha?: Mx3ScalarEntry;
    GammaLL?: Mx3ScalarEntry;
    Temp?: Mx3ScalarEntry;
    FixDt?: Mx3ScalarEntry;
    MaxDt?: Mx3ScalarEntry;
    MinDt?: Mx3ScalarEntry;
    MaxErr?: Mx3ScalarEntry;
    SetSolver?: Mx3ScalarEntry;
    ThermSeed?: Mx3ScalarEntry;
    B_ext?: Mx3VectorEntry;
    J?: Mx3VectorEntry;
    Pol?: Mx3ScalarEntry;
    xi?: Mx3ScalarEntry;
    FixedLayer?: Mx3VectorEntry;
    FixedLayerPosition?: Mx3FixedLayerPositionEntry;
    FreeLayerThickness?: Mx3ScalarEntry;
    Lambda?: Mx3ScalarEntry;
    EpsilonPrime?: Mx3ScalarEntry;
    DisableZhangLiTorque?: Mx3BooleanEntry;
    DisableSlonczewskiTorque?: Mx3BooleanEntry;
    EnableDemag?: Mx3BooleanEntry;
    EdgeSmooth?: Mx3ScalarEntry;
    dynamicExcitation?: Mx3DynamicExcitationEntry;
    tableAutoSaveDt?: Mx3ScalarEntry;
    runDuration?: Mx3ScalarEntry;
    defRegions: Mx3DefRegionRecord[];
    setRegions: Mx3SetRegionRecord[];
    hasCustomFieldTerm: boolean;
}

export interface Mx3ParseResult {
    extracted: Mx3ExtractedParameters;
    /** Case-preserved user scalar variables resolved at top level. */
    scalars: Record<string, number>;
    /** Full ordered log of user variable declarations and reassignments. */
    variables: Mx3VariableRecord[];
    /** All skipped control-flow blocks, runtime commands, region overrides, and errors. */
    skipped: Mx3SkippedStatement[];
}

// ---------------------------------------------------------------------------
// Internal Lexer
// ---------------------------------------------------------------------------

type TokenType =
    | 'ident'
    | 'number'
    | 'bad-number'
    | 'string'
    | 'op'
    | 'lparen'
    | 'rparen'
    | 'lbrace'
    | 'rbrace'
    | 'lbracket'
    | 'rbracket'
    | 'comma'
    | 'dot'
    | 'semi'
    | 'newline'
    | 'unknown'
    | 'eof';

interface Token {
    type: TokenType;
    value: string;
    line: number;
    startOffset: number;
    endOffset: number;
}

interface LexOutput {
    tokens: Token[];
    lexErrors: Mx3SkippedStatement[];
}

function isAsciiDigit(ch: string): boolean {
    return ch >= '0' && ch <= '9';
}

function isIdentStart(ch: string): boolean {
    return (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';
}

function isIdentPart(ch: string): boolean {
    return isIdentStart(ch) || isAsciiDigit(ch);
}

const MAX_SNIPPET_SCAN_CHARS = 4096;

function compactRange(
    source: string,
    startOffset: number,
    endOffset: number,
    maxLen: number = 140,
): string {
    const start = Math.max(0, startOffset);
    const end = Math.min(source.length, endOffset);
    const scanLimit = Math.min(end, start + Math.max(MAX_SNIPPET_SCAN_CHARS, maxLen * 8));
    let out = '';
    let pendingSpace = false;
    let idx = start;

    while (idx < scanLimit) {
        const code = source.charCodeAt(idx);
        const isWs =
            code === 32 ||
            code === 9 ||
            code === 10 ||
            code === 13 ||
            code === 11 ||
            code === 12 ||
            (code >= 160 && /\s/.test(source[idx]!));
        if (isWs) {
            if (out.length > 0) {
                pendingSpace = true;
            }
            idx++;
            continue;
        }
        if (pendingSpace) {
            if (out.length + 1 > maxLen) {
                return `${out.slice(0, maxLen - 3)}...`;
            }
            out += ' ';
            pendingSpace = false;
        }
        out += source[idx]!;
        idx++;
        if (out.length > maxLen) {
            return `${out.slice(0, maxLen - 3)}...`;
        }
    }

    if (idx < end) {
        if (out.length === 0) {
            return '...';
        }
        if (out.length > maxLen - 3) {
            return `${out.slice(0, maxLen - 3)}...`;
        }
        return `${out}...`;
    }

    return out;
}

function tokenizeMx3(source: string): LexOutput {
    const tokens: Token[] = [];
    const lexErrors: Mx3SkippedStatement[] = [];
    const len = source.length;
    let pos = 0;
    let line = 1;

    while (pos < len) {
        const ch = source[pos]!;

        // Horizontal whitespace
        if (ch === ' ' || ch === '\t' || ch === '\v' || ch === '\f') {
            pos++;
            continue;
        }

        // Line endings (CRLF, LF, CR)
        if (ch === '\r' || ch === '\n') {
            const start = pos;
            const tokLine = line;
            if (ch === '\r' && pos + 1 < len && source[pos + 1] === '\n') {
                pos += 2;
            } else {
                pos++;
            }
            line++;
            tokens.push({
                type: 'newline',
                value: '\n',
                line: tokLine,
                startOffset: start,
                endOffset: pos,
            });
            continue;
        }

        // Line comments `// ...` and block comments `/* ... */`
        if (ch === '/' && pos + 1 < len) {
            const next = source[pos + 1]!;
            if (next === '/') {
                pos += 2;
                while (pos < len && source[pos] !== '\r' && source[pos] !== '\n') {
                    pos++;
                }
                continue;
            }
            if (next === '*') {
                const commentStartLine = line;
                const commentStartOffset = pos;
                pos += 2;
                let closed = false;
                while (pos < len) {
                    const c = source[pos]!;
                    if (c === '*' && pos + 1 < len && source[pos + 1] === '/') {
                        pos += 2;
                        closed = true;
                        break;
                    }
                    if (c === '\r') {
                        if (pos + 1 < len && source[pos + 1] === '\n') {
                            pos += 2;
                        } else {
                            pos++;
                        }
                        line++;
                    } else if (c === '\n') {
                        pos++;
                        line++;
                    } else {
                        pos++;
                    }
                }
                if (!closed) {
                    lexErrors.push({
                        line: commentStartLine,
                        statement: compactRange(source, commentStartOffset, len),
                        kind: 'syntax-error',
                        reason: 'syntax-error',
                        detail: 'Unterminated multi-line block comment (missing */).',
                    });
                }
                continue;
            }
        }

        // Double-quoted or raw backtick string literals
        if (ch === '"' || ch === '`') {
            const quote = ch;
            const start = pos;
            const startLine = line;
            pos++;
            let closed = false;
            while (pos < len) {
                const c = source[pos]!;
                if (
                    quote === '"' &&
                    c === '\\' &&
                    pos + 1 < len &&
                    source[pos + 1] !== '\r' &&
                    source[pos + 1] !== '\n'
                ) {
                    pos += 2;
                    continue;
                }
                if (c === quote) {
                    pos++;
                    closed = true;
                    break;
                }
                if (c === '\r') {
                    if (quote === '"') {
                        break;
                    }
                    if (pos + 1 < len && source[pos + 1] === '\n') {
                        pos += 2;
                    } else {
                        pos++;
                    }
                    line++;
                } else if (c === '\n') {
                    if (quote === '"') {
                        break;
                    }
                    pos++;
                    line++;
                } else {
                    pos++;
                }
            }
            tokens.push({
                type: closed ? 'string' : 'unknown',
                value: source.slice(start, pos),
                line: startLine,
                startOffset: start,
                endOffset: pos,
            });
            continue;
        }

        // Numeric literals: 123, 1.5, .5, 100., 1.5e-11
        if (isAsciiDigit(ch) || (ch === '.' && pos + 1 < len && isAsciiDigit(source[pos + 1]!))) {
            const start = pos;
            const tokLine = line;
            let malformed = false;

            while (pos < len && isAsciiDigit(source[pos]!)) {
                pos++;
            }
            if (pos < len && source[pos] === '.') {
                pos++;
                while (pos < len && isAsciiDigit(source[pos]!)) {
                    pos++;
                }
            }
            if (pos < len && (source[pos] === 'e' || source[pos] === 'E')) {
                pos++;
                if (pos < len && (source[pos] === '+' || source[pos] === '-')) {
                    pos++;
                }
                const expDigitsStart = pos;
                while (pos < len && isAsciiDigit(source[pos]!)) {
                    pos++;
                }
                if (pos === expDigitsStart) {
                    malformed = true;
                }
            }
            // Guard trailing identifier characters stuck onto a number like `12abc`
            if (pos < len && isIdentStart(source[pos]!)) {
                malformed = true;
                while (pos < len && isIdentPart(source[pos]!)) {
                    pos++;
                }
            }

            tokens.push({
                type: malformed ? 'bad-number' : 'number',
                value: source.slice(start, pos),
                line: tokLine,
                startOffset: start,
                endOffset: pos,
            });
            continue;
        }

        // Identifiers
        if (isIdentStart(ch)) {
            const start = pos;
            const tokLine = line;
            pos++;
            while (pos < len && isIdentPart(source[pos]!)) {
                pos++;
            }
            tokens.push({
                type: 'ident',
                value: source.slice(start, pos),
                line: tokLine,
                startOffset: start,
                endOffset: pos,
            });
            continue;
        }

        // Two-character operators
        if (pos + 1 < len) {
            const two = source.slice(pos, pos + 2);
            if (
                two === ':=' ||
                two === '==' ||
                two === '!=' ||
                two === '<=' ||
                two === '>=' ||
                two === '&&' ||
                two === '||' ||
                two === '+=' ||
                two === '-=' ||
                two === '*=' ||
                two === '/='
            ) {
                tokens.push({
                    type: 'op',
                    value: two,
                    line,
                    startOffset: pos,
                    endOffset: pos + 2,
                });
                pos += 2;
                continue;
            }
        }

        // Single-character punctuation and operators
        const start = pos;
        pos++;
        switch (ch) {
            case '(':
                tokens.push({ type: 'lparen', value: ch, line, startOffset: start, endOffset: pos });
                break;
            case ')':
                tokens.push({ type: 'rparen', value: ch, line, startOffset: start, endOffset: pos });
                break;
            case '{':
                tokens.push({ type: 'lbrace', value: ch, line, startOffset: start, endOffset: pos });
                break;
            case '}':
                tokens.push({ type: 'rbrace', value: ch, line, startOffset: start, endOffset: pos });
                break;
            case '[':
                tokens.push({ type: 'lbracket', value: ch, line, startOffset: start, endOffset: pos });
                break;
            case ']':
                tokens.push({ type: 'rbracket', value: ch, line, startOffset: start, endOffset: pos });
                break;
            case ',':
                tokens.push({ type: 'comma', value: ch, line, startOffset: start, endOffset: pos });
                break;
            case '.':
                tokens.push({ type: 'dot', value: ch, line, startOffset: start, endOffset: pos });
                break;
            case ';':
                tokens.push({ type: 'semi', value: ch, line, startOffset: start, endOffset: pos });
                break;
            case '+':
            case '-':
            case '*':
            case '/':
            case '=':
            case '<':
            case '>':
            case '!':
                tokens.push({ type: 'op', value: ch, line, startOffset: start, endOffset: pos });
                break;
            default:
                tokens.push({ type: 'unknown', value: ch, line, startOffset: start, endOffset: pos });
                break;
        }
    }

    tokens.push({
        type: 'eof',
        value: '',
        line,
        startOffset: len,
        endOffset: len,
    });

    return { tokens, lexErrors };
}

// ---------------------------------------------------------------------------
// Recursive-Descent Scalar Arithmetic Evaluator
// ---------------------------------------------------------------------------

interface UserVarValue {
    name: string;
    kind: 'scalar' | 'vector' | 'boolean';
    scalar?: number;
    vector?: Vector3Tuple;
    boolean?: boolean;
}

const MAX_EXPR_PAREN_DEPTH = 256;

/**
 * Standard MuMax3 built-in read-only scalar/enum constants verified against upstream
 * `mumax3-hip` (`engine/save.go:25-29,135-142`, `engine/torque.go:40-41,93-95`,
 * `engine/regions.go:17`, `engine/util.go:27`, `mag/constants.go:6`, `script/stdlib.go:74`).
 * Cannot be shadowed by user variables.
 */
const MUMAX3_RESERVED_SCALAR_CONSTANTS: Readonly<Record<string, number>> = {
    pi: Math.PI,
    mu0: 4 * Math.PI * 1e-7,
    nregion: 256,
    ovf1_text: 1,
    ovf1_binary: 2,
    ovf2_text: 3,
    ovf2_binary: 4,
    dump: 5,
    fixedlayer_top: 1,
    fixedlayer_bottom: 2,
};

/**
 * Standard MuMax3 Runge-Kutta / Backward-Euler solver IDs (`engine/run.go:60-68`:
 * -1=BackwardEuler, 1=Euler, 2=Heun, 3=Bogacki-Shampine/RK23, 4=RungeKutta/RK4,
 * 5=Dormand-Prince/RK45, 6=Fehlberg/RK56).
 * Resolved as built-in fallback identifiers if not shadowed by a user variable.
 */
const MUMAX3_SOLVER_SCALAR_CONSTANTS: Readonly<Record<string, number>> = {
    backward_euler: -1,
    backwardeuler: -1,
    euler: 1,
    heun: 2,
    bogackishampine: 3,
    rk23: 3,
    rungekutta: 4,
    rk4: 4,
    dormandprince: 5,
    rk45: 5,
    fehlberg: 6,
    rk56: 6,
};

/**
 * IEEE-754 double-precision error function `erf(x)` and complementary `erfc(x)`
 * matching Go `math.Erf` / `math.Erfc` (`script/stdlib.go:28-29`) without external deps.
 */
function erfFloat64(x: number): number {
    if (Number.isNaN(x)) return Number.NaN;
    if (x === 0) return 0;
    if (!Number.isFinite(x)) return x > 0 ? 1 : -1;
    const sign = x < 0 ? -1 : 1;
    const ax = Math.abs(x);
    if (ax <= 3.0) {
        // Convergent Maclaurin series: erf(z) = (2 / sqrt(pi)) * sum_{n=0}^N (-1)^n z^(2n+1) / (n! (2n+1))
        const x2 = ax * ax;
        let term = ax;
        let sum = ax;
        for (let n = 1; n <= 42; n++) {
            term *= -x2 / n;
            const contrib = term / (2 * n + 1);
            sum += contrib;
            if (Math.abs(contrib) <= Math.abs(sum) * 1e-16) {
                break;
            }
        }
        return sign * (2 / Math.sqrt(Math.PI)) * sum;
    }
    return sign * (1 - erfcPositiveLarge(ax));
}

function erfcPositiveLarge(ax: number): number {
    if (ax >= 27) return 0;
    // Laplace continued fraction for erfc(ax), ax > 3:
    // erfc(x) = (exp(-x^2) / sqrt(pi)) * (1 / (x + (1/2) / (x + 1 / (x + (3/2) / (x + ...)))))
    let cf = ax;
    for (let k = 32; k >= 1; k--) {
        cf = ax + (0.5 * k) / cf;
    }
    return (Math.exp(-ax * ax) / Math.sqrt(Math.PI)) / cf;
}

function erfcFloat64(x: number): number {
    if (Number.isNaN(x)) return Number.NaN;
    if (!Number.isFinite(x)) return x > 0 ? 0 : 2;
    if (x >= 3.0) return erfcPositiveLarge(x);
    if (x <= -3.0) return 2 - erfcPositiveLarge(-x);
    return 1 - erfFloat64(x);
}

/**
 * Pure deterministic unary scalar math functions exposed by upstream MuMax3
 * (`script/stdlib.go:18-68` and `engine/util.go:25,159-168`).
 */
const MUMAX3_STDLIB_UNARY_SCALAR_FUNCS: Readonly<Record<string, (x: number) => number>> = {
    abs: Math.abs,
    acos: Math.acos,
    acosh: Math.acosh,
    asin: Math.asin,
    asinh: Math.asinh,
    atan: Math.atan,
    atanh: Math.atanh,
    cbrt: Math.cbrt,
    ceil: Math.ceil,
    cos: Math.cos,
    cosh: Math.cosh,
    erf: erfFloat64,
    erfc: erfcFloat64,
    exp: Math.exp,
    exp2: (x) => Math.pow(2, x),
    expm1: Math.expm1,
    floor: Math.floor,
    heaviside: (x) => (x > 0 ? 1 : x < 0 ? 0 : 0.5),
    ilogb: (x) => (x === 0 ? Number.NaN : Math.floor(Math.log2(Math.abs(x)))),
    log: Math.log,
    log10: Math.log10,
    log1p: Math.log1p,
    log2: Math.log2,
    logb: (x) => (x === 0 ? -Infinity : Math.floor(Math.log2(Math.abs(x)))),
    norm: (x) => (1 / Math.sqrt(2 * Math.PI)) * Math.exp(-0.5 * x * x),
    pow10: (x) => Math.pow(10, x),
    sign: (x) => (x > 0 ? 1 : x < 0 ? -1 : 0),
    sin: Math.sin,
    sinc: (x) => (x === 0 ? 1 : Math.sin(x) / x),
    sinh: Math.sinh,
    sqrt: Math.sqrt,
    tan: Math.tan,
    tanh: Math.tanh,
    trunc: Math.trunc,
};

/**
 * Pure deterministic binary scalar math functions exposed by upstream MuMax3
 * (`script/stdlib.go:52-61`).
 */
const MUMAX3_STDLIB_BINARY_SCALAR_FUNCS: Readonly<Record<string, (x: number, y: number) => number>> = {
    atan2: Math.atan2,
    hypot: Math.hypot,
    ldexp: (frac, exp) => (Number.isSafeInteger(exp) ? frac * Math.pow(2, exp) : Number.NaN),
    max: Math.max,
    min: Math.min,
    mod: (x, y) => (y === 0 ? Number.NaN : x % y),
    pow: Math.pow,
    remainder: (x, y) => {
        if (y === 0) return Number.NaN;
        const n = Math.round(x / y);
        return x - n * y;
    },
};

class ScalarExpressionParser {
    private readonly tokens: readonly Token[];
    private idx: number;
    private readonly endIdx: number;
    private readonly varsLower: ReadonlyMap<string, UserVarValue>;
    private parenDepth: number;

    constructor(
        tokens: readonly Token[],
        startIdx: number,
        endIdx: number,
        varsLower: ReadonlyMap<string, UserVarValue>,
    ) {
        this.tokens = tokens;
        this.idx = startIdx;
        this.endIdx = endIdx;
        this.varsLower = varsLower;
        this.parenDepth = 0;
    }

    private skipNewlines(): void {
        while (this.idx < this.endIdx && this.tokens[this.idx]!.type === 'newline') {
            this.idx++;
        }
    }

    private peek(): Token | null {
        this.skipNewlines();
        if (this.idx >= this.endIdx) {
            return null;
        }
        return this.tokens[this.idx]!;
    }

    private consume(): Token | null {
        const tok = this.peek();
        if (tok !== null) {
            this.idx++;
        }
        return tok;
    }

    evaluateFull(): Mx3ArithmeticEvalResult {
        const first = this.peek();
        if (first === null || first.type === 'eof') {
            return {
                ok: false,
                value: null,
                reason: 'syntax-error',
                error: 'Empty arithmetic expression',
            };
        }
        const res = this.parseAddSub();
        if (!res.ok) {
            return res;
        }
        const trailing = this.peek();
        if (trailing !== null && trailing.type !== 'eof') {
            return {
                ok: false,
                value: null,
                reason: 'syntax-error',
                error: `Unexpected token '${trailing.value}' in arithmetic expression`,
            };
        }
        return res;
    }

    private parseAddSub(): Mx3ArithmeticEvalResult {
        const left = this.parseMulDiv();
        if (!left.ok || left.value === null) {
            return left;
        }

        let acc: number = left.value;
        while (true) {
            const tok = this.peek();
            if (tok === null || tok.type !== 'op' || (tok.value !== '+' && tok.value !== '-')) {
                break;
            }
            this.consume();
            const right = this.parseMulDiv();
            if (!right.ok || right.value === null) {
                return right;
            }
            const raw = tok.value === '+' ? acc + right.value : acc - right.value;
            if (!Number.isFinite(raw)) {
                return {
                    ok: false,
                    value: null,
                    reason: 'arithmetic-overflow',
                    error: 'Addition or subtraction overflowed IEEE-754 float64 precision',
                };
            }
            acc = normalizeZero(raw);
        }

        return { ok: true, value: acc };
    }

    private parseMulDiv(): Mx3ArithmeticEvalResult {
        const left = this.parseUnary();
        if (!left.ok || left.value === null) {
            return left;
        }

        let acc: number = left.value;
        while (true) {
            const tok = this.peek();
            if (tok === null || tok.type !== 'op' || (tok.value !== '*' && tok.value !== '/')) {
                break;
            }
            this.consume();
            const right = this.parseUnary();
            if (!right.ok || right.value === null) {
                return right;
            }
            if (tok.value === '/') {
                if (right.value === 0) {
                    return {
                        ok: false,
                        value: null,
                        reason: 'division-by-zero',
                        error: 'Division by zero in static arithmetic expression',
                    };
                }
                const quotient = acc / right.value;
                if (!Number.isFinite(quotient)) {
                    return {
                        ok: false,
                        value: null,
                        reason: 'arithmetic-overflow',
                        error: 'Division overflowed IEEE-754 float64 precision',
                    };
                }
                acc = normalizeZero(quotient);
            } else {
                const product = acc * right.value;
                if (!Number.isFinite(product)) {
                    return {
                        ok: false,
                        value: null,
                        reason: 'arithmetic-overflow',
                        error: 'Multiplication overflowed IEEE-754 float64 precision',
                    };
                }
                acc = normalizeZero(product);
            }
        }

        return { ok: true, value: acc };
    }

    private parseUnary(): Mx3ArithmeticEvalResult {
        let negate = false;
        while (true) {
            const tok = this.peek();
            if (tok !== null && tok.type === 'op' && (tok.value === '+' || tok.value === '-')) {
                this.consume();
                if (tok.value === '-') {
                    negate = !negate;
                }
            } else {
                break;
            }
        }
        const operand = this.parsePrimary();
        if (!operand.ok || operand.value === null) {
            return operand;
        }
        const signed = negate ? -operand.value : operand.value;
        return { ok: true, value: normalizeZero(signed) };
    }

    private parsePrimary(): Mx3ArithmeticEvalResult {
        const tok = this.consume();
        if (tok === null || tok.type === 'eof') {
            return {
                ok: false,
                value: null,
                reason: 'syntax-error',
                error: 'Unexpected end of arithmetic expression',
            };
        }

        if (tok.type === 'bad-number') {
            return {
                ok: false,
                value: null,
                reason: 'syntax-error',
                error: `Malformed numeric literal '${tok.value}'`,
            };
        }

        if (tok.type === 'number') {
            const parsed = Number(tok.value);
            if (!Number.isFinite(parsed)) {
                return {
                    ok: false,
                    value: null,
                    reason: 'arithmetic-overflow',
                    error: `Numeric literal '${tok.value}' exceeds IEEE-754 float64 range`,
                };
            }
            return { ok: true, value: normalizeZero(parsed) };
        }

        if (tok.type === 'lparen') {
            if (this.parenDepth >= MAX_EXPR_PAREN_DEPTH) {
                return {
                    ok: false,
                    value: null,
                    reason: 'syntax-error',
                    error: `Parenthesis nesting exceeds maximum static depth (${MAX_EXPR_PAREN_DEPTH})`,
                };
            }
            this.parenDepth++;
            const inner = this.parseAddSub();
            this.parenDepth--;
            if (!inner.ok) {
                return inner;
            }
            const closing = this.consume();
            if (closing === null || closing.type !== 'rparen') {
                return {
                    ok: false,
                    value: null,
                    reason: 'syntax-error',
                    error: 'Missing closing parenthesis ) in arithmetic expression',
                };
            }
            return inner;
        }

        if (tok.type === 'ident') {
            const lower = tok.value.toLowerCase();
            const next = this.peek();
            if (next !== null && next.type === 'lparen') {
                const unaryFn = Object.prototype.hasOwnProperty.call(
                    MUMAX3_STDLIB_UNARY_SCALAR_FUNCS,
                    lower,
                )
                    ? MUMAX3_STDLIB_UNARY_SCALAR_FUNCS[lower]!
                    : undefined;
                const binaryFn = Object.prototype.hasOwnProperty.call(
                    MUMAX3_STDLIB_BINARY_SCALAR_FUNCS,
                    lower,
                )
                    ? MUMAX3_STDLIB_BINARY_SCALAR_FUNCS[lower]!
                    : undefined;

                if (unaryFn === undefined && binaryFn === undefined) {
                    return {
                        ok: false,
                        value: null,
                        reason: 'unsupported-call',
                        error: `Unsupported function call '${tok.value}(...)' in static scalar expression`,
                    };
                }

                if (this.parenDepth >= MAX_EXPR_PAREN_DEPTH) {
                    return {
                        ok: false,
                        value: null,
                        reason: 'syntax-error',
                        error: `Parenthesis nesting exceeds maximum static depth (${MAX_EXPR_PAREN_DEPTH})`,
                    };
                }

                this.consume(); // consume '('
                this.parenDepth++;
                const args: number[] = [];
                const afterOpen = this.peek();
                if (afterOpen !== null && afterOpen.type === 'rparen') {
                    this.consume();
                    this.parenDepth--;
                    return {
                        ok: false,
                        value: null,
                        reason: 'invalid-argument',
                        error: `Function '${tok.value}(...)' requires ${unaryFn ? 1 : 2} argument(s), got 0`,
                    };
                }

                while (true) {
                    const argRes = this.parseAddSub();
                    if (!argRes.ok || argRes.value === null) {
                        this.parenDepth--;
                        return argRes;
                    }
                    args.push(argRes.value);
                    const sep = this.consume();
                    if (sep !== null && sep.type === 'rparen') {
                        break;
                    }
                    if (sep === null || sep.type !== 'comma') {
                        this.parenDepth--;
                        return {
                            ok: false,
                            value: null,
                            reason: 'syntax-error',
                            error: `Expected ',' or ')' in call to '${tok.value}(...)'`,
                        };
                    }
                    const maybeClose = this.peek();
                    if (maybeClose !== null && maybeClose.type === 'rparen') {
                        this.consume();
                        break;
                    }
                }
                this.parenDepth--;

                const expectedArity = unaryFn !== undefined ? 1 : 2;
                if (args.length !== expectedArity) {
                    return {
                        ok: false,
                        value: null,
                        reason: 'invalid-argument',
                        error: `Function '${tok.value}(...)' expects ${expectedArity} argument(s), got ${args.length}`,
                    };
                }

                const rawOut =
                    unaryFn !== undefined ? unaryFn(args[0]!) : binaryFn!(args[0]!, args[1]!);
                if (Number.isNaN(rawOut)) {
                    return {
                        ok: false,
                        value: null,
                        reason: 'invalid-argument',
                        error: `Math domain error in '${tok.value}(...)'`,
                    };
                }
                if (!Number.isFinite(rawOut)) {
                    const isLogPole =
                        ((lower === 'log' ||
                            lower === 'log10' ||
                            lower === 'log2' ||
                            lower === 'logb') &&
                            args[0] === 0) ||
                        (lower === 'log1p' && args[0] === -1) ||
                        (lower === 'atanh' && Math.abs(args[0]!) === 1);
                    return {
                        ok: false,
                        value: null,
                        reason: isLogPole ? 'invalid-argument' : 'arithmetic-overflow',
                        error: isLogPole
                            ? `Singularity in '${tok.value}(...)'`
                            : `Result of '${tok.value}(...)' overflowed IEEE-754 float64 range`,
                    };
                }
                return { ok: true, value: normalizeZero(rawOut) };
            }
            if (next !== null && next.type === 'dot') {
                return {
                    ok: false,
                    value: null,
                    reason: 'unsupported-call',
                    error: `Unsupported method or property access on '${tok.value}' in static expression`,
                };
            }
            if (Object.prototype.hasOwnProperty.call(MUMAX3_RESERVED_SCALAR_CONSTANTS, lower)) {
                return { ok: true, value: normalizeZero(MUMAX3_RESERVED_SCALAR_CONSTANTS[lower]!) };
            }
            if (lower === 'true' || lower === 'false') {
                return {
                    ok: false,
                    value: null,
                    reason: 'type-mismatch',
                    error: `Boolean literal '${tok.value}' cannot be used in scalar arithmetic`,
                };
            }

            const entry = this.varsLower.get(lower);
            if (entry === undefined) {
                if (Object.prototype.hasOwnProperty.call(MUMAX3_SOLVER_SCALAR_CONSTANTS, lower)) {
                    return {
                        ok: true,
                        value: normalizeZero(MUMAX3_SOLVER_SCALAR_CONSTANTS[lower]!),
                    };
                }
                return {
                    ok: false,
                    value: null,
                    reason: 'unresolved-identifier',
                    error: `Unresolved identifier '${tok.value}'`,
                };
            }
            if (entry.kind !== 'scalar' || entry.scalar === undefined) {
                return {
                    ok: false,
                    value: null,
                    reason: 'type-mismatch',
                    error: `Variable '${tok.value}' has ${entry.kind} type, expected scalar`,
                };
            }
            return { ok: true, value: normalizeZero(entry.scalar) };
        }

        return {
            ok: false,
            value: null,
            reason: 'syntax-error',
            error: `Unexpected token '${tok.value}' in arithmetic expression`,
        };
    }
}

/**
 * Evaluates a standalone `.mx3` scalar arithmetic expression safely via recursive descent.
 */
export function evaluateMx3Arithmetic(
    expression: string,
    variables?: Readonly<Record<string, number>>,
): Mx3ArithmeticEvalResult {
    if (typeof expression !== 'string') {
        return {
            ok: false,
            value: null,
            reason: 'syntax-error',
            error: 'Expression must be a string',
        };
    }
    const { tokens, lexErrors } = tokenizeMx3(expression);
    if (lexErrors.length > 0) {
        return {
            ok: false,
            value: null,
            reason: 'syntax-error',
            error: lexErrors[0]!.detail,
        };
    }

    const varsLower = new Map<string, UserVarValue>();
    if (variables !== undefined && variables !== null && typeof variables === 'object') {
        for (const [k, v] of Object.entries(variables)) {
            if (isFiniteNumber(v)) {
                varsLower.set(k.toLowerCase(), {
                    name: k,
                    kind: 'scalar',
                    scalar: normalizeZero(v),
                });
            }
        }
    }

    const parser = new ScalarExpressionParser(tokens, 0, tokens.length - 1, varsLower);
    return parser.evaluateFull();
}

// ---------------------------------------------------------------------------
// MuMax3 Catalog & Value Evaluators
// ---------------------------------------------------------------------------

type ScalarParamKey =
    | 'Msat'
    | 'Aex'
    | 'Ku1'
    | 'Kc1'
    | 'Dind'
    | 'Dbulk'
    | 'alpha'
    | 'GammaLL'
    | 'Temp'
    | 'FixDt'
    | 'MaxDt'
    | 'MinDt'
    | 'MaxErr'
    | 'Pol'
    | 'xi'
    | 'FreeLayerThickness'
    | 'Lambda'
    | 'EpsilonPrime'
    | 'EdgeSmooth';

type VectorParamKey = 'anisU' | 'B_ext' | 'J' | 'FixedLayer';

type BooleanParamKey = 'DisableZhangLiTorque' | 'DisableSlonczewskiTorque' | 'EnableDemag';

const SCALAR_PARAM_MAP: Readonly<Record<string, ScalarParamKey>> = {
    msat: 'Msat',
    aex: 'Aex',
    ku1: 'Ku1',
    kc1: 'Kc1',
    dind: 'Dind',
    dbulk: 'Dbulk',
    alpha: 'alpha',
    gammall: 'GammaLL',
    temp: 'Temp',
    fixdt: 'FixDt',
    maxdt: 'MaxDt',
    mindt: 'MinDt',
    maxerr: 'MaxErr',
    pol: 'Pol',
    xi: 'xi',
    freelayerthickness: 'FreeLayerThickness',
    lambda: 'Lambda',
    epsilonprime: 'EpsilonPrime',
    edgesmooth: 'EdgeSmooth',
};

const VECTOR_PARAM_MAP: Readonly<Record<string, VectorParamKey>> = {
    anisu: 'anisU',
    b_ext: 'B_ext',
    j: 'J',
    fixedlayer: 'FixedLayer',
};

const BOOLEAN_PARAM_MAP: Readonly<Record<string, BooleanParamKey>> = {
    disablezhanglitorque: 'DisableZhangLiTorque',
    disableslonczewskitorque: 'DisableSlonczewskiTorque',
    enabledemag: 'EnableDemag',
};

/**
 * Non-physics MuMax3 I/O, formatting, and scheduling configuration variables
 * assigned via `=` in valid `.mx3` scripts (e.g., `outputFormat = OVF1_TEXT`,
 * `SnapshotFormat = "png"`, `FilenameFormat = "%s_%06d"`).
 */
const BENIGN_IO_CONFIG_VARS: ReadonlySet<string> = new Set([
    'outputformat',
    'ovfformat',
    'snapshotformat',
    'filenameformat',
    'tableprint',
    'headroom',
    'minimizerstop',
    'minimizersamples',
    'demagaccuracy',
    'maxangle',
]);

const BENIGN_RUNTIME_CALLS: ReadonlySet<string> = new Set([
    'run',
    'steps',
    'runwhile',
    'clearpoststeps',
    'exit',
    'minimize',
    'relax',
    'tableadd',
    'tableaddvar',
    'tablesave',
    'tableautosave',
    'tableprint',
    'save',
    'saveas',
    'autosave',
    'snapshot',
    'snapshotas',
    'autosnapshot',
    'snapshotformat',
    'ovfformat',
    'outputformat',
    'filenameformat',
    'print',
    'println',
    'sprint',
    'sprintf',
    'fprintln',
    'flush',
    'sync',
    'pause',
    'expect',
    'expectv',
    'expectb',
    'randseed',
    'redefregion',
    'defregioncell',
    'removecustomfields',
    'removecustomenergies',
    'shift',
    'crop',
    'croplayer',
    'cropregion',
    'cropx',
    'cropy',
    'cropz',
    'setgeom',
    'ext_makegrains',
    'ext_make3dgrains',
    'ext_grainboundaries',
    'ext_centerbubble',
    'ext_centerwall',
    'ext_centerwallinregion',
    'ext_centerwallinlayer',
    'ext_topologicalcharge',
    'ext_topologicalchargedensity',
    'ext_rmsurfacecharge',
    'ext_initgeomfromovf',
    'ext_bubbledist',
    'ext_bubblepos',
    'ext_bubblespeed',
    'ext_dwpos',
    'ext_dwspeed',
    'ext_dwtilt',
    'ext_corepos',
    'ext_enableunsafe',
    'ext_scaleexchange',
    'ext_interexchange',
    'ext_scaledind',
    'ext_interdind',
    'ext_geomedge',
    'ext_allregionshapes',
]);

const CONTINUATION_OPS: ReadonlySet<string> = new Set([
    '+',
    '-',
    '*',
    '/',
    ':=',
    '=',
    '+=',
    '-=',
    '*=',
    '/=',
]);

const HEADER_CONTINUATION_OPS: ReadonlySet<string> = new Set([
    '+',
    '-',
    '*',
    '/',
    ':=',
    '=',
    '==',
    '!=',
    '<',
    '<=',
    '>',
    '>=',
    '&&',
    '||',
]);

const PAREN_LEADING_CONTINUATION_OPS: ReadonlySet<string> = new Set([
    '+',
    '-',
    '*',
    '/',
    '==',
    '!=',
    '<',
    '<=',
    '>',
    '>=',
    '&&',
    '||',
]);

const UNAMBIGUOUS_BINARY_CONTINUATION_OPS: ReadonlySet<string> = new Set([
    '==',
    '!=',
    '<',
    '<=',
    '>',
    '>=',
    '&&',
    '||',
]);

const STATEMENT_ASSIGN_OPS: ReadonlySet<string> = new Set([
    '=',
    ':=',
    '+=',
    '-=',
    '*=',
    '/=',
]);

const VOID_STATEMENT_CALLS: ReadonlySet<string> = new Set([
    'setmesh',
    'setgridsize',
    'setcellsize',
    'setpbc',
    'setsolver',
    'thermseed',
    'randseed',
    'defregion',
    'redefregion',
    'defregioncell',
    'addfieldterm',
    'addedensterm',
    'removecustomfields',
    'removecustomenergies',
    'run',
    'steps',
    'runwhile',
    'clearpoststeps',
    'exit',
    'minimize',
    'relax',
    'tableadd',
    'tableaddvar',
    'tablesave',
    'tableautosave',
    'tableprint',
    'save',
    'saveas',
    'autosave',
    'snapshot',
    'snapshotas',
    'autosnapshot',
    'snapshotformat',
    'ovfformat',
    'outputformat',
    'filenameformat',
    'print',
    'println',
    'fprintln',
    'flush',
    'sync',
    'pause',
    'expect',
    'expectv',
    'expectb',
    'shift',
    'setgeom',
    'ext_makegrains',
    'ext_make3dgrains',
    'ext_grainboundaries',
    'ext_centerbubble',
    'ext_centerwall',
    'ext_centerwallinregion',
    'ext_centerwallinlayer',
    'ext_topologicalcharge',
    'ext_topologicalchargedensity',
    'ext_rmsurfacecharge',
    'ext_initgeomfromovf',
    'ext_bubbledist',
    'ext_bubblepos',
    'ext_bubblespeed',
    'ext_dwpos',
    'ext_dwspeed',
    'ext_dwtilt',
    'ext_corepos',
    'ext_enableunsafe',
    'ext_scaleexchange',
    'ext_interexchange',
    'ext_scaledind',
    'ext_interdind',
    'ext_geomedge',
    'ext_allregionshapes',
]);

/**
 * Upstream MuMax3 CSG `Shape` constructors (`engine/shape.go:15-40`), spatial `Config`
 * generators (`engine/config.go:13-25`), and custom-field `Quantity` constructors
 * (`engine/customfield.go:25-42`, `engine/crop.go:13-18`, `engine/util.go:29-34`)
 * commonly bound to script variables (e.g. `c1 := cylinder(w, h).transl(...)`,
 * `p := ConstVector(0, -1, 0)`).
 */
const MUMAX3_NONSCALAR_OBJECT_CONSTRUCTORS: ReadonlySet<string> = new Set([
    // CSG Shapes (engine/shape.go)
    'ellipsoid',
    'superball',
    'ellipse',
    'cone',
    'cylinder',
    'circle',
    'cuboid',
    'rect',
    'square',
    'triangle',
    'line',
    'line2d',
    'xrange',
    'yrange',
    'zrange',
    'layers',
    'layer',
    'universe',
    'cell',
    'imageshape',
    'voxelshape',
    'grainroughness',
    // Spatial magnetization Configs (engine/config.go)
    'uniform',
    'vortex',
    'antivortex',
    'neelskyrmion',
    'blochskyrmion',
    'twodomain',
    'vortexwall',
    'randommag',
    'randommagseed',
    'conical',
    'helical',
    'hopfioncompactsupport',
    'currentmag',
    // Custom Quantities & Slices (engine/customfield.go, crop.go, util.go)
    'add',
    'madd',
    'dot',
    'cross',
    'mul',
    'mulmv',
    'div',
    'const',
    'constvector',
    'shifted',
    'masked',
    'normalized',
    'runningaverage',
    'sum',
    'sumvector',
    'customquantity',
    'crop',
    'cropx',
    'cropy',
    'cropz',
    'croplayer',
    'cropregion',
    'loadfile',
    'newslice',
    'newvectormask',
    'newscalarmask',
    'cellindices',
    'index2coord',
    'ext_geomedge',
    'ext_allregionshapes',
    'functionfromdatafile',
]);

/**
 * Chained CSG `Shape` & `Config` transformation methods (`engine/shape.go`, `engine/config.go`).
 */
const MUMAX3_NONSCALAR_CHAIN_METHODS: ReadonlySet<string> = new Set([
    'add',
    'sub',
    'intersect',
    'xor',
    'inverse',
    'transl',
    'scale',
    'rotx',
    'roty',
    'rotz',
    'repeat',
    'range',
]);

const MUMAX3_BUILTIN_OBJECT_IDENTIFIERS: ReadonlySet<string> = new Set([
    'm',
    'm_full',
    'b_demag',
    'b_exch',
    'b_anis',
    'b_ext',
    'b_custom',
    'b_therm',
    'b_eff',
    'geom',
    'regions',
]);

/**
 * Recognizes valid MuMax3 CSG `Shape`, `Config`, or `Quantity` variable expressions
 * (`centre := cylinder(w, d)`, `med := c1.add(c2).transl(...)`, `temp1 := centre`,
 * `aj := Const(...)`, `dl := Mul(aj, Cross(m, p))`) so geometry and custom-field
 * aliases do not trigger false-positive `unresolved-identifier` diagnostics.
 */
function isRecognizedNonScalarObjectRhs(
    rawTokens: readonly Token[],
    nonScalarVarsLower: ReadonlySet<string>,
): boolean {
    const rhs = stripSurroundingNewlines(rawTokens);
    if (rhs.length === 0) {
        return false;
    }
    if (rhs[0]!.type !== 'ident') {
        return false;
    }

    const headLower = rhs[0]!.value.toLowerCase();
    let pos = 1;
    while (pos < rhs.length && rhs[pos]!.type === 'newline') {
        pos++;
    }

    const isKnownObjectVar =
        nonScalarVarsLower.has(headLower) || MUMAX3_BUILTIN_OBJECT_IDENTIFIERS.has(headLower);

    if (pos >= rhs.length) {
        // Pure variable alias: `temp1 := centre`
        return isKnownObjectVar;
    }

    if (rhs[pos]!.type === 'lparen') {
        // Root constructor call (`cylinder(...)`, `Mul(...)`) or callable factory result (`allregions(1)`)
        if (
            !MUMAX3_NONSCALAR_OBJECT_CONSTRUCTORS.has(headLower) &&
            !nonScalarVarsLower.has(headLower)
        ) {
            return false;
        }
        let depth = 0;
        let closeIdx = -1;
        for (let k = pos; k < rhs.length; k++) {
            if (rhs[k]!.type === 'lparen') depth++;
            else if (rhs[k]!.type === 'rparen') {
                depth--;
                if (depth === 0) {
                    closeIdx = k;
                    break;
                }
            }
        }
        if (closeIdx === -1) {
            return false;
        }
        pos = closeIdx + 1;
    } else if (!isKnownObjectVar) {
        return false;
    }

    // Consume zero or more chained `.method(args...)` segments
    let sawChainMethod = false;
    while (pos < rhs.length) {
        while (pos < rhs.length && rhs[pos]!.type === 'newline') pos++;
        if (pos >= rhs.length) break;
        if (rhs[pos]!.type !== 'dot') {
            return false;
        }
        pos++;
        while (pos < rhs.length && rhs[pos]!.type === 'newline') pos++;
        if (pos >= rhs.length || rhs[pos]!.type !== 'ident') {
            return false;
        }
        const methodLower = rhs[pos]!.value.toLowerCase();
        if (!MUMAX3_NONSCALAR_CHAIN_METHODS.has(methodLower)) {
            return false;
        }
        pos++;
        while (pos < rhs.length && rhs[pos]!.type === 'newline') pos++;
        if (pos >= rhs.length || rhs[pos]!.type !== 'lparen') {
            return false;
        }
        let depth = 0;
        let closeIdx = -1;
        for (let k = pos; k < rhs.length; k++) {
            if (rhs[k]!.type === 'lparen') depth++;
            else if (rhs[k]!.type === 'rparen') {
                depth--;
                if (depth === 0) {
                    closeIdx = k;
                    break;
                }
            }
        }
        if (closeIdx === -1) {
            return false;
        }
        sawChainMethod = true;
        pos = closeIdx + 1;
    }

    return rhs[1]?.type === 'lparen' || sawChainMethod || isKnownObjectVar;
}

const VOID_STATEMENT_METHODS: ReadonlySet<string> = new Set([
    'setregion',
    'setcell',
    'loadfile',
    'setinshape',
    'setarray',
]);

function hasOwnKey<T extends object>(obj: T, key: string): key is Extract<keyof T, string> {
    return Object.prototype.hasOwnProperty.call(obj, key);
}

function isPostfixIncDecTokens(tokens: readonly Token[], lastIdx: number): boolean {
    if (lastIdx < 1) {
        return false;
    }
    const tLast = tokens[lastIdx]!;
    const tPrev = tokens[lastIdx - 1]!;
    if (
        tLast.type !== 'op' ||
        tPrev.type !== 'op' ||
        tLast.value !== tPrev.value ||
        tPrev.endOffset !== tLast.startOffset ||
        (tLast.value !== '+' && tLast.value !== '-')
    ) {
        return false;
    }
    // Distinguish `ident++` from unary `4 + +` or `--4`: postfix requires an identifier immediately before contiguous `++`/`--`
    return lastIdx >= 2 && tokens[lastIdx - 2]!.type === 'ident';
}

function resolveCanonicalParamName(rawIdent: string): string | null {
    const lower = rawIdent.toLowerCase();
    if (hasOwnKey(SCALAR_PARAM_MAP, lower)) {
        return SCALAR_PARAM_MAP[lower];
    }
    if (hasOwnKey(VECTOR_PARAM_MAP, lower)) {
        return VECTOR_PARAM_MAP[lower];
    }
    if (hasOwnKey(BOOLEAN_PARAM_MAP, lower)) {
        return BOOLEAN_PARAM_MAP[lower];
    }
    if (lower === 'fixedlayerposition') {
        return 'FixedLayerPosition';
    }
    if (lower === 'm') {
        return 'm';
    }
    return null;
}

function stripSurroundingNewlines(tokens: readonly Token[]): Token[] {
    let start = 0;
    let end = tokens.length;
    while (start < end && tokens[start]!.type === 'newline') {
        start++;
    }
    while (end > start && tokens[end - 1]!.type === 'newline') {
        end--;
    }
    return tokens.slice(start, end);
}

/**
 * Splits a token slice `argTokens` (inside outer parentheses) on top-level commas.
 * Returns null if parentheses/brackets are unbalanced, or an array of token slices.
 */
function splitCallArguments(innerTokens: readonly Token[]): Token[][] | null {
    const clean = stripSurroundingNewlines(innerTokens);
    if (clean.length === 0) {
        return [];
    }

    const args: Token[][] = [];
    let current: Token[] = [];
    let parenDepth = 0;
    let bracketDepth = 0;

    for (const tok of clean) {
        if (tok.type === 'lparen') {
            parenDepth++;
            current.push(tok);
        } else if (tok.type === 'rparen') {
            parenDepth--;
            if (parenDepth < 0) {
                return null;
            }
            current.push(tok);
        } else if (tok.type === 'lbracket') {
            bracketDepth++;
            current.push(tok);
        } else if (tok.type === 'rbracket') {
            bracketDepth--;
            if (bracketDepth < 0) {
                return null;
            }
            current.push(tok);
        } else if (tok.type === 'comma' && parenDepth === 0 && bracketDepth === 0) {
            const trimmedArg = stripSurroundingNewlines(current);
            if (trimmedArg.length === 0) {
                return null;
            }
            args.push(trimmedArg);
            current = [];
        } else {
            current.push(tok);
        }
    }

    if (parenDepth !== 0 || bracketDepth !== 0) {
        return null;
    }

    const lastTrimmed = stripSurroundingNewlines(current);
    if (lastTrimmed.length === 0) {
        return args.length > 0 ? args : null;
    }
    args.push(lastTrimmed);
    return args;
}

function sliceText(source: string, tokens: readonly Token[]): string {
    const clean = stripSurroundingNewlines(tokens);
    if (clean.length === 0) {
        return '';
    }
    return compactRange(source, clean[0]!.startOffset, clean[clean.length - 1]!.endOffset);
}

type EvaluatedRhs =
    | { ok: true; kind: 'scalar'; scalar: number }
    | { ok: true; kind: 'vector'; vector: Vector3Tuple }
    | { ok: true; kind: 'boolean'; boolean: boolean }
    | { ok: true; kind: 'fixed-layer-pos'; pos: Mx3FixedLayerPosition }
    | { ok: false; reason: Mx3SkipReason; detail: string };

function evaluateRhsTokens(
    rhsRaw: readonly Token[],
    varsLower: ReadonlyMap<string, UserVarValue>,
): EvaluatedRhs {
    const rhs = stripSurroundingNewlines(rhsRaw);
    if (rhs.length === 0) {
        return {
            ok: false,
            reason: 'syntax-error',
            detail: 'Missing right-hand side expression in assignment.',
        };
    }

    // Single identifier checks: boolean literals, FixedLayerPosition constants, or non-scalar variables
    if (rhs.length === 1 && rhs[0]!.type === 'ident') {
        const lower = rhs[0]!.value.toLowerCase();
        if (lower === 'true') {
            return { ok: true, kind: 'boolean', boolean: true };
        }
        if (lower === 'false') {
            return { ok: true, kind: 'boolean', boolean: false };
        }
        if (lower === 'fixedlayer_top') {
            return { ok: true, kind: 'fixed-layer-pos', pos: 'FIXEDLAYER_TOP' };
        }
        if (lower === 'fixedlayer_bottom') {
            return { ok: true, kind: 'fixed-layer-pos', pos: 'FIXEDLAYER_BOTTOM' };
        }
        const existing = varsLower.get(lower);
        if (existing !== undefined) {
            if (existing.kind === 'vector' && existing.vector !== undefined) {
                return { ok: true, kind: 'vector', vector: existing.vector };
            }
            if (existing.kind === 'boolean' && existing.boolean !== undefined) {
                return { ok: true, kind: 'boolean', boolean: existing.boolean };
            }
        }
    }

    // Iteratively collapse chained unary `+` or `-` in front of a vector literal or vector variable
    if (
        rhs.length >= 2 &&
        rhs[0]!.type === 'op' &&
        (rhs[0]!.value === '+' || rhs[0]!.value === '-')
    ) {
        let negParity = false;
        let uIdx = 0;
        while (uIdx < rhs.length) {
            const uTok = rhs[uIdx]!;
            if (uTok.type === 'newline') {
                uIdx++;
                continue;
            }
            if (uTok.type === 'op' && (uTok.value === '+' || uTok.value === '-')) {
                if (uTok.value === '-') {
                    negParity = !negParity;
                }
                uIdx++;
                continue;
            }
            break;
        }
        const rest = stripSurroundingNewlines(rhs.slice(uIdx));
        if (
            rest.length === 1 &&
            rest[0]!.type === 'ident' &&
            varsLower.get(rest[0]!.value.toLowerCase())?.kind === 'vector'
        ) {
            const vec = varsLower.get(rest[0]!.value.toLowerCase())!.vector!;
            return {
                ok: true,
                kind: 'vector',
                vector: negParity
                    ? [normalizeZero(-vec[0]), normalizeZero(-vec[1]), normalizeZero(-vec[2])]
                    : vec,
            };
        }
        if (
            rest.length >= 4 &&
            rest[0]!.type === 'ident' &&
            rest[0]!.value.toLowerCase() === 'vector' &&
            rest[1]!.type === 'lparen' &&
            rest[rest.length - 1]!.type === 'rparen'
        ) {
            const innerVec = evaluateRhsTokens(rest, varsLower);
            if (!innerVec.ok) {
                return innerVec;
            }
            if (innerVec.kind === 'vector') {
                return {
                    ok: true,
                    kind: 'vector',
                    vector: negParity
                        ? [
                              normalizeZero(-innerVec.vector[0]),
                              normalizeZero(-innerVec.vector[1]),
                              normalizeZero(-innerVec.vector[2]),
                          ]
                        : innerVec.vector,
                };
            }
        }
    }

    // `vector(e1, e2, e3)` 3-tuple constructor
    if (
        rhs.length >= 4 &&
        rhs[0]!.type === 'ident' &&
        rhs[0]!.value.toLowerCase() === 'vector' &&
        rhs[1]!.type === 'lparen' &&
        rhs[rhs.length - 1]!.type === 'rparen'
    ) {
        // Ensure the matching closing paren for rhs[1] is the very last token (not `vector(1,2,3) + vector(4,5,6)`)
        let depth = 0;
        let closesAtEnd = false;
        for (let i = 1; i < rhs.length; i++) {
            if (rhs[i]!.type === 'lparen') {
                depth++;
            } else if (rhs[i]!.type === 'rparen') {
                depth--;
                if (depth === 0) {
                    closesAtEnd = i === rhs.length - 1;
                    break;
                }
            }
        }
        if (!closesAtEnd) {
            return {
                ok: false,
                reason: 'unsupported-call',
                detail: 'Composite vector arithmetic expressions are not supported in static evaluation.',
            };
        }

        const argSlices = splitCallArguments(rhs.slice(2, rhs.length - 1));
        if (argSlices === null || argSlices.length !== 3) {
            return {
                ok: false,
                reason: 'invalid-argument',
                detail: 'vector(x, y, z) requires exactly 3 scalar component arguments.',
            };
        }

        const comps: [number, number, number] = [0, 0, 0];
        for (let c = 0; c < 3; c++) {
            const sub = argSlices[c]!;
            const evalComp = new ScalarExpressionParser(sub, 0, sub.length, varsLower).evaluateFull();
            if (!evalComp.ok || evalComp.value === null) {
                return {
                    ok: false,
                    reason: evalComp.reason ?? 'syntax-error',
                    detail: evalComp.error ?? 'Failed to evaluate vector component',
                };
            }
            comps[c] = normalizeZero(evalComp.value);
        }
        return { ok: true, kind: 'vector', vector: comps };
    }

    // Fallback: scalar arithmetic expression
    const scalarRes = new ScalarExpressionParser(rhs, 0, rhs.length, varsLower).evaluateFull();
    if (!scalarRes.ok || scalarRes.value === null) {
        return {
            ok: false,
            reason: scalarRes.reason ?? 'syntax-error',
            detail: scalarRes.error ?? 'Invalid scalar expression',
        };
    }
    return { ok: true, kind: 'scalar', scalar: normalizeZero(scalarRes.value) };
}

function evalScalarArg(
    argTokens: readonly Token[],
    varsLower: ReadonlyMap<string, UserVarValue>,
): Mx3ArithmeticEvalResult {
    return new ScalarExpressionParser(argTokens, 0, argTokens.length, varsLower).evaluateFull();
}

const DYNAMIC_TIME_MATH_FUNCS: ReadonlySet<string> = new Set(['sinc', 'sin', 'cos', 'exp']);

/**
 * Attempts to extract static DC bias and RF `sinc` / harmonic excitation parameters
 * from a time-dependent `B_ext = vector(bx(t), by(t), bz(t))` expression without
 * executing arbitrary code. Returns `null` if the expression contains syntax errors
 * or genuinely unresolved non-time identifiers.
 */
function tryExtractDynamicBext(
    rhsRaw: readonly Token[],
    varsLower: ReadonlyMap<string, UserVarValue>,
    line: number,
    expression: string,
): Mx3DynamicExcitationEntry | null {
    let rhs = stripSurroundingNewlines(rhsRaw);
    let signMult = 1;
    let uIdx = 0;
    while (
        uIdx < rhs.length &&
        (rhs[uIdx]!.type === 'newline' ||
            (rhs[uIdx]!.type === 'op' && (rhs[uIdx]!.value === '+' || rhs[uIdx]!.value === '-')))
    ) {
        if (rhs[uIdx]!.type === 'op' && rhs[uIdx]!.value === '-') {
            signMult = -signMult;
        }
        uIdx++;
    }
    if (uIdx > 0) {
        rhs = stripSurroundingNewlines(rhs.slice(uIdx));
    }
    if (
        rhs.length < 4 ||
        rhs[0]!.type !== 'ident' ||
        rhs[0]!.value.toLowerCase() !== 'vector' ||
        rhs[1]!.type !== 'lparen' ||
        rhs[rhs.length - 1]!.type !== 'rparen'
    ) {
        return null;
    }

    let depth = 0;
    for (let i = 1; i < rhs.length; i++) {
        if (rhs[i]!.type === 'lparen') depth++;
        else if (rhs[i]!.type === 'rparen') {
            depth--;
            if (depth === 0 && i !== rhs.length - 1) return null;
        }
    }

    const argSlices = splitCallArguments(rhs.slice(2, rhs.length - 1));
    if (argSlices === null || argSlices.length !== 3) {
        return null;
    }

    let sawSinc = false;
    let sawHarmonic = false;
    let sawTimeToken = false;

    // Validate all identifiers across the 3 components first so typos still fail closed
    for (const comp of argSlices) {
        for (let k = 0; k < comp.length; k++) {
            const tok = comp[k]!;
            if (tok.type === 'bad-number' || tok.type === 'unknown' || tok.type === 'string') {
                return null;
            }
            if (tok.type === 'ident') {
                const lower = tok.value.toLowerCase();
                let nextIdx = k + 1;
                while (nextIdx < comp.length && comp[nextIdx]!.type === 'newline') {
                    nextIdx++;
                }
                const isCall = nextIdx < comp.length && comp[nextIdx]!.type === 'lparen';
                if (isCall) {
                    if (
                        !DYNAMIC_TIME_MATH_FUNCS.has(lower) &&
                        !hasOwnKey(MUMAX3_STDLIB_UNARY_SCALAR_FUNCS, lower) &&
                        !hasOwnKey(MUMAX3_STDLIB_BINARY_SCALAR_FUNCS, lower)
                    ) {
                        return null;
                    }
                    if (lower === 'sinc') sawSinc = true;
                    else if (lower === 'sin' || lower === 'cos') sawHarmonic = true;
                } else if (lower === 't') {
                    sawTimeToken = true;
                } else if (
                    !hasOwnKey(MUMAX3_RESERVED_SCALAR_CONSTANTS, lower) &&
                    !hasOwnKey(MUMAX3_SOLVER_SCALAR_CONSTANTS, lower) &&
                    !varsLower.has(lower)
                ) {
                    return null;
                }
            }
        }
    }

    if (!sawTimeToken) {
        return null;
    }

    const staticBias: [number, number, number] = [0, 0, 0];
    let rfAmplitude: number | undefined;
    let fMaxHz: number | undefined;
    let t0Sec: number | undefined;

    const evalPhaseLinear = (
        innerArg: readonly Token[],
    ): { fHz: number; t0?: number } | null => {
        const evalAtT = (tVal: number): number | null => {
            const withT = new Map(varsLower);
            withT.set('t', { name: 't', kind: 'scalar', scalar: tVal });
            const res = new ScalarExpressionParser(
                innerArg,
                0,
                innerArg.length,
                withT,
            ).evaluateFull();
            return res.ok && res.value !== null ? res.value : null;
        };
        const dtProbe = 1e-9;
        const y0 = evalAtT(0);
        const y1 = evalAtT(dtProbe);
        const y2 = evalAtT(2 * dtProbe);
        if (y0 === null || y1 === null || y2 === null) return null;
        const d1 = y1 - y0;
        const d2 = y2 - y1;
        if (Math.abs(d2 - d1) > 1e-6 * Math.max(Math.abs(d1), 1)) {
            return null;
        }
        const omega = d1 / dtProbe;
        if (!Number.isFinite(omega) || Math.abs(omega) <= 0) {
            return null;
        }
        const fHz = normalizeZero(Math.abs(omega) / (2 * Math.PI));
        if (!isFiniteNumber(fHz) || fHz <= 0) return null;
        const rawT0 = -y0 / omega;
        const cleanT0 =
            isFiniteNumber(rawT0) && rawT0 >= -1e-18
                ? normalizeZero(Math.max(0, rawT0))
                : undefined;
        return cleanT0 !== undefined ? { fHz, t0: cleanT0 } : { fHz };
    };

    for (let c = 0; c < 3; c++) {
        const comp = stripSurroundingNewlines(argSlices[c]!);
        const staticAttempt = evalScalarArg(comp, varsLower);
        if (staticAttempt.ok && staticAttempt.value !== null) {
            staticBias[c] = normalizeZero(signMult * staticAttempt.value);
            continue;
        }

        // Split component into top-level additive terms `term_0 (+|-) term_1 ...`
        const additiveTerms: Array<{ sign: 1 | -1; tokens: Token[] }> = [];
        let pDepth = 0;
        let curSign: 1 | -1 = 1;
        let curSlice: Token[] = [];
        for (let k = 0; k < comp.length; k++) {
            const tk = comp[k]!;
            if (tk.type === 'lparen') {
                pDepth++;
                curSlice.push(tk);
            } else if (tk.type === 'rparen') {
                pDepth = Math.max(0, pDepth - 1);
                curSlice.push(tk);
            } else if (
                pDepth === 0 &&
                tk.type === 'op' &&
                (tk.value === '+' || tk.value === '-')
            ) {
                const trimmed = stripSurroundingNewlines(curSlice);
                if (trimmed.length === 0) {
                    if (tk.value === '-') curSign = (curSign * -1) as 1 | -1;
                } else {
                    const prevTok = trimmed[trimmed.length - 1]!;
                    if (prevTok.type === 'op') {
                        curSlice.push(tk);
                    } else {
                        additiveTerms.push({ sign: curSign, tokens: trimmed });
                        curSlice = [];
                        curSign = tk.value === '-' ? -1 : 1;
                    }
                }
            } else {
                curSlice.push(tk);
            }
        }
        const finalTrim = stripSurroundingNewlines(curSlice);
        if (finalTrim.length > 0) {
            additiveTerms.push({ sign: curSign, tokens: finalTrim });
        }

        let dcAcc = 0;
        for (const term of additiveTerms) {
            const termStatic = evalScalarArg(term.tokens, varsLower);
            if (termStatic.ok && termStatic.value !== null) {
                dcAcc += term.sign * termStatic.value;
                continue;
            }
            // Inspect dynamic term for `amp * sinc(arg)` or `sinc(arg)` or `amp * sin(arg)`
            let fnIdx = -1;
            let fnOpenParen = -1;
            let fnCloseParen = -1;
            for (let k = 0; k < term.tokens.length; k++) {
                const tk = term.tokens[k]!;
                if (
                    tk.type === 'ident' &&
                    (tk.value.toLowerCase() === 'sinc' ||
                        tk.value.toLowerCase() === 'sin' ||
                        tk.value.toLowerCase() === 'cos')
                ) {
                    let nxt = k + 1;
                    while (nxt < term.tokens.length && term.tokens[nxt]!.type === 'newline') nxt++;
                    if (nxt < term.tokens.length && term.tokens[nxt]!.type === 'lparen') {
                        let d = 0;
                        for (let m = nxt; m < term.tokens.length; m++) {
                            if (term.tokens[m]!.type === 'lparen') d++;
                            else if (term.tokens[m]!.type === 'rparen') {
                                d--;
                                if (d === 0) {
                                    fnIdx = k;
                                    fnOpenParen = nxt;
                                    fnCloseParen = m;
                                    break;
                                }
                            }
                        }
                        if (fnIdx !== -1) break;
                    }
                }
            }

            if (fnIdx !== -1 && fnOpenParen !== -1 && fnCloseParen !== -1) {
                const innerPhase = stripSurroundingNewlines(
                    term.tokens.slice(fnOpenParen + 1, fnCloseParen),
                );
                const phaseRes = evalPhaseLinear(innerPhase);
                if (phaseRes !== null && fMaxHz === undefined) {
                    fMaxHz = phaseRes.fHz;
                    if (phaseRes.t0 !== undefined) {
                        t0Sec = phaseRes.t0;
                    }
                }

                // Evaluate multiplicative amplitude factor around the function call by substituting 1 for fn(...)
                const syntheticOneTokens: Token[] = [
                    ...term.tokens.slice(0, fnIdx),
                    {
                        type: 'number',
                        value: '1',
                        line,
                        startOffset: 0,
                        endOffset: 1,
                    },
                    ...term.tokens.slice(fnCloseParen + 1),
                ];
                const ampRes = evalScalarArg(syntheticOneTokens, varsLower);
                if (ampRes.ok && ampRes.value !== null && isFiniteNumber(ampRes.value)) {
                    const absAmp = normalizeZero(Math.abs(ampRes.value));
                    if (absAmp > 0 && (rfAmplitude === undefined || absAmp > rfAmplitude)) {
                        rfAmplitude = absAmp;
                    }
                }
            }
        }
        if (Number.isFinite(dcAcc)) {
            staticBias[c] = normalizeZero(signMult * dcAcc);
        }
    }

    const kind: Mx3DynamicExcitationEntry['kind'] = sawSinc
        ? 'sinc'
        : sawHarmonic
          ? 'harmonic'
          : 'time-dependent';

    return {
        kind,
        staticBias,
        ...(rfAmplitude !== undefined ? { rfAmplitude } : {}),
        ...(fMaxHz !== undefined ? { fMaxHz } : {}),
        ...(t0Sec !== undefined ? { t0Sec } : {}),
        line,
        expression,
    };
}

// ---------------------------------------------------------------------------
// Top-Level Static `.mx3` Script Parser
// ---------------------------------------------------------------------------

function consumeBalancedBraces(tokens: readonly Token[], lbraceIdx: number): { nextIdx: number; closed: boolean } {
    let depth = 0;
    let idx = lbraceIdx;
    while (idx < tokens.length && tokens[idx]!.type !== 'eof') {
        const t = tokens[idx]!.type;
        if (t === 'lbrace') {
            depth++;
        } else if (t === 'rbrace') {
            depth--;
            if (depth === 0) {
                return { nextIdx: idx + 1, closed: true };
            }
        }
        idx++;
    }
    return { nextIdx: idx, closed: false };
}

function skipNewlinesAt(tokens: readonly Token[], idx: number): number {
    let cur = idx;
    while (cur < tokens.length && tokens[cur]!.type === 'newline') {
        cur++;
    }
    return cur;
}

function isVoidCallOrMethodAt(tokens: readonly Token[], idx: number): boolean {
    if (idx + 1 >= tokens.length || tokens[idx]!.type !== 'ident') {
        return false;
    }
    const firstLower = tokens[idx]!.value.toLowerCase();
    const second = tokens[idx + 1]!;
    if (second.type === 'lparen' && VOID_STATEMENT_CALLS.has(firstLower)) {
        return true;
    }
    if (
        idx + 3 < tokens.length &&
        second.type === 'dot' &&
        tokens[idx + 2]!.type === 'ident' &&
        tokens[idx + 3]!.type === 'lparen' &&
        VOID_STATEMENT_METHODS.has(tokens[idx + 2]!.value.toLowerCase())
    ) {
        return true;
    }
    return false;
}

function startsNewStatementAtLine(tokens: readonly Token[], idx: number): boolean {
    if (idx >= tokens.length) {
        return false;
    }
    const first = tokens[idx]!;
    if (first.type !== 'ident') {
        return false;
    }
    const lower = first.value.toLowerCase();
    if (lower === 'for' || lower === 'if' || lower === 'else') {
        return true;
    }
    if (isVoidCallOrMethodAt(tokens, idx)) {
        return true;
    }
    if (idx + 1 >= tokens.length) {
        return false;
    }
    const second = tokens[idx + 1]!;
    if (second.type === 'op' && STATEMENT_ASSIGN_OPS.has(second.value)) {
        return true;
    }
    if (
        idx + 2 < tokens.length &&
        second.type === 'op' &&
        (second.value === '+' || second.value === '-') &&
        tokens[idx + 2]!.type === 'op' &&
        tokens[idx + 2]!.value === second.value &&
        second.endOffset === tokens[idx + 2]!.startOffset
    ) {
        return true;
    }
    return false;
}

function inspectHeaderClauseLine(
    tokens: readonly Token[],
    lineStartIdx: number,
): { hasTopSemi: boolean; leadsToBrace: boolean } {
    let p = 0;
    let hasTopSemi = false;
    let k = lineStartIdx;
    while (k < tokens.length) {
        const t = tokens[k]!.type;
        if (t === 'eof' || (t === 'newline' && p === 0)) {
            break;
        }
        if (t === 'lparen') {
            p++;
        } else if (t === 'rparen' && p > 0) {
            p--;
        } else if (p === 0) {
            if (t === 'semi') {
                hasTopSemi = true;
            } else if (t === 'lbrace') {
                return { hasTopSemi, leadsToBrace: true };
            }
        }
        k++;
    }
    const afterLine = skipNewlinesAt(tokens, k);
    const leadsToBrace = afterLine < tokens.length && tokens[afterLine]!.type === 'lbrace';
    return { hasTopSemi, leadsToBrace };
}

function scanControlFlowHeaderToBrace(
    tokens: readonly Token[],
    afterKeywordIdx: number,
    keywordLower: 'for' | 'if',
): { idx: number; unclosedParen: boolean } {
    let idx = afterKeywordIdx;
    let parenDepth = 0;
    let topLevelSemis = 0;
    let lastNonNewlineIdx = -1;

    while (idx < tokens.length && tokens[idx]!.type !== 'eof') {
        const cur = tokens[idx]!;
        if (cur.type === 'lbrace') {
            return { idx, unclosedParen: parenDepth !== 0 };
        }
        if (cur.type === 'semi' && parenDepth === 0) {
            topLevelSemis++;
            lastNonNewlineIdx = idx;
        } else if (cur.type === 'lparen') {
            parenDepth++;
            lastNonNewlineIdx = idx;
        } else if (cur.type === 'rparen') {
            if (parenDepth === 0) {
                return { idx, unclosedParen: true };
            }
            parenDepth--;
            lastNonNewlineIdx = idx;
        } else if (cur.type === 'newline') {
            const nextNonNl = skipNewlinesAt(tokens, idx + 1);
            const nextTok = nextNonNl < tokens.length ? tokens[nextNonNl]! : null;
            if (nextTok === null || nextTok.type === 'eof') {
                return { idx, unclosedParen: parenDepth !== 0 };
            }

            if (startsNewStatementAtLine(tokens, nextNonNl)) {
                if (parenDepth > 0) {
                    return { idx, unclosedParen: true };
                }
                const firstLower = nextTok.value.toLowerCase();
                if (
                    firstLower === 'for' ||
                    firstLower === 'if' ||
                    firstLower === 'else' ||
                    isVoidCallOrMethodAt(tokens, nextNonNl)
                ) {
                    return { idx, unclosedParen: false };
                }
                const { hasTopSemi, leadsToBrace } = inspectHeaderClauseLine(tokens, nextNonNl);
                const second = nextNonNl + 1 < tokens.length ? tokens[nextNonNl + 1]! : null;
                let validHeaderClause = false;
                if (keywordLower === 'if') {
                    validHeaderClause =
                        lastNonNewlineIdx === -1 &&
                        second !== null &&
                        second.type === 'op' &&
                        second.value === ':=' &&
                        hasTopSemi;
                } else {
                    if (topLevelSemis === 0) {
                        validHeaderClause = lastNonNewlineIdx === -1 && hasTopSemi;
                    } else if (topLevelSemis === 2) {
                        validHeaderClause = !hasTopSemi && leadsToBrace;
                    }
                }
                if (!validHeaderClause) {
                    return { idx, unclosedParen: false };
                }
            }

            const nextIsBrace = parenDepth === 0 && nextTok.type === 'lbrace';
            const nextContinues =
                parenDepth > 0
                    ? nextTok.type === 'rparen' ||
                      nextTok.type === 'comma' ||
                      nextTok.type === 'dot' ||
                      (nextTok.type === 'op' && PAREN_LEADING_CONTINUATION_OPS.has(nextTok.value))
                    : nextTok.type === 'op' &&
                      UNAMBIGUOUS_BINARY_CONTINUATION_OPS.has(nextTok.value);
            let prevContinues = lastNonNewlineIdx === -1;
            if (lastNonNewlineIdx !== -1) {
                const prev = tokens[lastNonNewlineIdx]!;
                const isPostInc = isPostfixIncDecTokens(tokens, lastNonNewlineIdx);
                prevContinues =
                    !isPostInc &&
                    (prev.type === 'lparen' ||
                        prev.type === 'comma' ||
                        prev.type === 'semi' ||
                        (prev.type === 'op' &&
                            (HEADER_CONTINUATION_OPS.has(prev.value) || prev.value === '!')));
            }
            if (!nextIsBrace && !nextContinues && !prevContinues) {
                return { idx, unclosedParen: parenDepth !== 0 };
            }
        } else {
            lastNonNewlineIdx = idx;
        }
        idx++;
    }
    return { idx, unclosedParen: parenDepth !== 0 };
}

/**
 * Statically parses a MuMax3 (`.mx3`) script without any dynamic code evaluation,
 * resolving top-level scalar/vector/boolean variables and extracting simulation
 * parameters while explicitly logging all skipped control flow, runtime commands,
 * region overrides, and unresolved expressions with 1-based line numbers.
 */
export function parseMx3Script(script: string): Mx3ParseResult {
    const extracted: Mx3ExtractedParameters = {
        defRegions: [],
        setRegions: [],
        hasCustomFieldTerm: false,
    };
    const userVarsLower = new Map<string, UserVarValue>();
    const combinedVarsLower = new Map<string, UserVarValue>();
    const nonScalarVarsLower = new Set<string>();
    const variables: Mx3VariableRecord[] = [];
    const skipped: Mx3SkippedStatement[] = [];

    if (typeof script !== 'string') {
        skipped.push({
            line: 1,
            statement: '',
            kind: 'syntax-error',
            reason: 'syntax-error',
            detail: 'Input script must be a string.',
        });
        return { extracted, scalars: {}, variables, skipped };
    }

    const { tokens, lexErrors } = tokenizeMx3(script);
    skipped.push(...lexErrors);

    let i = 0;
    while (i < tokens.length) {
        while (i < tokens.length && (tokens[i]!.type === 'newline' || tokens[i]!.type === 'semi')) {
            i++;
        }
        const tok = tokens[i]!;
        if (tok.type === 'eof') {
            break;
        }

        // 1. Control-flow `for ... { ... }` block (header may contain `;` separators!)
        if (tok.type === 'ident' && tok.value.toLowerCase() === 'for') {
            const startLine = tok.line;
            const startOffset = tok.startOffset;
            const headerScan = scanControlFlowHeaderToBrace(tokens, i + 1, 'for');
            i = headerScan.idx;

            if (i < tokens.length && tokens[i]!.type === 'lbrace') {
                const body = consumeBalancedBraces(tokens, i);
                const endOffset = tokens[body.nextIdx - 1]!.endOffset;
                i = body.nextIdx;
                const cleanFor = body.closed && !headerScan.unclosedParen;
                skipped.push({
                    line: startLine,
                    statement: compactRange(script, startOffset, endOffset),
                    kind: cleanFor ? 'control-flow' : 'syntax-error',
                    reason: cleanFor ? 'control-flow-for' : 'syntax-error',
                    detail: cleanFor
                        ? 'Static parser skips for-loop control flow and all inner block statements.'
                        : 'Malformed or unterminated for-loop block.',
                });
            } else {
                const endOffset = tokens[Math.max(0, i - 1)]!.endOffset;
                skipped.push({
                    line: startLine,
                    statement: compactRange(script, startOffset, endOffset),
                    kind: 'syntax-error',
                    reason: 'syntax-error',
                    detail: 'Malformed for-loop missing opening brace {.',
                });
            }
            continue;
        }

        // 2. Control-flow `if ... { ... } [else if ... { ... }] [else { ... }]`
        if (tok.type === 'ident' && (tok.value.toLowerCase() === 'if' || tok.value.toLowerCase() === 'else')) {
            const startLine = tok.line;
            const startOffset = tok.startOffset;
            const startsWithElse = tok.value.toLowerCase() === 'else';

            if (startsWithElse) {
                i++;
                i = skipNewlinesAt(tokens, i);
                if (i < tokens.length && tokens[i]!.type === 'lbrace') {
                    const body = consumeBalancedBraces(tokens, i);
                    const endOffset = tokens[body.nextIdx - 1]!.endOffset;
                    i = body.nextIdx;
                    skipped.push({
                        line: startLine,
                        statement: compactRange(script, startOffset, endOffset),
                        kind: 'syntax-error',
                        reason: 'syntax-error',
                        detail: 'Unexpected standalone else block without matching preceding if.',
                    });
                } else {
                    while (
                        i < tokens.length &&
                        tokens[i]!.type !== 'newline' &&
                        tokens[i]!.type !== 'semi' &&
                        tokens[i]!.type !== 'eof'
                    ) {
                        i++;
                    }
                    const endOffset = tokens[Math.max(0, i - 1)]!.endOffset;
                    skipped.push({
                        line: startLine,
                        statement: compactRange(script, startOffset, endOffset),
                        kind: 'syntax-error',
                        reason: 'syntax-error',
                        detail: 'Unexpected else keyword without matching if block.',
                    });
                }
                continue;
            }

            // Parse `if` and any chained `else if` / `else` blocks
            let malformed = false;
            let unclosed = false;
            while (true) {
                // Consume `if` keyword and condition up to `{`
                const headerScan = scanControlFlowHeaderToBrace(tokens, i + 1, 'if');
                i = headerScan.idx;
                if (headerScan.unclosedParen) {
                    malformed = true;
                }

                if (i >= tokens.length || tokens[i]!.type !== 'lbrace') {
                    malformed = true;
                    break;
                }

                const body = consumeBalancedBraces(tokens, i);
                i = body.nextIdx;
                if (!body.closed) {
                    unclosed = true;
                    break;
                }

                const afterBrace = skipNewlinesAt(tokens, i);
                if (
                    afterBrace < tokens.length &&
                    tokens[afterBrace]!.type === 'ident' &&
                    tokens[afterBrace]!.value.toLowerCase() === 'else'
                ) {
                    i = skipNewlinesAt(tokens, afterBrace + 1);
                    if (i < tokens.length && tokens[i]!.type === 'ident' && tokens[i]!.value.toLowerCase() === 'if') {
                        continue;
                    }
                    if (i < tokens.length && tokens[i]!.type === 'lbrace') {
                        const elseBody = consumeBalancedBraces(tokens, i);
                        i = elseBody.nextIdx;
                        if (!elseBody.closed) {
                            unclosed = true;
                        }
                        break;
                    }
                    malformed = true;
                    break;
                }
                break;
            }

            const endOffset = tokens[Math.max(0, i - 1)]!.endOffset;
            const isClean = !malformed && !unclosed;
            skipped.push({
                line: startLine,
                statement: compactRange(script, startOffset, endOffset),
                kind: isClean ? 'control-flow' : 'syntax-error',
                reason: isClean ? 'control-flow-if' : 'syntax-error',
                detail: isClean
                    ? 'Static parser skips conditional if/else block without guessing branch execution.'
                    : 'Malformed or unterminated conditional if/else block.',
            });
            continue;
        }

        // 3. Standalone `{ ... }` scoped block
        if (tok.type === 'lbrace') {
            const startLine = tok.line;
            const startOffset = tok.startOffset;
            const body = consumeBalancedBraces(tokens, i);
            const endOffset = tokens[body.nextIdx - 1]!.endOffset;
            i = body.nextIdx;
            skipped.push({
                line: startLine,
                statement: compactRange(script, startOffset, endOffset),
                kind: body.closed ? 'control-flow' : 'syntax-error',
                reason: body.closed ? 'control-flow-block' : 'syntax-error',
                detail: body.closed
                    ? 'Static parser skips scoped brace block.'
                    : 'Unterminated brace block (missing }).',
            });
            continue;
        }

        // 4. Stray closing brace `}`
        if (tok.type === 'rbrace') {
            skipped.push({
                line: tok.line,
                statement: '}',
                kind: 'syntax-error',
                reason: 'syntax-error',
                detail: 'Unmatched closing brace } at top level.',
            });
            i++;
            continue;
        }

        // 5. Collect one top-level statement
        const stmtTokens: Token[] = [];
        let parenDepth = 0;
        let bracketDepth = 0;
        let attachedBlock = false;
        let attachedBlockClean = false;

        while (i < tokens.length) {
            const cur = tokens[i]!;
            if (cur.type === 'eof') {
                break;
            }
            if (cur.type === 'semi') {
                i++;
                break;
            }
            if (cur.type === 'lbrace') {
                // Unknown block construct (e.g. switch/func) or malformed unclosed-paren header `{ ... }`
                const body = consumeBalancedBraces(tokens, i);
                for (let k = i; k < body.nextIdx; k++) {
                    stmtTokens.push(tokens[k]!);
                }
                i = body.nextIdx;
                attachedBlock = true;
                attachedBlockClean = body.closed && parenDepth === 0 && bracketDepth === 0;
                break;
            }
            if (cur.type === 'newline') {
                let lastNonNewlineIdx = -1;
                for (let k = stmtTokens.length - 1; k >= 0; k--) {
                    if (stmtTokens[k]!.type !== 'newline') {
                        lastNonNewlineIdx = k;
                        break;
                    }
                }
                const lastNonNewline =
                    lastNonNewlineIdx !== -1 ? stmtTokens[lastNonNewlineIdx]! : null;
                const isPostInc =
                    lastNonNewlineIdx !== -1 &&
                    isPostfixIncDecTokens(stmtTokens, lastNonNewlineIdx);

                const nextNonNl = skipNewlinesAt(tokens, i + 1);
                const nextTok = nextNonNl < tokens.length ? tokens[nextNonNl]! : null;
                if (
                    nextTok === null ||
                    nextTok.type === 'eof' ||
                    startsNewStatementAtLine(tokens, nextNonNl)
                ) {
                    i++;
                    break;
                }

                if (parenDepth === 0 && bracketDepth === 0) {
                    // Allow line continuation directly after binary operators, assignment, comma, or dot
                    const continues =
                        !isPostInc &&
                        lastNonNewline !== null &&
                        (lastNonNewline.type === 'comma' ||
                            lastNonNewline.type === 'dot' ||
                            (lastNonNewline.type === 'op' &&
                                CONTINUATION_OPS.has(lastNonNewline.value)));
                    i++;
                    if (continues) {
                        stmtTokens.push(cur);
                        continue;
                    }
                    break;
                }

                // Inside open `(` or `[`: allow valid multiline call arguments & expressions
                const prevContinuesInGroup =
                    !isPostInc &&
                    lastNonNewline !== null &&
                    (lastNonNewline.type === 'lparen' ||
                        lastNonNewline.type === 'lbracket' ||
                        lastNonNewline.type === 'comma' ||
                        lastNonNewline.type === 'dot' ||
                        (lastNonNewline.type === 'op' &&
                            (HEADER_CONTINUATION_OPS.has(lastNonNewline.value) ||
                                CONTINUATION_OPS.has(lastNonNewline.value) ||
                                lastNonNewline.value === '!')));

                const nextContinuesInGroup =
                    (parenDepth > 0 && nextTok.type === 'rparen') ||
                    (bracketDepth > 0 && nextTok.type === 'rbracket') ||
                    nextTok.type === 'comma' ||
                    nextTok.type === 'dot' ||
                    (nextTok.type === 'op' && PAREN_LEADING_CONTINUATION_OPS.has(nextTok.value));

                i++;
                if (prevContinuesInGroup || nextContinuesInGroup) {
                    stmtTokens.push(cur);
                    continue;
                }
                break;
            }

            if (cur.type === 'lparen') {
                parenDepth++;
            } else if (cur.type === 'rparen' && parenDepth > 0) {
                parenDepth--;
            } else if (cur.type === 'lbracket') {
                bracketDepth++;
            } else if (cur.type === 'rbracket' && bracketDepth > 0) {
                bracketDepth--;
            }
            stmtTokens.push(cur);
            i++;
        }

        const cleanStmt = stripSurroundingNewlines(stmtTokens);
        if (cleanStmt.length === 0) {
            continue;
        }

        const stmtLine = cleanStmt[0]!.line;
        const stmtText = sliceText(script, cleanStmt);

        if (attachedBlock) {
            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: attachedBlockClean ? 'control-flow' : 'syntax-error',
                reason: attachedBlockClean ? 'control-flow-block' : 'syntax-error',
                detail: attachedBlockClean
                    ? 'Static parser skips unrecognized block construct.'
                    : 'Malformed or unterminated block construct.',
            });
            continue;
        }

        if (parenDepth !== 0 || bracketDepth !== 0) {
            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: 'syntax-error',
                reason: 'syntax-error',
                detail: 'Unclosed parenthesis or bracket in top-level statement.',
            });
            continue;
        }

        if (cleanStmt.some((t) => t.type === 'unknown')) {
            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: 'syntax-error',
                reason: 'syntax-error',
                detail: 'Unrecognized character or unterminated string literal.',
            });
            continue;
        }

        processTopLevelStatement(
            script,
            cleanStmt,
            stmtLine,
            stmtText,
            extracted,
            userVarsLower,
            combinedVarsLower,
            nonScalarVarsLower,
            variables,
            skipped,
        );
    }

    const scalars: Record<string, number> = {};
    for (const entry of userVarsLower.values()) {
        if (entry.kind === 'scalar' && entry.scalar !== undefined) {
            Object.defineProperty(scalars, entry.name, {
                value: normalizeZero(entry.scalar),
                writable: true,
                enumerable: true,
                configurable: true,
            });
        }
    }

    return {
        extracted,
        scalars,
        variables,
        skipped,
    };
}

function deleteExtractedParam(extracted: Mx3ExtractedParameters, identLower: string): void {
    if (hasOwnKey(SCALAR_PARAM_MAP, identLower)) {
        delete extracted[SCALAR_PARAM_MAP[identLower]];
    } else if (hasOwnKey(VECTOR_PARAM_MAP, identLower)) {
        delete extracted[VECTOR_PARAM_MAP[identLower]];
    } else if (hasOwnKey(BOOLEAN_PARAM_MAP, identLower)) {
        delete extracted[BOOLEAN_PARAM_MAP[identLower]];
    } else if (identLower === 'fixedlayerposition') {
        delete extracted.FixedLayerPosition;
    }
}

function processTopLevelStatement(
    script: string,
    stmt: readonly Token[],
    stmtLine: number,
    stmtText: string,
    extracted: Mx3ExtractedParameters,
    userVarsLower: Map<string, UserVarValue>,
    varsLower: Map<string, UserVarValue>,
    nonScalarVarsLower: Set<string>,
    variables: Mx3VariableRecord[],
    skipped: Mx3SkippedStatement[],
): void {
    const first = stmt[0]!;
    const second = stmt[1];

    // Case A0: Scalar compound assignment (`+=`, `-=`, `*=`, `/=`) or contiguous postfix `++`/`--`
    if (
        first.type === 'ident' &&
        second !== undefined &&
        second.type === 'op' &&
        (second.value === '+=' ||
            second.value === '-=' ||
            second.value === '*=' ||
            second.value === '/=' ||
            (stmt.length === 3 &&
                stmt[2]!.type === 'op' &&
                stmt[2]!.value === second.value &&
                second.endOffset === stmt[2]!.startOffset &&
                (second.value === '+' || second.value === '-')))
    ) {
        const identRaw = first.value;
        const identLower = identRaw.toLowerCase();
        if (identLower === 'm') {
            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: 'runtime-command',
                reason: 'runtime-command',
                detail: 'Magnetization configuration statement skipped during static parameter extraction.',
            });
            return;
        }
        if (
            identLower === 'pi' ||
            identLower === 'true' ||
            identLower === 'false' ||
            hasOwnKey(MUMAX3_RESERVED_SCALAR_CONSTANTS, identLower)
        ) {
            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: 'syntax-error',
                reason: 'syntax-error',
                detail: `Cannot mutate built-in constant '${identRaw}'.`,
            });
            return;
        }

        const canonicalParam = resolveCanonicalParamName(identRaw);
        const existing = varsLower.get(identLower);
        const invalidateTarget = (): void => {
            userVarsLower.delete(identLower);
            varsLower.delete(identLower);
            deleteExtractedParam(extracted, identLower);
        };

        if (existing === undefined) {
            invalidateTarget();
            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: 'evaluation-error',
                reason: 'unresolved-identifier',
                detail: `Cannot apply compound update to unresolved identifier '${identRaw}'.`,
            });
            return;
        }
        if (existing.kind !== 'scalar' || existing.scalar === undefined) {
            invalidateTarget();
            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: 'evaluation-error',
                reason: 'type-mismatch',
                detail: `Compound arithmetic update requires scalar '${identRaw}', got ${existing.kind}.`,
            });
            return;
        }

        const isIncDec = second.value === '+' || second.value === '-';
        let deltaVal = 1;
        let rhsText = stmtText;
        if (!isIncDec) {
            const rhsTokens = stmt.slice(2);
            rhsText = sliceText(script, rhsTokens);
            const rhsEval = new ScalarExpressionParser(
                rhsTokens,
                0,
                rhsTokens.length,
                varsLower,
            ).evaluateFull();
            if (!rhsEval.ok || rhsEval.value === null) {
                invalidateTarget();
                skipped.push({
                    line: stmtLine,
                    statement: stmtText,
                    kind:
                        rhsEval.reason === 'unsupported-call'
                            ? 'unsupported-expression'
                            : 'evaluation-error',
                    reason: rhsEval.reason ?? 'syntax-error',
                    detail: `Failed to evaluate compound assignment on '${canonicalParam ?? identRaw}': ${rhsEval.error ?? 'invalid expression'}`,
                });
                return;
            }
            deltaVal = rhsEval.value;
        }

        if (second.value === '/=' && deltaVal === 0) {
            invalidateTarget();
            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: 'evaluation-error',
                reason: 'division-by-zero',
                detail: `Division by zero in '/=' update on '${canonicalParam ?? identRaw}'.`,
            });
            return;
        }

        let updatedRaw: number;
        switch (second.value) {
            case '+=':
            case '+':
                updatedRaw = existing.scalar + deltaVal;
                break;
            case '-=':
            case '-':
                updatedRaw = existing.scalar - deltaVal;
                break;
            case '*=':
                updatedRaw = existing.scalar * deltaVal;
                break;
            default:
                updatedRaw = existing.scalar / deltaVal;
                break;
        }

        if (!Number.isFinite(updatedRaw)) {
            invalidateTarget();
            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: 'evaluation-error',
                reason: 'arithmetic-overflow',
                detail: `Compound update on '${canonicalParam ?? identRaw}' overflowed IEEE-754 float64 precision.`,
            });
            return;
        }

        const cleanUpdated = normalizeZero(updatedRaw);
        if (canonicalParam !== null && hasOwnKey(SCALAR_PARAM_MAP, identLower)) {
            const key = SCALAR_PARAM_MAP[identLower];
            extracted[key] = {
                value: cleanUpdated,
                line: stmtLine,
                expression: isIncDec ? stmtText : `${existing.scalar} ${second.value[0]} (${rhsText})`,
            };
            varsLower.set(identLower, { name: key, kind: 'scalar', scalar: cleanUpdated });
            return;
        }
        if (canonicalParam === null) {
            const entry: UserVarValue = { name: identRaw, kind: 'scalar', scalar: cleanUpdated };
            userVarsLower.set(identLower, entry);
            varsLower.set(identLower, entry);
            variables.push({
                name: identRaw,
                value: cleanUpdated,
                kind: 'scalar',
                line: stmtLine,
                operator: '=',
            });
            return;
        }

        invalidateTarget();
        skipped.push({
            line: stmtLine,
            statement: stmtText,
            kind: 'evaluation-error',
            reason: 'type-mismatch',
            detail: `Parameter '${canonicalParam}' does not support scalar compound assignment.`,
        });
        return;
    }

    // Case A: Assignment `Ident := expr` or `Ident = expr`
    if (
        first.type === 'ident' &&
        second !== undefined &&
        second.type === 'op' &&
        (second.value === ':=' || second.value === '=')
    ) {
        const op = second.value as ':=' | '=';
        const identRaw = first.value;
        const identLower = identRaw.toLowerCase();
        const rhsTokens = stmt.slice(2);
        const rhsText = sliceText(script, rhsTokens);

        // Runtime magnetization Config assignment `m = uniform(...)` / `m = neelskyrmion(...)`
        if (identLower === 'm') {
            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: 'runtime-command',
                reason: 'runtime-command',
                detail: 'Magnetization configuration initializer `m = ...` skipped during static parameter extraction.',
            });
            return;
        }

        // Non-physics MuMax3 I/O and formatting assignments (`outputFormat = OVF1_TEXT`, `SnapshotFormat = "png"`, `FilenameFormat = "%s_%06d"`)
        if (BENIGN_IO_CONFIG_VARS.has(identLower)) {
            const cleanRhs = stripSurroundingNewlines(rhsTokens);
            const isValidStringExprRhs = (() => {
                if (cleanRhs.length === 0 || !cleanRhs.some((t) => t.type === 'string')) {
                    return false;
                }
                let idx = 0;
                let expectTerm = true;
                while (idx < cleanRhs.length) {
                    while (idx < cleanRhs.length && cleanRhs[idx]!.type === 'newline') idx++;
                    if (idx >= cleanRhs.length) break;
                    const tk = cleanRhs[idx]!;
                    if (expectTerm) {
                        if (tk.type === 'string') {
                            idx++;
                            expectTerm = false;
                            continue;
                        }
                        if (
                            tk.type === 'ident' &&
                            (tk.value.toLowerCase() === 'sprint' ||
                                tk.value.toLowerCase() === 'sprintf') &&
                            idx + 1 < cleanRhs.length &&
                            cleanRhs[idx + 1]!.type === 'lparen'
                        ) {
                            let d = 0;
                            let closeAt = -1;
                            for (let m = idx + 1; m < cleanRhs.length; m++) {
                                if (cleanRhs[m]!.type === 'lparen') d++;
                                else if (cleanRhs[m]!.type === 'rparen') {
                                    d--;
                                    if (d === 0) {
                                        closeAt = m;
                                        break;
                                    }
                                }
                            }
                            if (closeAt === -1) return false;
                            idx = closeAt + 1;
                            expectTerm = false;
                            continue;
                        }
                        return false;
                    }
                    if (tk.type === 'op' && tk.value === '+') {
                        idx++;
                        expectTerm = true;
                        continue;
                    }
                    return false;
                }
                return !expectTerm;
            })();
            if (isValidStringExprRhs) {
                skipped.push({
                    line: stmtLine,
                    statement: stmtText,
                    kind: 'runtime-command',
                    reason: 'runtime-command',
                    detail: `MuMax3 output/formatting directive '${identRaw}' skipped during static parameter extraction.`,
                });
                return;
            }
            const ioEval = evaluateRhsTokens(cleanRhs, varsLower);
            if (ioEval.ok) {
                skipped.push({
                    line: stmtLine,
                    statement: stmtText,
                    kind: 'runtime-command',
                    reason: 'runtime-command',
                    detail: `MuMax3 output/formatting directive '${identRaw}' skipped during static parameter extraction.`,
                });
                return;
            }
            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind:
                    ioEval.reason === 'unsupported-call'
                        ? 'unsupported-expression'
                        : 'evaluation-error',
                reason: ioEval.reason,
                detail: `Failed to evaluate '${identRaw}': ${ioEval.detail}`,
            });
            return;
        }

        const canonicalParam = resolveCanonicalParamName(identRaw);

        // Known MuMax3 engine parameter assignment
        if (canonicalParam !== null) {
            const evalRes = evaluateRhsTokens(rhsTokens, varsLower);
            if (!evalRes.ok) {
                if (canonicalParam === 'B_ext') {
                    const dynB = tryExtractDynamicBext(rhsTokens, varsLower, stmtLine, rhsText);
                    if (dynB !== null) {
                        varsLower.delete(identLower);
                        delete extracted.B_ext;
                        extracted.dynamicExcitation = dynB;
                        skipped.push({
                            line: stmtLine,
                            statement: stmtText,
                            kind: 'unsupported-expression',
                            reason: 'unsupported-call',
                            detail: `Time-dependent dynamic excitation on 'B_ext' (${dynB.kind}) extracted for FMR/dynamics setup.`,
                        });
                        return;
                    }
                }
                varsLower.delete(identLower);
                deleteExtractedParam(extracted, identLower);
                skipped.push({
                    line: stmtLine,
                    statement: stmtText,
                    kind: evalRes.reason === 'unsupported-call' ? 'unsupported-expression' : 'evaluation-error',
                    reason: evalRes.reason,
                    detail: `Failed to evaluate '${canonicalParam}': ${evalRes.detail}`,
                });
                return;
            }
            if (canonicalParam === 'B_ext') {
                delete extracted.dynamicExcitation;
            }

            if (hasOwnKey(SCALAR_PARAM_MAP, identLower)) {
                const key = SCALAR_PARAM_MAP[identLower];
                if (evalRes.kind !== 'scalar') {
                    varsLower.delete(identLower);
                    delete extracted[key];
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'type-mismatch',
                        detail: `Parameter '${key}' expects a scalar numeric value, got ${evalRes.kind}.`,
                    });
                    return;
                }
                const cleanScalar = normalizeZero(evalRes.scalar);
                extracted[key] = {
                    value: cleanScalar,
                    line: stmtLine,
                    expression: rhsText,
                };
                varsLower.set(identLower, { name: key, kind: 'scalar', scalar: cleanScalar });
                return;
            }

            if (hasOwnKey(VECTOR_PARAM_MAP, identLower)) {
                const key = VECTOR_PARAM_MAP[identLower];
                if (evalRes.kind !== 'vector') {
                    varsLower.delete(identLower);
                    delete extracted[key];
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'type-mismatch',
                        detail: `Parameter '${key}' expects a 3D vector(x, y, z), got ${evalRes.kind}.`,
                    });
                    return;
                }
                extracted[key] = {
                    value: evalRes.vector,
                    line: stmtLine,
                    expression: rhsText,
                };
                varsLower.set(identLower, { name: key, kind: 'vector', vector: evalRes.vector });
                return;
            }

            if (hasOwnKey(BOOLEAN_PARAM_MAP, identLower)) {
                const key = BOOLEAN_PARAM_MAP[identLower];
                if (evalRes.kind !== 'boolean') {
                    varsLower.delete(identLower);
                    delete extracted[key];
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'type-mismatch',
                        detail: `Parameter '${key}' expects a boolean (true or false), got ${evalRes.kind}.`,
                    });
                    return;
                }
                extracted[key] = {
                    value: evalRes.boolean,
                    line: stmtLine,
                    expression: rhsText,
                };
                varsLower.set(identLower, { name: key, kind: 'boolean', boolean: evalRes.boolean });
                return;
            }

            if (canonicalParam === 'FixedLayerPosition') {
                if (evalRes.kind === 'fixed-layer-pos') {
                    const posScalar = evalRes.pos === 'FIXEDLAYER_TOP' ? 1 : 2;
                    extracted.FixedLayerPosition = {
                        value: evalRes.pos,
                        line: stmtLine,
                        expression: rhsText,
                    };
                    varsLower.set(identLower, {
                        name: 'FixedLayerPosition',
                        kind: 'scalar',
                        scalar: posScalar,
                    });
                    return;
                }
                if (evalRes.kind === 'scalar' && (evalRes.scalar === 1 || evalRes.scalar === 2)) {
                    extracted.FixedLayerPosition = {
                        value: evalRes.scalar === 1 ? 'FIXEDLAYER_TOP' : 'FIXEDLAYER_BOTTOM',
                        line: stmtLine,
                        expression: rhsText,
                    };
                    varsLower.set(identLower, {
                        name: 'FixedLayerPosition',
                        kind: 'scalar',
                        scalar: evalRes.scalar,
                    });
                    return;
                }
                varsLower.delete(identLower);
                delete extracted.FixedLayerPosition;
                skipped.push({
                    line: stmtLine,
                    statement: stmtText,
                    kind: 'evaluation-error',
                    reason: 'type-mismatch',
                    detail: 'FixedLayerPosition expects FIXEDLAYER_TOP or FIXEDLAYER_BOTTOM.',
                });
                return;
            }
        }

        // User variable declaration/assignment (`nx := 256`, `Lx := nx * dx`, `nx = 512`)
        if (
            identLower === 'pi' ||
            identLower === 'true' ||
            identLower === 'false' ||
            hasOwnKey(MUMAX3_RESERVED_SCALAR_CONSTANTS, identLower)
        ) {
            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: 'syntax-error',
                reason: 'syntax-error',
                detail: `Cannot shadow built-in constant '${identRaw}'.`,
            });
            return;
        }

        const evalRes = evaluateRhsTokens(rhsTokens, varsLower);
        if (!evalRes.ok) {
            if (isRecognizedNonScalarObjectRhs(rhsTokens, nonScalarVarsLower)) {
                userVarsLower.delete(identLower);
                varsLower.delete(identLower);
                nonScalarVarsLower.add(identLower);
                skipped.push({
                    line: stmtLine,
                    statement: stmtText,
                    kind: 'runtime-command',
                    reason: 'runtime-command',
                    detail: `MuMax3 geometry/quantity object binding '${identRaw}' tracked for static audit.`,
                });
                return;
            }
            // Invalidate any prior binding so later statements do not silently read a stale value
            userVarsLower.delete(identLower);
            varsLower.delete(identLower);
            nonScalarVarsLower.delete(identLower);
            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: evalRes.reason === 'unsupported-call' ? 'unsupported-expression' : 'evaluation-error',
                reason: evalRes.reason,
                detail: `Cannot resolve variable '${identRaw}': ${evalRes.detail}`,
            });
            return;
        }
        nonScalarVarsLower.delete(identLower);

        if (evalRes.kind === 'scalar' || evalRes.kind === 'fixed-layer-pos') {
            const val =
                evalRes.kind === 'scalar'
                    ? normalizeZero(evalRes.scalar)
                    : evalRes.pos === 'FIXEDLAYER_TOP'
                      ? 1
                      : 2;
            const entry: UserVarValue = { name: identRaw, kind: 'scalar', scalar: val };
            userVarsLower.set(identLower, entry);
            varsLower.set(identLower, entry);
            variables.push({ name: identRaw, value: val, kind: 'scalar', line: stmtLine, operator: op });
            return;
        }
        if (evalRes.kind === 'vector') {
            const entry: UserVarValue = { name: identRaw, kind: 'vector', vector: evalRes.vector };
            userVarsLower.set(identLower, entry);
            varsLower.set(identLower, entry);
            variables.push({ name: identRaw, value: evalRes.vector, kind: 'vector', line: stmtLine, operator: op });
            return;
        }
        if (evalRes.kind === 'boolean') {
            const entry: UserVarValue = { name: identRaw, kind: 'boolean', boolean: evalRes.boolean };
            userVarsLower.set(identLower, entry);
            varsLower.set(identLower, entry);
            variables.push({ name: identRaw, value: evalRes.boolean, kind: 'boolean', line: stmtLine, operator: op });
            return;
        }

        userVarsLower.delete(identLower);
        varsLower.delete(identLower);
        skipped.push({
            line: stmtLine,
            statement: stmtText,
            kind: 'evaluation-error',
            reason: 'type-mismatch',
            detail: `Unsupported value kind assigned to variable '${identRaw}'.`,
        });
        return;
    }

    // Case B: Method invocation `Target.Method(args...)` (notably `<Param>.SetRegion(id, expr)`)
    if (
        stmt.length >= 5 &&
        first.type === 'ident' &&
        second !== undefined &&
        second.type === 'dot' &&
        stmt[2]!.type === 'ident' &&
        stmt[3]!.type === 'lparen' &&
        stmt[stmt.length - 1]!.type === 'rparen'
    ) {
        let depth = 0;
        let singleMethodCall = false;
        for (let k = 3; k < stmt.length; k++) {
            if (stmt[k]!.type === 'lparen') {
                depth++;
            } else if (stmt[k]!.type === 'rparen') {
                depth--;
                if (depth === 0) {
                    singleMethodCall = k === stmt.length - 1;
                    break;
                }
            }
        }

        if (singleMethodCall) {
            const targetRaw = first.value;
            const methodRaw = stmt[2]!.value;
            const methodLower = methodRaw.toLowerCase();
            const innerTokens = stmt.slice(4, stmt.length - 1);

            if (methodLower === 'setregion') {
                const args = splitCallArguments(innerTokens);
                if (args === null || args.length !== 2) {
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'syntax-error',
                        reason: 'invalid-argument',
                        detail: '.SetRegion(regionId, value) requires exactly 2 arguments.',
                    });
                    return;
                }
                const idEval = evalScalarArg(args[0]!, varsLower);
                if (!idEval.ok || idEval.value === null) {
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: idEval.reason ?? 'syntax-error',
                        detail: `Failed to evaluate .SetRegion region index: ${idEval.error ?? 'invalid expression'}`,
                    });
                    return;
                }

                const regionId = normalizeZero(idEval.value);
                const valText = sliceText(script, args[1]!);
                const valEval = evaluateRhsTokens(args[1]!, varsLower);
                const scalarValue = valEval.ok && valEval.kind === 'scalar' ? valEval.scalar : null;
                const vectorValue = valEval.ok && valEval.kind === 'vector' ? valEval.vector : null;
                const booleanValue =
                    valEval.ok && valEval.kind === 'boolean' ? valEval.boolean : null;
                const canonicalParameter = resolveCanonicalParamName(targetRaw);

                extracted.setRegions.push({
                    parameter: targetRaw,
                    canonicalParameter,
                    regionId,
                    valueExpression: valText,
                    scalarValue,
                    vectorValue,
                    booleanValue,
                    line: stmtLine,
                });

                skipped.push({
                    line: stmtLine,
                    statement: stmtText,
                    kind: 'region-override',
                    reason: 'region-scoped-override',
                    detail: `Region-scoped override on '${canonicalParameter ?? targetRaw}' for region ${regionId} recorded separately from global homogeneous baseline.`,
                });
                return;
            }

            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: 'runtime-command',
                reason: 'runtime-command',
                detail: `Method call '${targetRaw}.${methodRaw}(...)' skipped by static parameter parser.`,
            });
            return;
        }
    }

    // Case C: Top-level function call `FuncName(args...)`
    if (
        stmt.length >= 3 &&
        first.type === 'ident' &&
        second !== undefined &&
        second.type === 'lparen' &&
        stmt[stmt.length - 1]!.type === 'rparen'
    ) {
        // Verify opening lparen at index 1 closes at the final token
        let depth = 0;
        let singleCall = false;
        for (let k = 1; k < stmt.length; k++) {
            if (stmt[k]!.type === 'lparen') {
                depth++;
            } else if (stmt[k]!.type === 'rparen') {
                depth--;
                if (depth === 0) {
                    singleCall = k === stmt.length - 1;
                    break;
                }
            }
        }

        if (singleCall) {
            const fnRaw = first.value;
            const fnLower = fnRaw.toLowerCase();
            const innerTokens = stmt.slice(2, stmt.length - 1);

            if (fnLower === 'setmesh') {
                const args = splitCallArguments(innerTokens);
                if (args === null || args.length !== 9) {
                    delete extracted.grid;
                    delete extracted.cellSize;
                    delete extracted.pbc;
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'invalid-argument',
                        detail: 'SetMesh(Nx, Ny, Nz, dx, dy, dz, Rx, Ry, Rz) requires exactly 9 arguments.',
                    });
                    return;
                }
                const vals: number[] = [];
                for (let a = 0; a < 9; a++) {
                    const r = evalScalarArg(args[a]!, varsLower);
                    if (!r.ok || r.value === null) {
                        delete extracted.grid;
                        delete extracted.cellSize;
                        delete extracted.pbc;
                        skipped.push({
                            line: stmtLine,
                            statement: stmtText,
                            kind: 'evaluation-error',
                            reason: r.reason ?? 'syntax-error',
                            detail: `Failed to evaluate SetMesh argument ${a + 1}: ${r.error ?? 'invalid expression'}`,
                        });
                        return;
                    }
                    vals.push(normalizeZero(r.value));
                }
                if (
                    !Number.isSafeInteger(vals[0]) ||
                    vals[0]! < 1 ||
                    !Number.isSafeInteger(vals[1]) ||
                    vals[1]! < 1 ||
                    !Number.isSafeInteger(vals[2]) ||
                    vals[2]! < 1
                ) {
                    delete extracted.grid;
                    delete extracted.cellSize;
                    delete extracted.pbc;
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'invalid-argument',
                        detail: 'SetMesh grid counts (Nx, Ny, Nz) must be positive integers >= 1.',
                    });
                    return;
                }
                if (vals[3]! <= 0 || vals[4]! <= 0 || vals[5]! <= 0) {
                    delete extracted.grid;
                    delete extracted.cellSize;
                    delete extracted.pbc;
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'invalid-argument',
                        detail: 'SetMesh cell sizes (dx, dy, dz) must be strictly positive > 0.',
                    });
                    return;
                }
                if (
                    !Number.isSafeInteger(vals[6]) ||
                    vals[6]! < 0 ||
                    !Number.isSafeInteger(vals[7]) ||
                    vals[7]! < 0 ||
                    !Number.isSafeInteger(vals[8]) ||
                    vals[8]! < 0
                ) {
                    delete extracted.grid;
                    delete extracted.cellSize;
                    delete extracted.pbc;
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'invalid-argument',
                        detail: 'SetMesh PBC repeat counts (Rx, Ry, Rz) must be non-negative integers >= 0.',
                    });
                    return;
                }
                extracted.grid = { Nx: vals[0]!, Ny: vals[1]!, Nz: vals[2]!, line: stmtLine };
                extracted.cellSize = { dx: vals[3]!, dy: vals[4]!, dz: vals[5]!, line: stmtLine };
                extracted.pbc = { rx: vals[6]!, ry: vals[7]!, rz: vals[8]!, line: stmtLine };
                return;
            }

            if (fnLower === 'setgridsize') {
                const args = splitCallArguments(innerTokens);
                if (args === null || args.length !== 3) {
                    delete extracted.grid;
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'invalid-argument',
                        detail: 'SetGridsize(Nx, Ny, Nz) requires exactly 3 arguments.',
                    });
                    return;
                }
                const vals: [number, number, number] = [0, 0, 0];
                for (let a = 0; a < 3; a++) {
                    const r = evalScalarArg(args[a]!, varsLower);
                    if (!r.ok || r.value === null) {
                        delete extracted.grid;
                        skipped.push({
                            line: stmtLine,
                            statement: stmtText,
                            kind: 'evaluation-error',
                            reason: r.reason ?? 'syntax-error',
                            detail: `Failed to evaluate SetGridsize argument ${a + 1}: ${r.error ?? 'invalid expression'}`,
                        });
                        return;
                    }
                    if (!Number.isSafeInteger(r.value) || r.value < 1) {
                        delete extracted.grid;
                        skipped.push({
                            line: stmtLine,
                            statement: stmtText,
                            kind: 'evaluation-error',
                            reason: 'invalid-argument',
                            detail: `SetGridsize argument ${a + 1} must be a positive integer >= 1 (got ${r.value}).`,
                        });
                        return;
                    }
                    vals[a] = normalizeZero(r.value);
                }
                extracted.grid = {
                    Nx: vals[0],
                    Ny: vals[1],
                    Nz: vals[2],
                    line: stmtLine,
                };
                return;
            }

            if (fnLower === 'setcellsize') {
                const args = splitCallArguments(innerTokens);
                if (args === null || args.length !== 3) {
                    delete extracted.cellSize;
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'invalid-argument',
                        detail: 'SetCellsize(dx, dy, dz) requires exactly 3 arguments.',
                    });
                    return;
                }
                const vals: [number, number, number] = [0, 0, 0];
                for (let a = 0; a < 3; a++) {
                    const r = evalScalarArg(args[a]!, varsLower);
                    if (!r.ok || r.value === null) {
                        delete extracted.cellSize;
                        skipped.push({
                            line: stmtLine,
                            statement: stmtText,
                            kind: 'evaluation-error',
                            reason: r.reason ?? 'syntax-error',
                            detail: `Failed to evaluate SetCellsize argument ${a + 1}: ${r.error ?? 'invalid expression'}`,
                        });
                        return;
                    }
                    if (r.value <= 0) {
                        delete extracted.cellSize;
                        skipped.push({
                            line: stmtLine,
                            statement: stmtText,
                            kind: 'evaluation-error',
                            reason: 'invalid-argument',
                            detail: `SetCellsize argument ${a + 1} must be strictly positive > 0 (got ${r.value}).`,
                        });
                        return;
                    }
                    vals[a] = normalizeZero(r.value);
                }
                extracted.cellSize = {
                    dx: vals[0],
                    dy: vals[1],
                    dz: vals[2],
                    line: stmtLine,
                };
                return;
            }

            if (fnLower === 'setpbc') {
                const args = splitCallArguments(innerTokens);
                if (args === null || args.length !== 3) {
                    delete extracted.pbc;
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'invalid-argument',
                        detail: 'SetPBC(rx, ry, rz) requires exactly 3 arguments.',
                    });
                    return;
                }
                const vals: [number, number, number] = [0, 0, 0];
                for (let a = 0; a < 3; a++) {
                    const r = evalScalarArg(args[a]!, varsLower);
                    if (!r.ok || r.value === null) {
                        delete extracted.pbc;
                        skipped.push({
                            line: stmtLine,
                            statement: stmtText,
                            kind: 'evaluation-error',
                            reason: r.reason ?? 'syntax-error',
                            detail: `Failed to evaluate SetPBC argument ${a + 1}: ${r.error ?? 'invalid expression'}`,
                        });
                        return;
                    }
                    if (!Number.isSafeInteger(r.value) || r.value < 0) {
                        delete extracted.pbc;
                        skipped.push({
                            line: stmtLine,
                            statement: stmtText,
                            kind: 'evaluation-error',
                            reason: 'invalid-argument',
                            detail: `SetPBC argument ${a + 1} must be a non-negative integer >= 0 (got ${r.value}).`,
                        });
                        return;
                    }
                    vals[a] = normalizeZero(r.value);
                }
                extracted.pbc = {
                    rx: vals[0],
                    ry: vals[1],
                    rz: vals[2],
                    line: stmtLine,
                };
                return;
            }

            if (fnLower === 'setsolver') {
                const args = splitCallArguments(innerTokens);
                if (args === null || args.length !== 1) {
                    delete extracted.SetSolver;
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'invalid-argument',
                        detail: 'SetSolver(id) requires exactly 1 integer argument.',
                    });
                    return;
                }
                const r = evalScalarArg(args[0]!, varsLower);
                if (!r.ok || r.value === null) {
                    delete extracted.SetSolver;
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: r.reason ?? 'syntax-error',
                        detail: `Failed to evaluate SetSolver argument: ${r.error ?? 'invalid expression'}`,
                    });
                    return;
                }
                if (!Number.isSafeInteger(r.value)) {
                    delete extracted.SetSolver;
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'invalid-argument',
                        detail: `SetSolver(id) requires an integer solver ID (got ${r.value}).`,
                    });
                    return;
                }
                extracted.SetSolver = {
                    value: normalizeZero(r.value),
                    line: stmtLine,
                    expression: sliceText(script, args[0]!),
                };
                return;
            }

            if (fnLower === 'thermseed') {
                const args = splitCallArguments(innerTokens);
                if (args === null || args.length !== 1) {
                    delete extracted.ThermSeed;
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'invalid-argument',
                        detail: 'ThermSeed(seed) requires exactly 1 integer argument.',
                    });
                    return;
                }
                const r = evalScalarArg(args[0]!, varsLower);
                if (!r.ok || r.value === null) {
                    delete extracted.ThermSeed;
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: r.reason ?? 'syntax-error',
                        detail: `Failed to evaluate ThermSeed argument: ${r.error ?? 'invalid expression'}`,
                    });
                    return;
                }
                if (!Number.isSafeInteger(r.value)) {
                    delete extracted.ThermSeed;
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'invalid-argument',
                        detail: `ThermSeed(seed) requires a safe integer seed (got ${r.value}).`,
                    });
                    return;
                }
                extracted.ThermSeed = {
                    value: normalizeZero(r.value),
                    line: stmtLine,
                    expression: sliceText(script, args[0]!),
                };
                return;
            }

            if (fnLower === 'defregion') {
                const args = splitCallArguments(innerTokens);
                if (args === null || args.length !== 2) {
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: 'invalid-argument',
                        detail: 'DefRegion(regionId, shape) requires exactly 2 arguments.',
                    });
                    return;
                }
                const idRes = evalScalarArg(args[0]!, varsLower);
                if (!idRes.ok || idRes.value === null) {
                    skipped.push({
                        line: stmtLine,
                        statement: stmtText,
                        kind: 'evaluation-error',
                        reason: idRes.reason ?? 'syntax-error',
                        detail: `Failed to evaluate DefRegion index: ${idRes.error ?? 'invalid expression'}`,
                    });
                    return;
                }
                extracted.defRegions.push({
                    regionId: normalizeZero(idRes.value),
                    shapeExpression: sliceText(script, args[1]!),
                    line: stmtLine,
                });
                return;
            }

            if (
                fnLower === 'addfieldterm' ||
                fnLower === 'addedensterm' ||
                fnLower === 'addenergyterm' ||
                fnLower === 'addedensdensity'
            ) {
                extracted.hasCustomFieldTerm = true;
                skipped.push({
                    line: stmtLine,
                    statement: stmtText,
                    kind: 'unsupported-expression',
                    reason: 'unsupported-call',
                    detail: `Custom effective field/energy term '${fnRaw}(...)' detected; custom terms are not folded into standard homogeneous formulas.`,
                });
                return;
            }

            if (BENIGN_RUNTIME_CALLS.has(fnLower)) {
                if (fnLower === 'tableautosave' || fnLower === 'run') {
                    const args = splitCallArguments(innerTokens);
                    if (args !== null && args.length === 1) {
                        const argRes = evalScalarArg(args[0]!, varsLower);
                        if (argRes.ok && argRes.value !== null && argRes.value > 0) {
                            const cleanVal = normalizeZero(argRes.value);
                            if (fnLower === 'tableautosave') {
                                extracted.tableAutoSaveDt = {
                                    value: cleanVal,
                                    line: stmtLine,
                                    expression: sliceText(script, args[0]!),
                                };
                            } else {
                                extracted.runDuration = {
                                    value: cleanVal,
                                    line: stmtLine,
                                    expression: sliceText(script, args[0]!),
                                };
                            }
                        }
                    }
                }
                skipped.push({
                    line: stmtLine,
                    statement: stmtText,
                    kind: 'runtime-command',
                    reason: 'runtime-command',
                    detail: `MuMax3 runtime/output command '${fnRaw}(...)' skipped during static parameter extraction.`,
                });
                return;
            }

            skipped.push({
                line: stmtLine,
                statement: stmtText,
                kind: 'unsupported-expression',
                reason: 'unsupported-call',
                detail: `Unsupported or unknown function call '${fnRaw}(...)' skipped by static parser.`,
            });
            return;
        }
    }

    // Fallback: any other unrecognized statement (e.g. standalone expression, compound operator, syntax error)
    skipped.push({
        line: stmtLine,
        statement: stmtText,
        kind: 'syntax-error',
        reason: 'syntax-error',
        detail: 'Unrecognized or unsupported top-level statement in static .mx3 parser.',
    });
}
