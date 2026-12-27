import { Fragment, type JSX } from 'preact';
import {
    tokenizeUnitDisplay,
    type CalculatorFieldKey,
    type StructuredSiPreview,
    type UnitDisplayPart,
} from '../../../utils/calculator/index.ts';

/**
 * Pure Light-DOM semantic math symbol renderer (`0` `innerHTML`, `0` KaTeX, `0` raw underscores).
 * Renders proper italic physics variables (`<var class="typo-math-base">`) paired with
 * semantic `<sub>` and `<sup>` elements so typography themes can style variables cleanly.
 */
export function MathSym(props: {
    readonly symbol: CalculatorFieldKey | string;
    readonly className?: string;
}): JSX.Element {
    const cls = props.className ? `typo-math-var ${props.className}` : 'typo-math-var';
    const s = props.symbol;

    switch (s) {
        case 'M_s':
            return (
                <span class={cls}>
                    <var class="typo-math-base">M</var>
                    <sub class="typo-math-sub">s</sub>
                </span>
            );
        case 'A_ex':
            return (
                <span class={cls}>
                    <var class="typo-math-base">A</var>
                    <sub class="typo-math-sub">ex</sub>
                </span>
            );
        case 'K_u1':
            return (
                <span class={cls}>
                    <var class="typo-math-base">K</var>
                    <sub class="typo-math-sub">u1</sub>
                </span>
            );
        case 'D_ind':
            return (
                <span class={cls}>
                    <var class="typo-math-base">D</var>
                    <sub class="typo-math-sub">ind</sub>
                </span>
            );
        case 'D_bulk':
            return (
                <span class={cls}>
                    <var class="typo-math-base">D</var>
                    <sub class="typo-math-sub">bulk</sub>
                </span>
            );
        case 'K_s':
            return (
                <span class={cls}>
                    <var class="typo-math-base">K</var>
                    <sub class="typo-math-sub">s</sub>
                </span>
            );
        case 'D_s':
            return (
                <span class={cls}>
                    <var class="typo-math-base">D</var>
                    <sub class="typo-math-sub">s</sub>
                </span>
            );
        case 'D':
            return (
                <span class={cls}>
                    <var class="typo-math-base">D</var>
                </span>
            );
        case 'alpha':
            return (
                <span class={cls}>
                    <var class="typo-math-base">{'\u03b1'}</var>
                </span>
            );
        case 'g_factor':
        case 'g':
            return (
                <span class={cls}>
                    <var class="typo-math-base">g</var>
                </span>
            );
        case 't':
            return (
                <span class={cls}>
                    <var class="typo-math-base">t</var>
                </span>
            );
        case 'Lx':
            return (
                <span class={cls}>
                    <var class="typo-math-base">L</var>
                    <sub class="typo-math-sub">x</sub>
                </span>
            );
        case 'Ly':
            return (
                <span class={cls}>
                    <var class="typo-math-base">L</var>
                    <sub class="typo-math-sub">y</sub>
                </span>
            );
        case 'Lz':
            return (
                <span class={cls}>
                    <var class="typo-math-base">L</var>
                    <sub class="typo-math-sub">z</sub>
                </span>
            );
        case 'dx':
            return (
                <span class={cls}>
                    <span class="typo-math-roman">d</span>
                    <var class="typo-math-base">x</var>
                </span>
            );
        case 'dy':
            return (
                <span class={cls}>
                    <span class="typo-math-roman">d</span>
                    <var class="typo-math-base">y</var>
                </span>
            );
        case 'dz':
            return (
                <span class={cls}>
                    <span class="typo-math-roman">d</span>
                    <var class="typo-math-base">z</var>
                </span>
            );
        case 'Nx':
            return (
                <span class={cls}>
                    <var class="typo-math-base">N</var>
                    <sub class="typo-math-sub">x</sub>
                </span>
            );
        case 'Ny':
            return (
                <span class={cls}>
                    <var class="typo-math-base">N</var>
                    <sub class="typo-math-sub">y</sub>
                </span>
            );
        case 'Nz':
            return (
                <span class={cls}>
                    <var class="typo-math-base">N</var>
                    <sub class="typo-math-sub">z</sub>
                </span>
            );
        case 'PBC_x':
            return (
                <span class={cls}>
                    <span class="typo-math-roman">PBC</span>
                    <sub class="typo-math-sub">x</sub>
                </span>
            );
        case 'PBC_y':
            return (
                <span class={cls}>
                    <span class="typo-math-roman">PBC</span>
                    <sub class="typo-math-sub">y</sub>
                </span>
            );
        case 'PBC_z':
            return (
                <span class={cls}>
                    <span class="typo-math-roman">PBC</span>
                    <sub class="typo-math-sub">z</sub>
                </span>
            );
        case 'theta_B_deg':
            return (
                <span class={cls}>
                    <var class="typo-math-base">{'\u03b8'}</var>
                    <sub class="typo-math-sub">B</sub>
                </span>
            );
        case 'B_z':
            return (
                <span class={cls}>
                    <var class="typo-math-base">B</var>
                    <sub class="typo-math-sub">z</sub>
                </span>
            );
        case 'B_ext':
            return (
                <span class={cls}>
                    <var class="typo-math-base">B</var>
                    <sub class="typo-math-sub">ext</sub>
                </span>
            );
        case 'l_ex':
            return (
                <span class={cls}>
                    <var class="typo-math-base">l</var>
                    <sub class="typo-math-sub">ex</sub>
                </span>
            );
        case 'Delta_eff':
            return (
                <span class={cls}>
                    <var class="typo-math-base">{'\u0394'}</var>
                    <sub class="typo-math-sub">eff</sub>
                </span>
            );
        case 'Delta_0':
            return (
                <span class={cls}>
                    <var class="typo-math-base">{'\u0394'}</var>
                    <sub class="typo-math-sub">0</sub>
                </span>
            );
        case 'delta_DW':
            return (
                <span class={cls}>
                    <var class="typo-math-base">{'\u03b4'}</var>
                    <sub class="typo-math-sub">DW</sub>
                </span>
            );
        case 'Q':
            return (
                <span class={cls}>
                    <var class="typo-math-base">Q</var>
                </span>
            );
        case 'K_eff':
            return (
                <span class={cls}>
                    <var class="typo-math-base">K</var>
                    <sub class="typo-math-sub">eff</sub>
                </span>
            );
        case 'K_d':
            return (
                <span class={cls}>
                    <var class="typo-math-base">K</var>
                    <sub class="typo-math-sub">d</sub>
                </span>
            );
        case 'kappa':
            return (
                <span class={cls}>
                    <var class="typo-math-base">{'\u03ba'}</var>
                </span>
            );
        case 'L_D':
            return (
                <span class={cls}>
                    <var class="typo-math-base">L</var>
                    <sub class="typo-math-sub">D</sub>
                </span>
            );
        case 'B_Keff':
            return (
                <span class={cls}>
                    <var class="typo-math-base">B</var>
                    <sub class="typo-math-sub">K,eff</sub>
                </span>
            );
        case 'sigma_0':
            return (
                <span class={cls}>
                    <var class="typo-math-base">{'\u03c3'}</var>
                    <sub class="typo-math-sub">0</sub>
                </span>
            );
        case 'sigma_DW':
            return (
                <span class={cls}>
                    <var class="typo-math-base">{'\u03c3'}</var>
                    <sub class="typo-math-sub">DW</sub>
                </span>
            );
        case 'D_c':
            return (
                <span class={cls}>
                    <var class="typo-math-base">D</var>
                    <sub class="typo-math-sub">c</sub>
                </span>
            );
        case 'xi_DMI':
            return (
                <span class={cls}>
                    <var class="typo-math-base">{'\u03be'}</var>
                    <sub class="typo-math-sub">DMI</sub>
                </span>
            );
        case 'l_c':
            return (
                <span class={cls}>
                    <var class="typo-math-base">l</var>
                    <sub class="typo-math-sub">c</sub>
                </span>
            );
        case 't_c':
            return (
                <span class={cls}>
                    <var class="typo-math-base">t</var>
                    <sub class="typo-math-sub">c</sub>
                </span>
            );
        case 'R_sd':
            return (
                <span class={cls}>
                    <var class="typo-math-base">R</var>
                    <sub class="typo-math-sub">sd</sub>
                </span>
            );
        case 'B_s':
            return (
                <span class={cls}>
                    <var class="typo-math-base">B</var>
                    <sub class="typo-math-sub">s</sub>
                </span>
            );
        case 'B_K':
            return (
                <span class={cls}>
                    <var class="typo-math-base">B</var>
                    <sub class="typo-math-sub">K</sub>
                </span>
            );
        case 'B_DMI':
            return (
                <span class={cls}>
                    <var class="typo-math-base">B</var>
                    <sub class="typo-math-sub">DMI</sub>
                </span>
            );
        case 'B_D':
            return (
                <span class={cls}>
                    <var class="typo-math-base">B</var>
                    <sub class="typo-math-sub">D</sub>
                </span>
            );
        case 'B_W_0':
            return (
                <span class={cls}>
                    <var class="typo-math-base">B</var>
                    <sub class="typo-math-sub">W,0</sub>
                </span>
            );
        case 'B_W_DMI':
            return (
                <span class={cls}>
                    <var class="typo-math-base">B</var>
                    <sub class="typo-math-sub">W,DMI</sub>
                </span>
            );
        case 'B_sw(theta_B)':
        case 'B_sw':
            return (
                <span class={cls}>
                    <var class="typo-math-base">B</var>
                    <sub class="typo-math-sub">SW</sub>
                    <span class="typo-math-roman">(</span>
                    <var class="typo-math-base">{'\u03b8'}</var>
                    <sub class="typo-math-sub">B</sub>
                    <span class="typo-math-roman">)</span>
                </span>
            );
        case 'dN':
            return (
                <span class={cls}>
                    <span class="typo-math-roman">{'\u0394'}</span>
                    <var class="typo-math-base">N</var>
                </span>
            );
        case 'l_min':
            return (
                <span class={cls}>
                    <var class="typo-math-base">l</var>
                    <sub class="typo-math-sub">min</sub>
                </span>
            );
        case 'dx/l_min':
            return (
                <span class={cls}>
                    <span class="typo-math-roman">d</span>
                    <var class="typo-math-base">x</var>
                    <span class="typo-math-roman">/</span>
                    <var class="typo-math-base">l</var>
                    <sub class="typo-math-sub">min</sub>
                </span>
            );
        case 'dz/l_min':
            return (
                <span class={cls}>
                    <span class="typo-math-roman">d</span>
                    <var class="typo-math-base">z</var>
                    <span class="typo-math-roman">/</span>
                    <var class="typo-math-base">l</var>
                    <sub class="typo-math-sub">min</sub>
                </span>
            );
        case 'max(dx,dy)/l_min':
        case 'lateralResolutionRatio':
            return (
                <span class={cls}>
                    <span class="typo-math-roman">max(d</span>
                    <var class="typo-math-base">x</var>
                    <span class="typo-math-roman">, d</span>
                    <var class="typo-math-base">y</var>
                    <span class="typo-math-roman">) / </span>
                    <var class="typo-math-base">l</var>
                    <sub class="typo-math-sub">min</sub>
                </span>
            );
        case 'd_act / l_min':
        case 'activeResolutionRatio':
            return (
                <span class={cls}>
                    <var class="typo-math-base">d</var>
                    <sub class="typo-math-sub">act</sub>
                    <span class="typo-math-roman"> / </span>
                    <var class="typo-math-base">l</var>
                    <sub class="typo-math-sub">min</sub>
                </span>
            );
        case 'dtheta_max':
        case 'dtheta_max_deg':
            return (
                <span class={cls}>
                    <span class="typo-math-roman">{'\u0394'}</span>
                    <var class="typo-math-base">{'\u03b8'}</var>
                    <sub class="typo-math-sub">max</sub>
                </span>
            );
        case 'cells / DW':
            return (
                <span class={cls}>
                    <var class="typo-math-base">N</var>
                    <sub class="typo-math-sub">cells/DW</sub>
                </span>
            );
        case 'VRAM_est':
        case 'vramEstimateMB':
            return (
                <span class={cls}>
                    <span class="typo-math-roman">VRAM</span>
                    <sub class="typo-math-sub">est</sub>
                </span>
            );
        case 'temperature_K':
        case 'T':
            return (
                <span class={cls}>
                    <var class="typo-math-base">T</var>
                </span>
            );
        case 'thickness_m':
            return (
                <span class={cls}>
                    <var class="typo-math-base">t</var>
                </span>
            );
        default: {
            const usIdx = s.indexOf('_');
            if (usIdx > 0 && usIdx < s.length - 1) {
                return (
                    <span class={cls}>
                        <var class="typo-math-base">{s.slice(0, usIdx)}</var>
                        <sub class="typo-math-sub">{s.slice(usIdx + 1)}</sub>
                    </span>
                );
            }
            return (
                <span class={cls}>
                    <var class="typo-math-base">{s}</var>
                </span>
            );
        }
    }
}

function replaceMicroAndSpecialBase(base: string): string {
    if (base === 'angstrom') return '\u00c5';
    if (base === 'deg') return '\u00b0';
    if (base === 'um') return '\u03bcm';
    if (base === 'uT') return '\u03bcT';
    if (base === 'us') return '\u03bcs';
    if (base.startsWith('uJ/')) return `\u03bcJ/${base.slice(3)}`;
    return base;
}

/**
 * Formats canonical unit strings for plain-text `<select>` `<option>` labels where HTML
 * prohibits child `<sup>` nodes (e.g., `'kJ/m^3'` -> `'kJ/m³'`, `'mJ/m^2'` -> `'mJ/m²'`,
 * `'angstrom'` -> `'Å'`, `'deg'` -> `'°'`).
 */
export function formatOptionUnitText(unit: string): string {
    if (!unit || unit === '1') return '';
    const cleaned = replaceMicroAndSpecialBase(unit);
    return cleaned
        .replace(/\^2\b/g, '\u00b2')
        .replace(/\^3\b/g, '\u00b3')
        .replace(/\^-1\b/g, '\u207b\u00b9')
        .replace(/\^-2\b/g, '\u207b\u00b2')
        .replace(/\^-3\b/g, '\u207b\u00b3');
}

/**
 * Semantic HTML compound unit renderer (`kJ/m` + `<sup>3</sup>`, `mJ/m` + `<sup>2</sup>`,
 * `μm`, `Å`, `°`). Returns `null` for dimensionless quantities (`''` or `'1'`) so fake `1`
 * suffixes are strictly omitted.
 */
export function TypoUnit(props: {
    readonly unit: string;
    readonly parts?: readonly UnitDisplayPart[];
    readonly className?: string;
}): JSX.Element | null {
    if (!props.unit || props.unit === '1') {
        return null;
    }
    const resolvedParts = props.parts ?? tokenizeUnitDisplay(props.unit);
    if (resolvedParts.length === 0) {
        return null;
    }
    const cls = props.className ? `typo-unit ${props.className}` : 'typo-unit';
    return (
        <span class={cls}>
            {resolvedParts.map((part, idx) => {
                const base = replaceMicroAndSpecialBase(part.base);
                return part.sup !== undefined ? (
                    <Fragment key={idx}>
                        {base}
                        <sup>{part.sup}</sup>
                    </Fragment>
                ) : (
                    <Fragment key={idx}>{base}</Fragment>
                );
            })}
        </span>
    );
}

/**
 * Copyable SI equivalence preview renderer (`= 1.50 × 10⁻¹¹ J/m`) styled with `.typo-code`
 * so themes like `T1` can keep raw copyable SI strings in weight-400 monospace.
 */
export function TypoSiPreview(props: {
    readonly preview: StructuredSiPreview | null;
    readonly className?: string;
}): JSX.Element | null {
    const p = props.preview;
    if (p === null) return null;
    const cls = props.className ? `typo-code ${props.className}` : 'typo-code';

    if (p.useScientific && p.exponent !== 0) {
        return (
            <span class={cls}>
                {'= '}
                {p.mantissa}
                {' \u00d7 10'}
                <sup>{String(p.exponent)}</sup>
                {p.siUnit && p.siUnit !== '1' ? (
                    <>
                        {' '}
                        <TypoUnit unit={p.siUnit} parts={p.siUnitParts} />
                    </>
                ) : null}
            </span>
        );
    }

    return (
        <span class={cls}>
            {'= '}
            {p.copyText}
            {p.siUnit && p.siUnit !== '1' ? (
                <>
                    {' '}
                    <TypoUnit unit={p.siUnit} parts={p.siUnitParts} />
                </>
            ) : null}
        </span>
    );
}
