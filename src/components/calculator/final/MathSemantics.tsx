/**
 * Lazy-Loaded 3-Section `(i)` Parameter Information Catalog and Unified Popover Card
 * (`src/components/calculator/final/MathSemantics.tsx`).
 *
 * Covers ALL 159 calculator parameters (78 derived outputs + 81 Core, mode, ansatz, and
 * Specialized Lab inputs) with uniform typography across:
 *   1. Mathematical Definition (`数学定义`)
 *   2. Physical Meaning (`物理意义`)
 *   3. Conventions & Notes (`物理约定`)
 *
 * Strictly Light-DOM Preact JSX:
 * - Zero raw HTML string injection, zero KaTeX runtime, zero `U+2014` em-dashes.
 * - Inline mathematical variables (`l_ex`, `Delta_eff`, `K_eff`, `dx`, etc.) render via
 *   `<MathSym />` and literal MuMax3 identifiers (`Msat`, `FixDt`, `SetSolver(2)`, etc.)
 *   render via `<code class="cf-code">`, leaving zero raw ASCII `l_ex` leaks in prose.
 */

import type { ComponentChildren, JSX } from 'preact';
import { biCopy } from '../../../utils/calculator/bi.ts';
import type { BilingualCopy } from '../../../utils/calculator/types.ts';
import {
    ChemUnit,
    FIELD_KEY_TO_INFO_ID,
    MathSym,
    RichBiProse,
    SiPreview,
    renderRichPhysicsProse,
    type DerivedInfoId,
} from './MathTokens.tsx';

export {
    ChemUnit,
    FIELD_KEY_TO_INFO_ID,
    MathSym,
    RichBiProse,
    SiPreview,
    renderRichPhysicsProse,
    type DerivedInfoId,
};

export interface DerivedQuantitySpec {
    readonly equation: () => ComponentChildren;
    readonly meaning: BilingualCopy;
    readonly convention: BilingualCopy;
}

export const DERIVED_QUANTITY_INFO: Readonly<Record<DerivedInfoId, DerivedQuantitySpec>> =
    Object.freeze({
        l_ex: {
            equation: () => (
                <span>
                    <MathSym symbol="l_ex" /> = {'\u221a'}[2 <MathSym symbol="A_ex" /> / (
                    <MathSym symbol="mu_0" /> <MathSym symbol="M_s" />
                    <sup>2</sup>)]
                </span>
            ),
            meaning: biCopy(
                'Magnetostatic exchange length governing vortex cores, N\u00e9el caps, and soft-magnetic stray-field curling.',
                '静磁交换特征长度，决定涡旋核半径、N\u00e9el 端帽与软磁体退磁卷曲尺度。',
            ),
            convention: biCopy(
                'Defined with factor 2 inside the square root (standard MuMax3 / Donahue & Porter convention). Keep lateral cell sizes dx, dy \u2264 0.5 l_ex.',
                '采用根号内含因子 2 的微磁学与 MuMax3 标准定义；有限差分横向网格需满足 dx, dy \u2264 0.5 l_ex。',
            ),
        },
        Delta_eff: {
            equation: () => (
                <span>
                    <MathSym symbol="Delta_eff" /> = {'\u221a'}(<MathSym symbol="A_ex" /> /{' '}
                    <MathSym symbol="K_eff" />){'  '}
                    <span class="text-text-muted">
                        (<MathSym symbol="K_eff" /> &gt; 0)
                    </span>
                </span>
            ),
            meaning: biCopy(
                'Effective Bloch/N\u00e9el domain-wall width parameter renormalized by thin-film or 3D prism shape demagnetization.',
                '计入薄膜或三维棱柱退磁重整化后的有效畴壁宽度特征参数。',
            ),
            convention: biCopy(
                'Defined strictly in the PMA regime (K_eff > 0). In high-Q hard magnets where Delta_eff < l_ex, Delta_eff becomes the stricter mesh scale l_min.',
                '仅在有效垂直易轴区间 (K_eff > 0) 有定义；当强各向异性导致 \u0394_eff < l_ex 时，\u0394_eff 成为决定网格步长上限的控制尺度 l_min。',
            ),
        },
        Delta_0: {
            equation: () => (
                <span>
                    <MathSym symbol="Delta_0" /> = {'\u221a'}(<MathSym symbol="A_ex" /> /{' '}
                    <MathSym symbol="K_u1" />){'  '}
                    <span class="text-text-muted">
                        (<MathSym symbol="K_u1" /> &gt; 0)
                    </span>
                </span>
            ),
            meaning: biCopy(
                'Intrinsic crystalline wall-width parameter neglecting magnetostatic shape demagnetization.',
                '不计静磁形状退磁重整化时的本征磁晶畴壁宽度参数。',
            ),
            convention: biCopy(
                'Defined strictly for K_u1 > 0; approaches Delta_eff only when quality factor Q \u226b 1.',
                '严格仅对 K_u1 > 0 有定义；仅在高品质因数极限 (Q \u226b 1) 下趋近于有效畴壁宽度 \u0394_eff。',
            ),
        },
        delta_DW: {
            equation: () => (
                <span>
                    <MathSym symbol="delta_DW" /> = {'\u03c0'} <MathSym symbol="Delta_eff" /> ={' '}
                    {'\u03c0\u221a'}(<MathSym symbol="A_ex" /> / <MathSym symbol="K_eff" />)
                </span>
            ),
            meaning: biCopy(
                'Lilley tangent-intercept full domain-wall width across the 180\u00b0 magnetization transition.',
                'Lilley 切线截距定义的 180\u00b0 磁畴壁全宽。',
            ),
            convention: biCopy(
                'Differs from the exponential wall parameter Delta_eff by factor \u03c0 \u2248 3.1416; verify which convention a paper reports.',
                '与指数剖面特征宽度 \u0394_eff 相差因子 \u03c0 \u2248 3.1416；核对文献畴壁宽度时需区分两者。',
            ),
        },
        K_eff: {
            equation: () => (
                <span>
                    <MathSym symbol="K_eff" /> = <MathSym symbol="K_u1" /> {'\u2212'} {'\u00bd'}{' '}
                    <MathSym symbol="mu_0" /> <MathSym symbol="M_s" />
                    <sup>2</sup> [<MathSym symbol="N_z" /> {'\u2212'} min(<MathSym symbol="N_x" />,{' '}
                    <MathSym symbol="N_y" />)]
                </span>
            ),
            meaning: biCopy(
                'Net perpendicular effective anisotropy energy density competing crystalline uniaxial K_u1 against shape demagnetization.',
                '单轴磁晶各向异性与静磁形状退磁竞争后的净有效垂直各向异性能密度。',
            ),
            convention: biCopy(
                'K_eff > 0 indicates perpendicular easy-axis (PMA); K_eff < 0 indicates easy-plane / in-plane magnetization; K_eff = 0 marks spin-reorientation compensation.',
                'K_eff > 0 对应垂直易轴 (PMA)；K_eff < 0 对应易面/面内磁化；K_eff = 0 为自旋重取向补偿点。',
            ),
        },
        K_d: {
            equation: () => (
                <span>
                    <MathSym symbol="K_d" /> = {'\u00bd'} <MathSym symbol="mu_0" />{' '}
                    <MathSym symbol="M_s" />
                    <sup>2</sup>
                </span>
            ),
            meaning: biCopy(
                'Magnetostatic stray-field energy density (infinite thin-film perpendicular demagnetizing barrier).',
                '静磁退磁特征能量密度（无限大超薄膜垂直饱和时的形状退磁能垒）。',
            ),
            convention: biCopy(
                'Serves as the natural magnetostatic reference scale for quality factor Q = K_u1 / K_d.',
                '作为品质因数 Q = K_u1 / K_d 的静磁参考能量密度基准。',
            ),
        },
        Q: {
            equation: () => (
                <span>
                    <MathSym symbol="Q" /> = <MathSym symbol="K_u1" /> / <MathSym symbol="K_d" /> =
                    2 <MathSym symbol="K_u1" /> / (<MathSym symbol="mu_0" />{' '}
                    <MathSym symbol="M_s" />
                    <sup>2</sup>)
                </span>
            ),
            meaning: biCopy(
                'Dimensionless magnetic quality factor measuring uniaxial anisotropy strength relative to dipolar stray-field energy.',
                '无量纲磁品质因数，表征单轴各向异性能与偶极静磁退磁能之比。',
            ),
            convention: biCopy(
                'Dimensionless scalar: Q > 1 sustains thin-film PMA (K_eff > 0); 0 < Q < 1 yields demagnetization-dominated easy-plane behavior.',
                '纯无量纲量：超薄膜中 Q > 1 维持净垂直易轴 (PMA)，0 < Q < 1 为静磁退磁主导的面内易面态。',
            ),
        },
        kappa: {
            equation: () => (
                <span>
                    <MathSym symbol="kappa" /> = |<MathSym symbol="D" />| /{' '}
                    <MathSym symbol="D_c" /> = {'\u03c0'} |<MathSym symbol="D" />| / [4{'\u221a'}(
                    <MathSym symbol="A_ex" /> <MathSym symbol="K_eff" />)]
                </span>
            ),
            meaning: biCopy(
                'Dimensionless chiral stability ratio comparing DMI energy gain against achiral domain-wall cost.',
                '无量纲手性稳定参数，衡量 DMI 能量增益与无手性畴壁能之比。',
            ),
            convention: biCopy(
                '0 < \u03ba < 1 (\u03c3_DW > 0): metastable isolated skyrmions in a collinear background; \u03ba \u2265 1 (\u03c3_DW \u2264 0): spontaneous chiral stripe / spiral proliferation.',
                '0 < \u03ba < 1 (\u03c3_DW > 0) 为共线铁磁背景中的孤立亚稳斯格明子区；\u03ba \u2265 1 (\u03c3_DW \u2264 0) 自发演化为手性螺旋或迷宫条纹畴。',
            ),
        },
        L_D: {
            equation: () => (
                <span>
                    <MathSym symbol="L_D" /> = 4{'\u03c0'} <MathSym symbol="A_ex" /> / |
                    <MathSym symbol="D" />|
                </span>
            ),
            meaning: biCopy(
                'Zero-anisotropy helical / cycloidal pitch length set purely by exchange-DMI competition.',
                '仅由交换刚度与 DMI 竞争决定的零各向异性本征螺旋调制周期。',
            ),
            convention: biCopy(
                'When L_D approaches cell size dx, spatial spin rotation per cell exceeds safe finite-difference discretization bounds.',
                '当螺旋周期 L_D 较小时，需确保单网格自旋夹角 \u0394\u03b8_max < 20\u00b0 以抑制有限差分离散色散误差。',
            ),
        },
        B_Keff: {
            equation: () => (
                <span>
                    <MathSym symbol="B_Keff" /> = 2 <MathSym symbol="K_eff" /> /{' '}
                    <MathSym symbol="M_s" />
                </span>
            ),
            meaning: biCopy(
                'Effective perpendicular anisotropy field governing Kittel FMR dispersion and hard-axis saturation.',
                '决定 Kittel 铁磁共振频率与难轴饱和外场的有效各向异性场。',
            ),
            convention: biCopy(
                'Positive for PMA (OOP easy axis); negative when shape demagnetization favors the film plane.',
                '正值代表面外易轴 (PMA)，负值代表退磁主导的面内易面状态。',
            ),
        },
        sigma_0: {
            equation: () => (
                <span>
                    <MathSym symbol="sigma_0" /> = 4{'\u221a'}(<MathSym symbol="A_ex" />{' '}
                    <MathSym symbol="K_eff" />)
                </span>
            ),
            meaning: biCopy(
                'Achiral Bloch/N\u00e9el 1D domain-wall surface energy density without DMI reduction.',
                '不计 DMI 能量折减时的经典无手性一维磁畴壁面能量密度。',
            ),
            convention: biCopy(
                'Evaluated using effective K_eff (> 0) in the local thin-film limit.',
                '在局域超薄膜近似下采用重整化后的有效各向异性 K_eff (> 0) 计算。',
            ),
        },
        sigma_DW: {
            equation: () => (
                <span>
                    <MathSym symbol="sigma_DW" /> = 4{'\u221a'}(<MathSym symbol="A_ex" />{' '}
                    <MathSym symbol="K_eff" />) {'\u2212'} {'\u03c0'} |<MathSym symbol="D" />|
                </span>
            ),
            meaning: biCopy(
                'Chiral domain-wall surface energy density reduced by interfacial or bulk DMI.',
                '经界面或体相 DMI 能量降低后的手性磁畴壁面能量密度。',
            ),
            convention: biCopy(
                'Sign reversal (\u03c3_DW < 0 at |D| > D_c) triggers spontaneous domain wall proliferation into spin spirals.',
                '当 |D| > D_c 导致 \u03c3_DW < 0 时，体系发生自发畴壁增殖并进入螺旋/迷宫条纹态。',
            ),
        },
        D_c: {
            equation: () => (
                <span>
                    <MathSym symbol="D_c" /> = 4{'\u221a'}(<MathSym symbol="A_ex" />{' '}
                    <MathSym symbol="K_eff" />) / {'\u03c0'}
                </span>
            ),
            meaning: biCopy(
                'Critical DMI threshold at which chiral domain-wall energy \u03c3_DW vanishes (\u03ba = 1).',
                '令手性磁畴壁能 \u03c3_DW 恰好降为零 (\u03ba = 1) 的临界 DMI 阈值。',
            ),
            convention: biCopy(
                'Marks the thermodynamic boundary between collinear ferromagnetism and spontaneous chiral modulations at B = 0.',
                '标志零外场下共线铁磁基态与自发手性调制态的热力学边界。',
            ),
        },
        xi_DMI: {
            equation: () => (
                <span>
                    <MathSym symbol="xi_DMI" /> = 2 <MathSym symbol="A_ex" /> / |
                    <MathSym symbol="D" />|
                </span>
            ),
            meaning: biCopy(
                'Chiral DMI twist length governing free-boundary edge canting in confined nanostructures.',
                '控制有限尺寸纳米结构自由边界处边缘自旋倾斜的手性特征长度。',
            ),
            convention: biCopy(
                'Related to helical pitch via L_D = 2\u03c0 \u03be_DMI; controls MuMax3 Neumann boundary condition twist.',
                '与零场螺旋周期满足 L_D = 2\u03c0 \u03be_DMI，直接决定 MuMax3 自由边界条件下的边缘倾角梯度。',
            ),
        },
        l_c: {
            equation: () => (
                <span>
                    <MathSym symbol="l_c" /> = <MathSym symbol="sigma_DW" /> / (
                    <MathSym symbol="mu_0" /> <MathSym symbol="M_s" />
                    <sup>2</sup>)
                </span>
            ),
            meaning: biCopy(
                'Thiele characteristic material length comparing chiral wall energy against magnetostatic energy.',
                '表征手性畴壁能与静磁能相对强弱的 Thiele 特征材料长度。',
            ),
            convention: biCopy(
                'In thick vdW flakes where t / l_c \u226b 1, dipolar flux closure and vertical hybrid Bloch-N\u00e9el twisting become significant.',
                '当厚片样品满足 t / l_c \u226b 1 时，三维偶极磁通闭合与厚度方向混合手性扭转不可忽略。',
            ),
        },
        l_c_0: {
            equation: () => (
                <span>
                    <MathSym symbol="l_c_0" /> = <MathSym symbol="sigma_0" /> / (
                    <MathSym symbol="mu_0" /> <MathSym symbol="M_s" />
                    <sup>2</sup>)
                </span>
            ),
            meaning: biCopy(
                'Achiral Thiele characteristic length evaluated from bare wall energy \u03c3_0.',
                '由无手性畴壁能 \u03c3_0 定义的经典 Thiele 特征长度。',
            ),
            convention: biCopy(
                'Remains positive whenever K_eff > 0, even when strong DMI drives l_c < 0.',
                '只要 K_eff > 0 即保持正值，可用于强 DMI (\u03c3_DW < 0) 区间的厚度比参比。',
            ),
        },
        t_c: {
            equation: () => (
                <span>
                    <MathSym symbol="t_c" /> = 2{'\u03c0'} <MathSym symbol="Delta_0" /> = 2{'\u03c0'}
                    {'\u221a'}(<MathSym symbol="A_ex" /> / <MathSym symbol="K_u1" />)
                </span>
            ),
            meaning: biCopy(
                'Hubert-Sch\u00e4fer weak-stripe critical film thickness above which moderate perpendicular anisotropy (0 < Q < 1) cants out of the plane.',
                'Hubert-Sch\u00e4fer 弱条纹畴临界膜厚：在 0 < Q < 1 区间超过该厚度后，磁化开始偏离面内形成周期弱条纹畴。',
            ),
            convention: biCopy(
                'Evaluated for K_u1 > 0 as 2\u03c0 \u0394_0; distinct from the high-Q dipolar Thiele bubble thickness scale ~4 l_c.',
                '针对 K_u1 > 0 按 2\u03c0 \u0394_0 计算（需与高 Q 值强垂直各向异性下的 Thiele 磁泡条纹特征厚度 ~4 l_c 区分）。',
            ),
        },
        R_sd: {
            equation: () => (
                <span>
                    <MathSym symbol="R_sd" /> = 36 {'\u221a'}(<MathSym symbol="A_ex" />{' '}
                    <MathSym symbol="K_u1" />) / (<MathSym symbol="mu_0" />{' '}
                    <MathSym symbol="M_s" />
                    <sup>2</sup>)
                </span>
            ),
            meaning: biCopy(
                'Kittel spherical single-domain critical radius balancing domain-wall formation cost against dipolar energy.',
                '平衡磁畴壁生成代价与偶极退磁能的球形颗粒单畴临界半径。',
            ),
            convention: biCopy(
                'Evaluated for K_u1 > 0 using uniaxial wall energy scale 4\u221a(A_ex K_u1).',
                '针对 K_u1 > 0 体系采用本征单轴畴壁能标度 4\u221a(A_ex K_u1) 给出。',
            ),
        },
        B_s: {
            equation: () => (
                <span>
                    <MathSym symbol="B_s" /> = <MathSym symbol="mu_0" /> <MathSym symbol="M_s" />
                </span>
            ),
            meaning: biCopy(
                'Saturation magnetic induction (demagnetizing field needed to saturate an infinite thin film out-of-plane when K_u1 = 0).',
                '饱和磁感应强度（K_u1 = 0 无限大薄膜垂直饱和所需的退磁场标度）。',
            ),
            convention: biCopy(
                'Directly converts M_s [A/m] into magnetic flux density [T] (1 T = 795.775 kA/m).',
                '将饱和磁化强度 M_s [A/m] 直接映射为磁感应强度 [T]（1 T \u2248 795.775 kA/m）。',
            ),
        },
        B_K: {
            equation: () => (
                <span>
                    <MathSym symbol="B_K" /> = 2 <MathSym symbol="K_u1" /> /{' '}
                    <MathSym symbol="M_s" />
                </span>
            ),
            meaning: biCopy(
                'Intrinsic crystalline uniaxial anisotropy field before magnetostatic demagnetization subtraction.',
                '未扣除形状退磁场前的本征单轴磁晶各向异性场。',
            ),
            convention: biCopy(
                'In thin-film geometry, B_K,eff = B_K \u2212 \u03bc_0 M_s.',
                '在无限大超薄膜极限下满足 B_K,eff = B_K \u2212 \u03bc_0 M_s。',
            ),
        },
        B_DMI: {
            equation: () => (
                <span>
                    <MathSym symbol="B_DMI" /> = |<MathSym symbol="D" />| / (
                    <MathSym symbol="M_s" /> <MathSym symbol="Delta_eff" />)
                </span>
            ),
            meaning: biCopy(
                'Effective chiral DMI internal field acting across the domain-wall center to stabilize N\u00e9el chirality.',
                '作用于磁畴壁中心以锁定手性织构的有效内部 DMI 场。',
            ),
            convention: biCopy(
                'Sets the in-plane field scale required to overcome chiral N\u00e9el lock-in during SOT switching.',
                '决定自旋轨道力矩 (SOT) 翻转或外场测量中克服手性锁定所需的面内磁场量级。',
            ),
        },
        B_D: {
            equation: () => (
                <span>
                    <MathSym symbol="B_D" /> = <MathSym symbol="D" />
                    <sup>2</sup> / (2 <MathSym symbol="A_ex" /> <MathSym symbol="M_s" />)
                </span>
            ),
            meaning: biCopy(
                'Conical helix saturation field scale required to unwind a pure exchange-DMI spiral.',
                '将纯交换-DMI 螺旋/圆锥相完全拉直饱和所需的特征磁场标度。',
            ),
            convention: biCopy(
                'Governs high-DMI helimagnetic phase diagrams (e.g., B20 chiral magnets).',
                '常用于强体相或界面 DMI 螺旋磁体相图的饱和场估算。',
            ),
        },
        B_W_0: {
            equation: () => (
                <span>
                    <MathSym symbol="B_W_0" /> = {'\u00bd'} <MathSym symbol="alpha" />{' '}
                    <MathSym symbol="B_s" /> = {'\u00bd'} <MathSym symbol="alpha" />{' '}
                    <MathSym symbol="mu_0" /> <MathSym symbol="M_s" />
                </span>
            ),
            meaning: biCopy(
                'Schryer-Walker 1D achiral domain-wall breakdown field in the thin-wall transverse demagnetization limit.',
                '薄畴壁横向退磁极限下的经典 Schryer-Walker 一维无手性磁畴壁击穿场。',
            ),
            convention: biCopy(
                'Upper achiral 1D thin-wall bound; in ultrathin films (t \u226a \u0394_eff), reduced transverse wall demag lowers the bare achiral breakdown field while DMI raises B_W,DMI.',
                '代表薄壁一维无手性上限；超薄膜 (t \u226a \u0394_eff) 中畴壁横向退磁因子减小会降低无手性击穿场，而界面 DMI 则显著抬升 B_W,DMI。',
            ),
        },
        B_W_DMI: {
            equation: () => (
                <span>
                    <MathSym symbol="B_W_DMI" /> {'\u2248'} ({'\u03c0'} / 2){' '}
                    <MathSym symbol="alpha" /> <MathSym symbol="B_DMI" />
                </span>
            ),
            meaning: biCopy(
                'DMI-enhanced Walker breakdown field in chiral ultrathin PMA films (Thiaville et al. 2012).',
                '手性超薄垂直磁化膜中经强 DMI 显著提升的 Walker 击穿场（Thiaville 等 2012）。',
            ),
            convention: biCopy(
                'Explains why chiral Pt/Co N\u00e9el walls sustain high steady-state velocities far above classical Walker limits.',
                '解释了强 DMI 手性 N\u00e9el 畴壁为何能在远超经典 Walker 极限的驱动下维持高速稳态运动。',
            ),
        },
        B_sw: {
            equation: () => (
                <span>
                    <MathSym symbol="B_sw" /> = |<MathSym symbol="B_Keff" />| / (cos
                    <sup>2/3</sup>
                    <MathSym symbol="theta_B_deg" /> + sin<sup>2/3</sup>
                    <MathSym symbol="theta_B_deg" />)<sup>3/2</sup>
                </span>
            ),
            meaning: biCopy(
                'Coherent Stoner-Wohlfarth macrospin nucleation / switching field at field angle \u03b8_B.',
                '外场极角 \u03b8_B 下的单宏自旋一致转动 Stoner-Wohlfarth 翻转场。',
            ),
            convention: biCopy(
                'Upper coherent bound (Brown paradox): real extended films nucleate reverse domains at lower fields via defects or edges.',
                '代表一致翻转理论上限（Brown 佯谬）；实际大面积薄膜常在缺陷或边缘处以更低外场形核翻转。',
            ),
        },
        N_x: {
            equation: () => (
                <span>
                    <MathSym symbol="N_x" /> + <MathSym symbol="N_y" /> + <MathSym symbol="N_z" />{' '}
                    = 1
                </span>
            ),
            meaning: biCopy(
                'Volume-averaged magnetostatic demagnetizing factor along x (0 in thin film; Aharoni exact formula in 3D prism).',
                '沿 x 方向的体积平均静磁退磁因子（超薄膜极限为 0；三维棱柱采用 Aharoni 精确解析解）。',
            ),
            convention: biCopy(
                'Normalized in SI units such that N_x + N_y + N_z = 1.',
                '采用国际单位制归一化约定：N_x + N_y + N_z = 1。',
            ),
        },
        N_y: {
            equation: () => (
                <span>
                    <MathSym symbol="N_x" /> + <MathSym symbol="N_y" /> + <MathSym symbol="N_z" />{' '}
                    = 1
                </span>
            ),
            meaning: biCopy(
                'Volume-averaged magnetostatic demagnetizing factor along y.',
                '沿 y 方向的体积平均静磁退磁因子。',
            ),
            convention: biCopy(
                'Equals 0 in infinite thin-film sheet; computed from L_x, L_y, L_z in 3D prism mode.',
                '无限大超薄膜下为 0；三维棱柱模式下由 L_x, L_y, L_z 精确积分求得。',
            ),
        },
        N_z: {
            equation: () => (
                <span>
                    <MathSym symbol="N_z" /> = 1 {'\u2212'} <MathSym symbol="N_x" /> {'\u2212'}{' '}
                    <MathSym symbol="N_y" />
                </span>
            ),
            meaning: biCopy(
                'Out-of-plane magnetostatic demagnetizing factor along z (1 in infinite thin film).',
                '沿垂直膜面 z 方向的静磁退磁因子（无限大超薄膜极限下为 1）。',
            ),
            convention: biCopy(
                'Decreases below 1 in narrow nanostructures or thick pillars, raising K_eff.',
                '在窄纳米柱或厚块体中小于 1，从而减弱形状退磁并提高有效垂直各向异性 K_eff。',
            ),
        },
        l_min: {
            equation: () => (
                <span>
                    <MathSym symbol="l_min" /> = min(<MathSym symbol="l_ex" />,{' '}
                    <MathSym symbol="Delta_eff" />, <MathSym symbol="xi_DMI" />)
                </span>
            ),
            meaning: biCopy(
                'Stricter physical exchange, domain-wall, or chiral twist scale governing finite-difference cell size in MuMax3.',
                '决定 MuMax3 有限差分网格步长安全上限的最严格交换、畴壁或手性扭转物理尺度。',
            ),
            convention: biCopy(
                'Pass: d / l_min < 0.50; Warn: 0.50 \u2264 d / l_min \u2264 0.75; Fail: d / l_min > 0.75 (falls back from \u0394_eff to \u0394_0 when K_eff \u2264 0 < K_u1).',
                '离散判据：步长比 < 0.50 为通过；0.50 至 0.75 为临界警告；> 0.75 为未通过（易引发人工网格钉扎）。',
            ),
        },
        lateralResolutionRatio: {
            equation: () => (
                <span>
                    max(<MathSym symbol="dx" />, <MathSym symbol="dy" />) /{' '}
                    <MathSym symbol="l_min" /> {'\u2264'} 0.50
                </span>
            ),
            meaning: biCopy(
                'Dimensionless lateral discretization ratio comparing in-plane cell spacing against l_min.',
                '衡量面内网格步长相对于最严格特征长度 l_min 的无量纲离散分辨率比值。',
            ),
            convention: biCopy(
                'Keep \u2264 0.50 for quantitative domain-wall, skyrmion, and FMR dispersion accuracy.',
                '定量模拟磁畴壁、斯格明子与自旋波色散时建议保持该比值 \u2264 0.50。',
            ),
        },
        'dz/l_min': {
            equation: () => (
                <span>
                    <MathSym symbol="dz" /> / <MathSym symbol="l_min" />
                </span>
            ),
            meaning: biCopy(
                'Vertical discretization ratio along film thickness z.',
                '厚度 z 方向的纵向离散步长比值。',
            ),
            convention: biCopy(
                'Automatically bypassed when Nz = 1 (2D single-layer slab has zero vertical finite-difference derivative).',
                '当 Nz = 1 时自动豁免纵向差分惩罚（单层二维薄板在 z 方向无有限差分导数）。',
            ),
        },
        dtheta_max_deg: {
            equation: () => (
                <span>
                    <MathSym symbol="dtheta_max" /> {'\u2248'} max(<MathSym symbol="dx" />,{' '}
                    <MathSym symbol="dy" />) {'\u00b7'} max(1/<MathSym symbol="Delta_eff" />, 2
                    {'\u03c0'}/<MathSym symbol="L_D" />)
                </span>
            ),
            meaning: biCopy(
                'Estimated maximum spin rotation angle between adjacent finite-difference cells across a wall or helix.',
                '相邻有限差分格点间在畴壁中心或螺旋调制区的最大自旋旋转夹角估计值。',
            ),
            convention: biCopy(
                'MuMax3 finite-difference exchange accuracy degrades noticeably once neighbor angle exceeds ~20\u00b0.',
                '当相邻格点自旋夹角超过 ~20\u00b0 时，有限差分拉普拉斯算子的交换场精度明显退化。',
            ),
        },
        cells_per_DW: {
            equation: () => (
                <span>
                    <MathSym symbol="cells_per_DW" /> = <MathSym symbol="delta_DW" /> / max(
                    <MathSym symbol="dx" />, <MathSym symbol="dy" />)
                </span>
            ),
            meaning: biCopy(
                'Number of lateral grid cells spanning the full Lilley domain-wall width \u03c0 \u0394_eff.',
                '横跨完整 Lilley 磁畴壁宽度 (\u03c0 \u0394_eff) 的横向网格单元数。',
            ),
            convention: biCopy(
                'At least ~6 cells across \u03b4_DW (corresponding to dx \u2264 0.5 \u0394_eff) prevents artificial coercive pinning.',
                '完整畴壁宽度内至少包含约 6 个网格单元（对应 dx \u2264 0.5 \u0394_eff）方可抑制人工数值矫顽力。',
            ),
        },
        vramEstimateMB: {
            equation: () => (
                <span>
                    <MathSym symbol="VRAM_est" /> {'\u2248'} (112 <var class="cf-math-base">N</var>
                    <sub>tot</sub> + 36 <var class="cf-math-base">N</var>
                    <sub>FFT</sub>) / 2<sup>20</sup> [MB]
                </span>
            ),
            meaning: biCopy(
                'Estimated GPU memory footprint for MuMax3 single-precision magnetization, RK45 stages, and cuFFT demag kernel buffers.',
                '估算的 MuMax3 单精度磁化场、RK45 多级缓冲及零填充 cuFFT 退磁核显存占用。',
            ),
            convention: biCopy(
                'Prime factors > 7 in Nx, Ny, Nz prevent fast radix-2/3/5/7 cuFFT paths and inflate execution time.',
                '若 Nx, Ny, Nz 含有大于 7 的质因数，将偏离 cuFFT 高效基路径并显著拖慢退磁卷积速度。',
            ),
        },
        Q_topo: {
            equation: () => (
                <span>
                    <MathSym symbol="Q" /> = (1 / 4{'\u03c0'}) {'\u222c'}{' '}
                    <var class="cf-math-base">m</var> {'\u00b7'} ({'\u2202'}
                    <sub>x</sub>
                    <var class="cf-math-base">m</var> {'\u00d7'} {'\u2202'}
                    <sub>y</sub>
                    <var class="cf-math-base">m</var>) d<var class="cf-math-base">x</var> d
                    <var class="cf-math-base">y</var> = (<MathSym symbol="m" /> / 2)[cos{' '}
                    {'\u0398'}(0) {'\u2212'} cos {'\u0398'}(<var class="cf-math-base">R</var>)]
                </span>
            ),
            meaning: biCopy(
                'Continuum Pontryagin skyrmion number counting how many times the 2D spin field wraps the unit sphere.',
                '连续极限下的 Pontryagin 拓扑荷（斯格明子数），表征二维自旋矢量场包覆单位球面的次数。',
            ),
            convention: biCopy(
                'For core polarity p = -1 in a +z background with vorticity m = +1, Q = -1; invariant under global SO(3) bimeron rotations.',
                '对于 +z 铁磁背景中的负核 (p = -1)、涡度 m = +1 斯格明子有 Q = -1；全局 SO(3) 双麦纫自旋旋转严格保持 Q 不变。',
            ),
        },
        Q_BL: {
            equation: () => (
                <span>
                    <MathSym symbol="Q_BL" /> = (1 / 4{'\u03c0'}) {'\u2211'} {'\u03a9'}
                    <sub>ijk</sub>,{'  '}tan({'\u03a9'}
                    <sub>ijk</sub>/2) = <var class="cf-math-base">m</var>
                    <sub>i</sub>
                    {'\u00b7'}(<var class="cf-math-base">m</var>
                    <sub>j</sub>
                    {'\u00d7'}
                    <var class="cf-math-base">m</var>
                    <sub>k</sub>) / (1 + <var class="cf-math-base">m</var>
                    <sub>i</sub>
                    {'\u00b7'}
                    <var class="cf-math-base">m</var>
                    <sub>j</sub> + <var class="cf-math-base">m</var>
                    <sub>j</sub>
                    {'\u00b7'}
                    <var class="cf-math-base">m</var>
                    <sub>k</sub> + <var class="cf-math-base">m</var>
                    <sub>k</sub>
                    {'\u00b7'}
                    <var class="cf-math-base">m</var>
                    <sub>i</sub>)
                </span>
            ),
            meaning: biCopy(
                'Discrete Berg-L\u00fcscher lattice topological charge integrated from geodesic spherical triangles across the 2D mesh.',
                '在二维离散网格上由测地线球面三角形立体角求和得到的 Berg-L\u00fcscher 晶格拓扑荷。',
            ),
            convention: biCopy(
                'Converges to continuum Q when neighbor spin angles stay \u2264 30\u00b0; coarse cells cause artificial topological charge loss.',
                '当相邻格点自旋夹角 \u2264 30\u00b0 时收敛至连续极限整数/半整数 Q；过粗网格会引发拓扑荷坍缩与反极折叠。',
            ),
        },
        C_eff_LTEM: {
            equation: () => (
                <span>
                    <MathSym symbol="C_eff" />(<var class="cf-math-base">X</var>,{' '}
                    <var class="cf-math-base">Y</var>; <var class="cf-math-base">{'\u03b2'}</var>)
                    = [({'\u2202'}
                    <sub>x</sub>
                    <var class="cf-math-base">m</var>
                    <sub>y</sub> {'\u2212'} (1 / cos<sup>2</sup>
                    <var class="cf-math-base">{'\u03b2'}</var>) {'\u2202'}
                    <sub>y</sub>
                    <var class="cf-math-base">m</var>
                    <sub>x</sub>) {'\u2212'} ({'\u2202'}
                    <sub>x</sub>
                    <var class="cf-math-base">m</var>
                    <sub>z</sub>) tan <var class="cf-math-base">{'\u03b2'}</var>]
                    <sub>(x=X, y=Y/cos {'\u03b2'})</sub>
                </span>
            ),
            meaning: biCopy(
                'Effective thin-sample magnetic phase Laplacian source governing defocused Fresnel L-TEM contrast under specimen tilt \u03b2 around the x-axis.',
                '样品绕 x 轴倾斜角 \u03b2 下控制散焦 Fresnel L-TEM 磁衬度的薄样品有效磁相位旋度源项。',
            ),
            convention: biCopy(
                'Includes exact 1 / cos\u00b2\u03b2 from tilted path length t / cos \u03b2 and foreshortened detector derivative \u2202/\u2202Y = (1 / cos \u03b2) \u2202/\u2202y. Pure N\u00e9el skyrmions vanish at \u03b2 = 0\u00b0 and show bipolar crescents at \u03b2 \u2260 0\u00b0.',
                '精确计入倾斜束程 t / cos \u03b2 与探测器投影导数 \u2202/\u2202Y = (1 / cos \u03b2) \u2202/\u2202y 带来的 1 / cos\u00b2\u03b2 因子；纯 N\u00e9el 斯格明子在 0\u00b0 零衬度，倾斜下呈黑白双极新月衬度。',
            ),
        },
        R_Sk: {
            equation: () => (
                <span>
                    <var class="cf-math-base">m</var>
                    <sub>z</sub>(<MathSym symbol="R_Sk" />) = 0,{'  '}
                    {'\u2202'}
                    <MathSym symbol="E_tot" /> / {'\u2202'}
                    <MathSym symbol="R_Sk" /> = 0
                </span>
            ),
            meaning: biCopy(
                'Equilibrium skyrmion radius where out-of-plane magnetization crosses m_z = 0 at a local minimum of E(R, w, \u03b3_h).',
                '变分总能量极小值处面外磁化分量穿过 m_z = 0 等值面的孤立斯格明子平衡半径。',
            ),
            convention: biCopy(
                'Minimizes full finite-thickness nonlocal Bessel magnetostatics + exchange + anisotropy + DMI + Zeeman energy.',
                '在完整有限厚度非局域 Bessel 偶极退磁核、交换、各向异性、DMI 与塞曼能下求得局部极小。',
            ),
        },
        w_Sk: {
            equation: () => (
                <span>
                    {'\u0398'}(<var class="cf-math-base">r</var>) = 2 arctan[sinh(
                    <MathSym symbol="R_Sk" /> / <MathSym symbol="w" />) / sinh(
                    <var class="cf-math-base">r</var> / <MathSym symbol="w" />)]
                </span>
            ),
            meaning: biCopy(
                'Variational 360\u00b0 Braun-Romming domain-wall width parameter controlling radial skyrmion boundary steepness.',
                '360\u00b0 Braun-Romming 径向试探剖面的特征畴壁宽度参数，表征斯格明子环壁陡峭程度。',
            ),
            convention: biCopy(
                'Co-optimized alongside R_Sk at every radius; ensure MuMax3 lateral cell size dx \u2264 0.5 w.',
                '在每个半径处与平衡螺旋角协同优化；MuMax3 横向网格步长建议满足 dx \u2264 0.5 w。',
            ),
        },
        E_Sk: {
            equation: () => (
                <span>
                    <MathSym symbol="E_tot" /> = <var class="cf-math-base">E</var>
                    <sub>ex</sub> + <var class="cf-math-base">E</var>
                    <sub>anis</sub> + <var class="cf-math-base">E</var>
                    <sub>DMI</sub> + <var class="cf-math-base">E</var>
                    <sub>Z</sub> + <var class="cf-math-base">E</var>
                    <sub>demag</sub>
                </span>
            ),
            meaning: biCopy(
                'Total energy of an isolated circular skyrmion measured relative to the saturated collinear ferromagnetic background.',
                '孤立圆对称斯格明子相对于均匀饱和铁磁背景态的总能量差。',
            ),
            convention: biCopy(
                '0 < E_tot: metastable above uniform FM state; E_tot < 0: skyrmion nucleation energetically favored over uniform FM.',
                'E_tot > 0 代表相对于均匀铁磁态为亚稳局域极小；E_tot < 0 表明孤立斯格明子能量低于均匀铁磁态。',
            ),
        },
        gamma_Sk: {
            equation: () => (
                <span>
                    {'\u03a6'}(<var class="cf-math-base">{'\u03c6'}</var>) ={' '}
                    <var class="cf-math-base">{'\u03c6'}</var> + <MathSym symbol="helicity_deg" />
                </span>
            ),
            meaning: biCopy(
                'Optimal azimuthal spin helicity angle balancing interfacial DMI (N\u00e9el, 0\u00b0/180\u00b0), bulk DMI, and dipolar flux closure (Bloch, \u00b190\u00b0).',
                '权衡界面 DMI（N\u00e9el 型，0\u00b0/180\u00b0）、体相 DMI 与偶极退磁磁通闭合（Bloch 型，\u00b190\u00b0）后的最优螺旋角。',
            ),
            convention: biCopy(
                'Locked in pure N\u00e9el/Bloch mode; minimized analytically across [-\u03c0, +\u03c0] in free helicity mode.',
                '在自由手性模式 (free) 下对界面/体相混合 DMI 解析求优，给出精确中间倾斜手性角。',
            ),
        },
        f_OOP: {
            equation: () => (
                <span>
                    <MathSym symbol="f_OOP" /> = (<MathSym symbol="gamma_LL" /> / 2{'\u03c0'}) (
                    <MathSym symbol="B_ext" /> + <MathSym symbol="B_Keff" />)
                </span>
            ),
            meaning: biCopy(
                'Uniform Kittel ferromagnetic resonance frequency under perpendicular (out-of-plane) magnetic saturation.',
                '外加磁场垂直膜面并达到共线饱和时的均匀进动 Kittel 铁磁共振频率。',
            ),
            convention: biCopy(
                'Valid strictly in the collinear OOP saturated regime where B_ext + B_K,eff > 0.',
                '仅在满足共线垂直饱和判据 B_ext + B_K,eff > 0 的单畴区间有效。',
            ),
        },
        f_IP: {
            equation: () => (
                <span>
                    <MathSym symbol="f_IP" /> = (<MathSym symbol="gamma_LL" /> / 2{'\u03c0'}){' '}
                    {'\u221a'}[<MathSym symbol="B_ext" /> (<MathSym symbol="B_ext" /> {'\u2212'}{' '}
                    <MathSym symbol="B_Keff" />)]
                </span>
            ),
            meaning: biCopy(
                'Uniform Kittel ferromagnetic resonance frequency under in-plane magnetic saturation.',
                '外加磁场平行膜面并克服有效垂直各向异性达到面内饱和时的 Kittel 铁磁共振频率。',
            ),
            convention: biCopy(
                'Requires B_ext > max(0, B_K,eff); softens to zero at the hard-axis saturation field B_ext = B_K,eff.',
                '要求面内偏置场满足 B_ext > max(0, B_K,eff)；在难轴饱和场 B_ext = B_K,eff 处发生模式软化。',
            ),
        },
        dB_FWHM: {
            equation: () => (
                <span>
                    <MathSym symbol="dB_FWHM" /> = <MathSym symbol="Delta_B0" /> + 4{'\u03c0'}{' '}
                    <MathSym symbol="alpha" /> <var class="cf-math-base">f</var> /{' '}
                    <MathSym symbol="gamma_LL" />
                </span>
            ),
            meaning: biCopy(
                'Full-width at half-maximum Lorentzian field-swept FMR absorption linewidth.',
                '扫场铁磁共振吸收谱洛伦兹峰的半高全宽 (FWHM) 线宽。',
            ),
            convention: biCopy(
                'Combines inhomogeneous zero-frequency broadening \u0394B_0 with intrinsic Gilbert viscous damping.',
                '由非均匀展宽项 \u0394B_0 与随频率线性增长的本征 Gilbert 阻尼项叠加组成。',
            ),
        },
        dB_pp: {
            equation: () => (
                <span>
                    <MathSym symbol="dB_pp" /> = <MathSym symbol="dB_FWHM" /> / {'\u221a'}3
                </span>
            ),
            meaning: biCopy(
                'Lock-in derivative peak-to-peak FMR linewidth measured in field-modulated cavity or VNA-FMR experiments.',
                '场调制锁相放大铁磁共振实验中直接测得的微分吸收曲线峰-峰线宽。',
            ),
            convention: biCopy(
                'Assumes a pure Lorentzian lineshape (\u0394B_FWHM = \u221a3 \u0394B_pp).',
                '基于标准洛伦兹线型关系 \u0394B_FWHM = \u221a3 \u0394B_pp 换算，与实验微分谱线宽直接对应。',
            ),
        },
        T_Larmor: {
            equation: () => (
                <span>
                    <MathSym symbol="T_Larmor" /> = 1 / <MathSym symbol="f_FMR" />
                </span>
            ),
            meaning: biCopy(
                'Single Larmor precession period at the active Kittel ferromagnetic resonance frequency.',
                '在当前工作点铁磁共振频率下的单次磁矩进动周期。',
            ),
            convention: biCopy(
                'Fixed-step integrators must resolve \u226a T_Larmor / 20 per step to avoid phase and amplitude drift.',
                '采用固定时间步长积分时建议单步步长远小于 T_Larmor / 20 以避免相位漂移。',
            ),
        },
        tau_rel: {
            equation: () => (
                <span>
                    <MathSym symbol="tau_rel" /> {'\u2248'} 1 / (2{'\u03c0'}{' '}
                    <MathSym symbol="alpha" /> <MathSym symbol="f_FMR" />)
                </span>
            ),
            meaning: biCopy(
                'Characteristic transverse ring-down relaxation time scale governed by Gilbert damping \u03b1.',
                '由 Gilbert 阻尼系数决定的横向磁振子进动振幅特征衰减弛豫时间。',
            ),
            convention: biCopy(
                'Run FMR ring-down simulations for T_tot \u2265 3 to 5 \u03c4_rel to suppress FFT spectral leakage.',
                '宽带脉冲铁磁共振模拟总时长 T_tot 建议取 3 至 5 倍 \u03c4_rel，以抑制截断频谱旁瓣泄漏。',
            ),
        },
        D_sw: {
            equation: () => (
                <span>
                    <MathSym symbol="D_sw" /> = 2 <var class="cf-math-base">g</var>{' '}
                    <MathSym symbol="mu_B" /> <MathSym symbol="A_ex" /> / <MathSym symbol="M_s" />
                </span>
            ),
            meaning: biCopy(
                'Quadratic exchange spin-wave dispersion stiffness in E(k) = E_0 + D_sw k\u00b2.',
                '长波交换自旋波色散关系 E(k) = E_0 + D_sw k\u00b2 中的自旋波刚度系数。',
            ),
            convention: biCopy(
                'Reported in neutron-scattering / BLS experimental units [meV\u00b7\u00c5\u00b2] for direct literature cross-checking.',
                '采用非弹性中子散射与布里渊光散射 (BLS) 实验通用单位 [meV\u00b7\u00c5\u00b2] 输出以便核对文献。',
            ),
        },
        mu_DW: {
            equation: () => (
                <span>
                    <MathSym symbol="mu_DW" /> = <MathSym symbol="gamma_LL" />{' '}
                    <MathSym symbol="Delta_eff" /> / <MathSym symbol="alpha" />
                </span>
            ),
            meaning: biCopy(
                'Steady-state 1D domain-wall field mobility dv_DW / dB_z below Walker breakdown.',
                '低于 Walker 击穿场阈值时一维磁畴壁稳态运动速度对外加驱动场的线性迁移率。',
            ),
            convention: biCopy(
                'Scales inversely with \u03b1 below Walker breakdown; above Walker breakdown mobility drops to \u03b3_LL \u0394_eff \u03b1 / (1 + \u03b1\u00b2).',
                '稳态区与阻尼 \u03b1 成反比；越过 Walker 击穿场进入进动区后有效迁移率显著下降。',
            ),
        },
        f_Nyq: {
            equation: () => (
                <span>
                    <MathSym symbol="f_Nyq" /> = 1 / (2 <MathSym symbol="dt_sample" />)
                </span>
            ),
            meaning: biCopy(
                'Maximum alias-free Nyquist frequency resolvable by MuMax3 TableAutoSave(dt_samp) output frames.',
                '由 MuMax3 数据表自动保存间隔 TableAutoSave 决定的无混叠最高可分辨频率。',
            ),
            convention: biCopy(
                'Ensure f_Nyq \u2265 1.25 f_max so high-frequency spin-wave branches never fold back into the low-frequency FFT spectrum.',
                '须保证 f_Nyq \u2265 1.25 f_max，防止高频自旋波激发折叠回低频区造成频谱混叠伪影。',
            ),
        },
        df_FFT: {
            equation: () => (
                <span>
                    <MathSym symbol="df_FFT" /> = 1 / <MathSym symbol="T_total" />
                </span>
            ),
            meaning: biCopy(
                'Discrete Fourier transform frequency bin spacing determined by total ring-down duration T_tot.',
                '由脉冲弛豫总积分时长 T_tot 决定的离散傅里叶变换 (FFT) 最小频率分辨率间隔。',
            ),
            convention: biCopy(
                'Resolving narrow low-\u03b1 FMR linewidths requires \u0394f_FFT \u226a (\u03b3_LL / 2\u03c0) \u0394B_FWHM.',
                '分辨低阻尼窄线宽共振峰时，需确保频率间隔 \u0394f_FFT 远小于本征共振频宽。',
            ),
        },
        N_samp: {
            equation: () => (
                <span>
                    <MathSym symbol="N_samp" /> = {'\u230a'}
                    <MathSym symbol="T_total" /> / <MathSym symbol="dt_sample" />
                    {'\u230b'} + 1
                </span>
            ),
            meaning: biCopy(
                'Total number of time-series snapshots written to table.txt or OVF files over T_tot.',
                '在整个动态模拟时长 T_tot 内写入 table.txt 或场文件的总时间采样帧数。',
            ),
            convention: biCopy(
                'Keep table sampling fine for 1D spatially averaged FMR, and save full 3D OVF snapshots more sparsely to conserve disk I/O.',
                '空间平均 table.txt 可采用高密度皮秒级采样，三维空间 OVF 场文件建议按需稀疏保存以节省磁盘开销。',
            ),
        },
        B_DL: {
            equation: () => (
                <span>
                    <MathSym symbol="B_DL" /> = ({'\u210f'} <MathSym symbol="theta_SH" />{' '}
                    <MathSym symbol="J" />) / (2 <var class="cf-math-base">e</var>{' '}
                    <MathSym symbol="M_s" /> <MathSym symbol="t_FM" />)
                </span>
            ),
            meaning: biCopy(
                'Interfacial spin-orbit torque damping-like (Slonczewski-like) effective magnetic field scale.',
                '重金属/铁磁异质结界面自旋霍尔效应产生的类阻尼 (Damping-Like) 等效有效磁场幅值。',
            ),
            convention: biCopy(
                'Drives deterministic SOT switching and chiral N\u00e9el wall motion via B_DL (m \u00d7 p).',
                '对应有效场形式 B_DL (m \u00d7 p)，是驱动手性 N\u00e9el 畴壁高速运动与垂直磁化翻转的主导项。',
            ),
        },
        B_FL: {
            equation: () => (
                <span>
                    <MathSym symbol="B_FL" /> = <MathSym symbol="eta_FL" />{' '}
                    <MathSym symbol="B_DL" />
                </span>
            ),
            meaning: biCopy(
                'Interfacial spin-orbit torque field-like effective magnetic field acting parallel to spin polarization p.',
                '沿界面自旋极化方向 p 作用的自旋轨道力矩类场 (Field-Like) 等效有效磁场分量。',
            ),
            convention: biCopy(
                'Maps to MuMax3 EpsilonPrime = \u03b8_SH \u03b7_FL / 2 under symmetric Lambda = 1 Slonczewski parameterization.',
                '在 MuMax3 对称 Lambda = 1 Slonczewski 参数化下映射为 EpsilonPrime = \u03b8_SH \u03b7_FL / 2。',
            ),
        },
        u_LLG: {
            equation: () => (
                <span>
                    <MathSym symbol="u_LLG" /> = (<var class="cf-math-base">g</var>{' '}
                    <MathSym symbol="mu_B" /> <MathSym symbol="Pol" /> <MathSym symbol="J" />) / (2{' '}
                    <var class="cf-math-base">e</var> <MathSym symbol="M_s" />)
                </span>
            ),
            meaning: biCopy(
                'Bulk Zhang-Li adiabatic spin-transfer drift velocity of conduction-electron spin angular momentum.',
                '铁磁层体相传导电子自旋极化流驱动磁织构平移的绝热 Zhang-Li 自旋漂移速度。',
            ),
            convention: biCopy(
                'At default GammaLL, cuda/zhangli2.cu uses hardcoded g \u2248 2, introducing a (g/2 \u2212 1) drift-velocity offset unless GammaLL or Pol is scaled.',
                '默认 GammaLL 下 MuMax3 内核 cuda/zhangli2.cu 固定按 g \u2248 2 计算有效场；若材料 g \u2260 2，需显式同步 GammaLL 或按 (g / 2) 修正 Pol。',
            ),
        },
        k_BT: {
            equation: () => (
                <span>
                    <MathSym symbol="k_BT" /> = <MathSym symbol="k_B" /> <MathSym symbol="T" />
                </span>
            ),
            meaning: biCopy(
                'Characteristic thermal agitation energy at bath temperature T.',
                '热浴温度 T 下的单自由度特征热涨落能量标度。',
            ),
            convention: biCopy(
                'At room temperature T = 300 K, k_B T \u2248 25.852 meV \u2248 4.142 \u00d7 10\u207b\u00b2\u00b9 J.',
                '室温 T = 300 K 对应 k_B T \u2248 25.852 meV \u2248 4.142 \u00d7 10\u207b\u00b2\u00b9 J，常作为斯格明子热稳定能垒基准。',
            ),
        },
        B_th_rms: {
            equation: () => (
                <span>
                    <MathSym symbol="B_th_rms" /> = {'\u221a'}[(2 <MathSym symbol="alpha" />{' '}
                    <MathSym symbol="k_B" /> <MathSym symbol="T" />) / (
                    <MathSym symbol="gamma_LL" /> <MathSym symbol="M_s" />{' '}
                    <MathSym symbol="V_cell" /> <MathSym symbol="dt" />)]
                </span>
            ),
            meaning: biCopy(
                'Per-axis root-mean-square Brown white-noise fluctuating magnetic field per finite-difference cell and step.',
                '每个有限差分网格在单步固定积分步长 \u0394t 内感受到的 Brown 热白噪声有效场单轴均方根幅值。',
            ),
            convention: biCopy(
                'Diverges as (V_cell \u0394t)^(-1/2); MuMax3 requires fixed FixDt > 0 and SetSolver(2) (Heun) whenever Temp > 0.',
                '随网格体积与时间步长缩小按 (V_cell \u0394t)^(-1/2) 增大；MuMax3 有限温度模拟须固定 FixDt 并采用 SetSolver(2)。',
            ),
        },
        Delta_th: {
            equation: () => (
                <span>
                    <MathSym symbol="Delta_th" /> = (|<MathSym symbol="K_eff" />|{' '}
                    <MathSym symbol="V_cell" />) / (<MathSym symbol="k_B" /> <MathSym symbol="T" />)
                </span>
            ),
            meaning: biCopy(
                'Single-cell anisotropy energy barrier normalized by thermal energy k_B T.',
                '单个有限差分网格的有效各向异性能与热涨落能量 k_B T 的无量纲比值。',
            ),
            convention: biCopy(
                'Cell-level \u0394_th gauges discretization noise intensity, whereas device retention depends on collective domain/skyrmion barriers.',
                '单网格 \u0394_th 用于评估离散网格尺度的随机涨落强弱，器件宏观热保持时间则由集体翻转/坍缩能垒决定。',
            ),
        },
        A_ex_T: {
            equation: () => (
                <span>
                    <MathSym symbol="A_ex(T)" /> = <MathSym symbol="A_ex" />(0) {'\u00b7'} [
                    <MathSym symbol="callen_m" />]
                    <sup>
                        <MathSym symbol="p_A" />
                    </sup>
                </span>
            ),
            meaning: biCopy(
                'Temperature-renormalized continuum exchange stiffness under Callen-Callen reduced magnetization scaling m(T) = M_s(T)/M_s(0).',
                '按约化磁化强度 m(T) = M_s(T)/M_s(0) 幂律折减后的有限温度有效交换刚度。',
            ),
            convention: biCopy(
                'Mean-field / spin-wave scaling typically yields p_A \u2248 1.7 to 2.0 (default p_A = 2).',
                '平均场与自旋波近似下交换幂指数通常取 p_A \u2248 1.7 至 2.0（默认基准取 p_A = 2）。',
            ),
        },
        K_u1_T: {
            equation: () => (
                <span>
                    <MathSym symbol="K_u1(T)" /> = <MathSym symbol="K_u1" />(0) {'\u00b7'} [
                    <MathSym symbol="callen_m" />]
                    <sup>
                        <MathSym symbol="p_K" />
                    </sup>
                </span>
            ),
            meaning: biCopy(
                'Temperature-renormalized uniaxial magnetocrystalline anisotropy constant following Callen-Callen l(l+1)/2 scaling.',
                '遵循 Callen-Callen 单离子球谐阶数 l(l+1)/2 幂律衰减的有限温度单轴磁晶各向异性常数。',
            ),
            convention: biCopy(
                'Uniaxial l = 2 yields canonical exponent p_K = 3, causing K_u1(T) to drop faster than M_s\u00b2(T) upon heating.',
                '二阶单轴各向异性 (l = 2) 对应经典幂指数 p_K = 3，升温时比退磁能 M_s\u00b2(T) 衰减更快并可诱发自旋重取向。',
            ),
        },
        D_T: {
            equation: () => (
                <span>
                    <MathSym symbol="D(T)" /> = <MathSym symbol="D" />(0) {'\u00b7'} [
                    <MathSym symbol="callen_m" />]
                    <sup>
                        <MathSym symbol="p_D" />
                    </sup>
                </span>
            ),
            meaning: biCopy(
                'Temperature-renormalized effective Dzyaloshinskii-Moriya interaction constant.',
                '随约化磁化强度幂律折减的有限温度有效 DMI 相互作用常数。',
            ),
            convention: biCopy(
                'Two-ion antisymmetric exchange typically scales with p_D \u2248 1.8 to 2.0 alongside A_ex(T).',
                '双离子反对称交换机理下 DMI 幂指数通常与交换刚度相近，取 p_D \u2248 1.8 至 2.0。',
            ),
        },
        K_u_tot: {
            equation: () => (
                <span>
                    <MathSym symbol="K_u,tot" /> = <MathSym symbol="K_v" /> +{' '}
                    <MathSym symbol="n_surf" /> <MathSym symbol="K_s" /> / <MathSym symbol="t" />
                </span>
            ),
            meaning: biCopy(
                'Thickness-dependent total uniaxial anisotropy combining bulk volume K_v and interfacial surface K_s / t contributions.',
                '叠加体相单轴项 K_v 与重金属界面项 n_surf K_s / t 后的厚度依赖总单轴各向异性常数。',
            ),
            convention: biCopy(
                'Use n_surf = 1 for asymmetric single heavy-metal interface (e.g., Pt/Co/Oxide) or n_surf = 2 for symmetric Pt/Co/Pt.',
                '单侧重金属非对称结构取 n_surf = 1，双侧对称重金属夹层取 n_surf = 2。',
            ),
        },
        t_SRT: {
            equation: () => (
                <span>
                    <MathSym symbol="t_SRT" /> = <MathSym symbol="n_surf" />{' '}
                    <MathSym symbol="K_s" /> / (<MathSym symbol="K_d" /> {'\u2212'}{' '}
                    <MathSym symbol="K_v" />)
                </span>
            ),
            meaning: biCopy(
                'Critical spin-reorientation transition thickness where interfacial PMA balances thin-film demagnetization (K_eff = 0).',
                '界面垂直各向异性恰好与静磁退磁能相抵消 (K_eff = 0) 的自旋重取向临界薄膜厚度。',
            ),
            convention: biCopy(
                'Films thinner than t_SRT (for K_s > 0) sustain perpendicular magnetization; thicker films rotate in-plane.',
                '当 K_s > 0 时，厚度小于 t_SRT 维持垂直磁化 (PMA)，超过 t_SRT 后翻转至面内易面态。',
            ),
        },
        sigma_def: {
            equation: () => (
                <span>
                    <MathSym symbol="sigma_def" /> = 4{'\u221a'}[<MathSym symbol="eta_A" />{' '}
                    <MathSym symbol="A_ex" /> (<MathSym symbol="beta_K" />{' '}
                    <MathSym symbol="K_u1" /> {'\u2212'} <MathSym symbol="K_d" />)] {'\u2212'}{' '}
                    {'\u03c0'} |<MathSym symbol="beta_D" /> <MathSym symbol="D" />|
                </span>
            ),
            meaning: biCopy(
                'Local chiral domain-wall energy density inside a grain or defect region with modulated A_ex, K_u1, and D.',
                '晶界、辐照区或厚度起伏缺陷内部经局域参数调制后的手性磁畴壁面能量密度。',
            ),
            convention: biCopy(
                'Models MuMax3 region-wise pinning landscapes built via ext_makegrains or DefRegion + SetRegion.',
                '对应 MuMax3 中通过 ext_makegrains 多晶划分或 DefRegion + SetRegion 设定的局域钉扎区。',
            ),
        },
        dsigma_def: {
            equation: () => (
                <span>
                    <MathSym symbol="dsigma" /> = <MathSym symbol="sigma_def" /> {'\u2212'}{' '}
                    <MathSym symbol="sigma_DW" />
                </span>
            ),
            meaning: biCopy(
                'Domain-wall surface energy step across the host-defect boundary (\u0394\u03c3_DW < 0 attractive trap; \u0394\u03c3_DW > 0 repulsive barrier).',
                '缺陷区相对于基体区的畴壁面能量阶跃差（负值为吸引型钉扎势阱，正值为排斥型势垒）。',
            ),
            convention: biCopy(
                'Dividing |\u0394\u03c3_DW| by (2 M_s \u0394_eff) estimates the local coercive depinning field scale.',
                '用 |\u0394\u03c3_DW| / (2 M_s \u0394_eff) 可估算磁畴壁穿越该局域缺陷边界的脱钉矫顽场量级。',
            ),
        },
        A_ex_atom: {
            equation: () => (
                <span>
                    <MathSym symbol="A_ex" /> = <var class="cf-math-base">c</var>
                    <sub>lat</sub> <MathSym symbol="J_ij" /> / <MathSym symbol="t_eff" />
                </span>
            ),
            meaning: biCopy(
                'Continuum micromagnetic exchange stiffness mapped from nearest-neighbor Heisenberg spin-Hamiltonian exchange J_ij.',
                '由第一性原理或非弹性散射最近邻海森堡交换常数 J_ij 映射得到的连续介质交换刚度系数。',
            ),
            convention: biCopy(
                'Carefully match 1/2 \u2211 J_ij (double-counted bond pairs) vs \u2211 J_ij (unique bond pairs, 2x larger A_ex per J_ij).',
                '务必核对文献哈密顿量采用 1/2 \u2211 J_ij 还是每键仅计一次的 \u2211 J_ij，两者映射系数相差精确的 2 倍。',
            ),
        },
        D_atom: {
            equation: () => (
                <span>
                    <MathSym symbol="D" /> = <var class="cf-math-base">c</var>
                    <sub>D,lat</sub> <MathSym symbol="d_ij" /> / (<var class="cf-math-base">a</var>{' '}
                    <MathSym symbol="t_eff" />)
                </span>
            ),
            meaning: biCopy(
                'Continuum Lifshitz DMI constant mapped from microscopic nearest-neighbor bond DM vector magnitude d_ij.',
                '由晶格最近邻键合 Dzyaloshinskii-Moriya 矢量幅值 d_ij 长波展开映射得到的连续介质 DMI 常数。',
            ),
            convention: biCopy(
                'Follows the same bond-counting convention (half-sum vs unique-bond double-sum) selected for Heisenberg J_ij.',
                '与海森堡交换项保持一致的键求和约定（含 1/2 因子或无 1/2 双倍计数约定）。',
            ),
        },
        K_u1_atom: {
            equation: () => (
                <span>
                    <MathSym symbol="K_u1" /> = <MathSym symbol="n_site" />{' '}
                    <MathSym symbol="k_u" /> / <MathSym symbol="V_cell" />
                </span>
            ),
            meaning: biCopy(
                'Continuum volumetric uniaxial anisotropy energy density mapped from single-ion magnetic anisotropy energy k_u per site.',
                '由单磁性格点单离子磁各向异性能 k_u 按晶胞体积密度折算的连续介质体各向异性常数。',
            ),
            convention: biCopy(
                'Positive k_u > 0 denotes easy-axis out-of-plane stabilization (E_anis = -k_u S_z\u00b2).',
                '采用 k_u > 0 对应垂直易轴稳定的能量约定 (E_anis = \u2212k_u S_z\u00b2)。',
            ),
        },
        M_s_atom: {
            equation: () => (
                <span>
                    <MathSym symbol="M_s" /> = <MathSym symbol="mu_s" /> <MathSym symbol="mu_B" /> /{' '}
                    <MathSym symbol="V_site" />
                </span>
            ),
            meaning: biCopy(
                'Continuum saturation magnetization obtained from local atomic magnetic moment \u03bc_s [\u03bc_B] and lattice site volume.',
                '由单格点原子磁矩 \u03bc_s [\u03bc_B] 与晶格有效单胞体积求得的连续饱和磁化强度。',
            ),
            convention: biCopy(
                'In layered vdW magnets (e.g., Fe3GeTe2, Fe3GaTe2), use the full c-axis layer spacing t_z so volumetric M_s matches bulk XRD.',
                '对于二维范德瓦尔斯层状磁体，层间有效厚度 t_z 应取包含范德瓦尔斯间隙的完整单层晶格厚度。',
            ),
        },
        M_s_uc: {
            equation: () => (
                <span>
                    <MathSym symbol="M_s" /> = (<MathSym symbol="Z_fu" />{' '}
                    <MathSym symbol="mu_fu" /> <MathSym symbol="mu_B" />) /{' '}
                    <MathSym symbol="V_uc" />
                </span>
            ),
            meaning: biCopy(
                'Crystallographic saturation magnetization from formula units per unit cell Z_fu, moment per formula unit \u03bc_fu, and XRD cell volume V_uc.',
                '由单晶胞所含化学式单元数 Z_fu、每化学式磁矩 \u03bc_fu [\u03bc_B] 与晶胞体积 V_uc [\u00c5\u00b3] 直接换算的饱和磁化强度。',
            ),
            convention: biCopy(
                'Independent of macroscopic sample mass weighing errors; ideal for DFT or neutron-diffraction moment benchmarks.',
                '不受宏观样品称重或衬底抗磁背底误差影响，适用于 DFT 理论磁矩与晶体学标定。',
            ),
        },
        M_s_squid: {
            equation: () => (
                <span>
                    <MathSym symbol="M_s" /> [A/m] = 10<sup>3</sup> {'\u00b7'}{' '}
                    <MathSym symbol="M_s" /> [emu/cm<sup>3</sup>] = <var class="cf-math-base">m</var>
                    <sub>tot</sub> / <var class="cf-math-base">V</var>
                </span>
            ),
            meaning: biCopy(
                'Volumetric SI saturation magnetization converted from experimental SQUID/VSM moment, gravimetric emu/g, or Bohr magneton data.',
                '由 SQUID/VSM 实测磁矩、质量磁化 emu/g 或玻尔磁子数据严格换算得到的国际单位体积饱和磁化强度 [A/m]。',
            ),
            convention: biCopy(
                'Directly ready for MuMax3 Msat [A/m] (1 emu/cm\u00b3 = 1 kA/m = 1000 A/m).',
                '可直接填入 MuMax3 的 Msat 参数（换算关系：1 emu/cm\u00b3 = 1 kA/m = 1000 A/m）。',
            ),
        },
        mu0_Ms_squid: {
            equation: () => (
                <span>
                    <MathSym symbol="B_s" /> = <MathSym symbol="mu_0" /> <MathSym symbol="M_s" />
                </span>
            ),
            meaning: biCopy(
                'SI saturation magnetic polarization / thin-film out-of-plane demagnetizing field in Tesla [T].',
                '以特斯拉 [T] 表示的饱和磁极化强度（对应无磁晶各向异性超薄膜的垂直饱和退磁场）。',
            ),
            convention: biCopy(
                '1 T corresponds exactly to 10,000 Gauss in CGS (4\u03c0 M_s).',
                '国际单位 1 T 精确对应高斯单位制下的 4\u03c0 M_s = 10,000 G。',
            ),
        },
        mu_fu_squid: {
            equation: () => (
                <span>
                    <MathSym symbol="mu_fu" /> = (<MathSym symbol="M_s" />{' '}
                    <MathSym symbol="V_uc" />) / (<MathSym symbol="Z_fu" />{' '}
                    <MathSym symbol="mu_B" />)
                </span>
            ),
            meaning: biCopy(
                'Magnetic moment per chemical formula unit expressed in Bohr magnetons [\u03bc_B / f.u.].',
                '折算至每个化学式单元的平均磁矩（单位：\u03bc_B / f.u.）。',
            ),
            convention: biCopy(
                'Divide by magnetic atom count n_mag per formula unit to compare against element-specific XMCD or DFT spin moments.',
                '除以每化学式所含磁性原子数 n_mag 即可得到单磁性原子平均玻尔磁子数 [\u03bc_B / atom]。',
            ),
        },
        fourPiMs_squid: {
            equation: () => (
                <span>
                    <MathSym symbol="4piMs" /> [G] = 4{'\u03c0'} {'\u00b7'} <MathSym symbol="M_s" />{' '}
                    [emu/cm<sup>3</sup>] = 10<sup>4</sup> <MathSym symbol="mu_0" />{' '}
                    <MathSym symbol="M_s" /> [T]
                </span>
            ),
            meaning: biCopy(
                'Gaussian CGS saturation induction 4\u03c0 M_s widely reported in FMR and ferrite/garnet datasheets.',
                '铁磁共振 (FMR) 与石榴石/铁氧体实验文献常用的高斯单位制饱和磁感应强度 4\u03c0 M_s [G]。',
            ),
            convention: biCopy(
                'For YIG (~140 kA/m), 4\u03c0 M_s \u2248 1759 G (\u03bc_0 M_s \u2248 0.1759 T).',
                '例如室温 YIG (M_s \u2248 140 kA/m) 对应经典标称值 4\u03c0 M_s \u2248 1759 G (\u03bc_0 M_s \u2248 0.1759 T)。',
            ),
        },
        delta_AB: {
            equation: () => (
                <span>
                    {'\u0394'}
                    <var class="cf-math-base">X</var> = <MathSym symbol="X_cur" /> {'\u2212'}{' '}
                    <MathSym symbol="X_base" />,{'  '}
                    {'\u03b4'}% = 100 {'\u00d7'} {'\u0394'}
                    <var class="cf-math-base">X</var> / |<MathSym symbol="X_base" />|
                </span>
            ),
            meaning: biCopy(
                'Absolute and relative percentage parameter/output shift between live workspace state and pinned baseline Slot A or B.',
                '当前工作区实时物理量相对于已固定基准快照 (Slot A / B) 的绝对偏移量与相对百分比变化。',
            ),
            convention: biCopy(
                'When baseline value X_base = 0, relative percentage is omitted cleanly ("from 0") to prevent division-by-zero artifacts.',
                '当基准值恰好为零 (X_base = 0) 时自动仅显示绝对增量（标注 from 0），避免除以零发散。',
            ),
        },

        // ===================================================================
        // Input Parameters (Core Design & Specialized Labs)
        // ===================================================================
        in_M_s: {
            equation: () => (
                <span>
                    <MathSym symbol="M_s" /> = |<var class="cf-math-base">M</var>| [
                    <ChemUnit unit="A/m" />],{'  '}1 <ChemUnit unit="emu/cm^3" /> = 1{' '}
                    <ChemUnit unit="kA/m" /> = 10<sup>3</sup> <ChemUnit unit="A/m" />
                </span>
            ),
            meaning: biCopy(
                'Spontaneous magnetic dipole moment per unit volume of the ferromagnetic or ferrimagnetic continuum.',
                '单位体积内的自发饱和磁偶极矩，决定静磁退磁能 K_d 与塞曼耦合强度。',
            ),
            convention: biCopy(
                'Strictly positive (> 0); maps to MuMax3 Msat in SI [A/m]. Use Param Converters when starting from emu/g or \u03bc_B/atom.',
                '须严格大于 0；对应 MuMax3 中的 Msat [A/m]。若文献给出 emu/g 或 \u03bc_B/atom，可通过“参数换算与映射”工作区精确折算。',
            ),
        },
        in_A_ex: {
            equation: () => (
                <span>
                    <var class="cf-math-base">w</var>
                    <sub>ex</sub> = <MathSym symbol="A_ex" /> ({'\u2207'}
                    <var class="cf-math-base">m</var>)<sup>2</sup> [<ChemUnit unit="J/m^3" />],{'  '}
                    1 <ChemUnit unit="pJ/m" /> = 10<sup>{'\u2212'}12</sup> <ChemUnit unit="J/m" />
                </span>
            ),
            meaning: biCopy(
                'Symmetric Heisenberg continuum exchange stiffness penalizing spatial magnetization gradients.',
                '连续介质对称海森堡交换刚度系数，惩罚空间磁化梯度并维持平行铁磁序。',
            ),
            convention: biCopy(
                'Strictly positive (> 0); maps to MuMax3 Aex [J/m] (10\u207b\u2076 erg/cm = 10 pJ/m = 10\u207b\u00b9\u00b9 J/m).',
                '须严格大于 0；对应 MuMax3 中的 Aex [J/m]（CGS 换算：10\u207b\u2076 erg/cm = 10 pJ/m = 10\u207b\u00b9\u00b9 J/m）。',
            ),
        },
        in_K_u1: {
            equation: () => (
                <span>
                    <var class="cf-math-base">w</var>
                    <sub>anis</sub> = {'\u2212'}
                    <MathSym symbol="K_u1" /> (<var class="cf-math-base">m</var> {'\u00b7'}{' '}
                    <var class="cf-math-base">u</var>)<sup>2</sup> [<ChemUnit unit="J/m^3" />]
                </span>
            ),
            meaning: biCopy(
                'First-order uniaxial magnetocrystalline (plus interface-averaged) anisotropy energy density along easy axis u = z.',
                '沿法向轴 u = z 的一阶单轴磁晶（含界面平均）各向异性能密度常数。',
            ),
            convention: biCopy(
                'Signed scalar: K_u1 > 0 favors out-of-plane z axis (sustains PMA when K_u1 > K_d); K_u1 < 0 favors the easy x-y plane. Maps to MuMax3 Ku1 with AnisU = vector(0, 0, 1).',
                '有符号实数：K_u1 > 0 倾向垂直膜面易轴（当 K_u1 > K_d 时实现净 PMA），K_u1 < 0 为易面各向异性；对应 MuMax3 的 Ku1 与 AnisU。',
            ),
        },
        in_D_ind: {
            equation: () => (
                <span>
                    <var class="cf-math-base">w</var>
                    <sub>DMI,int</sub> = <MathSym symbol="D_ind" /> [
                    <var class="cf-math-base">m</var>
                    <sub>z</sub> ({'\u2207'} {'\u00b7'} <var class="cf-math-base">m</var>) {'\u2212'}{' '}
                    (<var class="cf-math-base">m</var> {'\u00b7'} {'\u2207'})
                    <var class="cf-math-base">m</var>
                    <sub>z</sub>]
                </span>
            ),
            meaning: biCopy(
                'Interfacial (C_nv) Dzyaloshinskii-Moriya interaction energy density stabilizing chiral N\u00e9el domain walls and skyrmions.',
                '反演破缺界面（C_nv 对称性）诱导的界面型 DMI 常数，稳定特定手性的 N\u00e9el 畴壁与斯格明子。',
            ),
            convention: biCopy(
                'Under MuMax3 Lifshitz convention (Dind), D_ind > 0 favors left-handed cycloids (outward N\u00e9el wall for p = -1 core), opposite in sign to the BLS Damon-Eshbach convention.',
                '在 MuMax3 标准 Lifshitz 约定 (Dind) 下，D_ind > 0 稳定左旋摆线（p = -1 负核向外 N\u00e9el 壁），与部分 BLS 文献符号相反（可在高级模式切换约定）。',
            ),
        },
        in_D_bulk: {
            equation: () => (
                <span>
                    <var class="cf-math-base">w</var>
                    <sub>DMI,bulk</sub> = <MathSym symbol="D_bulk" />{' '}
                    <var class="cf-math-base">m</var> {'\u00b7'} ({'\u2207'} {'\u00d7'}{' '}
                    <var class="cf-math-base">m</var>) [<ChemUnit unit="J/m^2" />]
                </span>
            ),
            meaning: biCopy(
                'Bulk chiral-crystal (T or O point-group) Dzyaloshinskii-Moriya interaction stabilizing helical spirals and Bloch skyrmions.',
                '非中心对称手性晶体（如 B20 相 T/O 点群）体相型 DMI 常数，稳定螺旋态与 Bloch 斯格明子。',
            ),
            convention: biCopy(
                'Maps to MuMax3 Dbulk [J/m\u00b2]. Stock MuMax3 forbids activating non-zero Dind and Dbulk simultaneously.',
                '对应 MuMax3 的 Dbulk [J/m\u00b2]；注意标准 MuMax3 内核不允许同时开启非零的 Dind 与 Dbulk。',
            ),
        },
        in_K_s: {
            equation: () => (
                <span>
                    <MathSym symbol="K_u,tot" />(<MathSym symbol="t" />) = <MathSym symbol="K_v" />{' '}
                    + <MathSym symbol="n_surf" /> <MathSym symbol="K_s" /> /{' '}
                    <MathSym symbol="t" /> [<ChemUnit unit="J/m^3" />]
                </span>
            ),
            meaning: biCopy(
                'Interfacial surface magnetic anisotropy energy per unit area arising from heavy-metal / ferromagnet spin-orbit hybridization.',
                '重金属/铁磁界面自旋轨道杂化贡献的单位面积表面磁各向异性能常数。',
            ),
            convention: biCopy(
                'Reported in [mJ/m\u00b2] (= [erg/cm\u00b2]); extracted experimentally from the slope of K_eff \u00b7 t versus film thickness t.',
                '常用单位为 mJ/m\u00b2（等价于 erg/cm\u00b2），实验中通常由 K_eff \u00b7 t 随膜厚 t 的线性斜率提取。',
            ),
        },
        in_D_s: {
            equation: () => (
                <span>
                    <MathSym symbol="D_s" /> = <MathSym symbol="D_ind" /> {'\u00b7'}{' '}
                    <MathSym symbol="t" /> [<ChemUnit unit="pJ/m" />]
                </span>
            ),
            meaning: biCopy(
                'Thickness-normalized interfacial DMI strength invariant across the 1/t ultrathin-film scaling regime.',
                '乘以铁磁层厚度归一化后的界面本征 DMI 强度参数，在超薄无弛豫极限下不随厚度变化。',
            ),
            convention: biCopy(
                'Widely reported in BLS thickness-series studies (e.g., Belmeguenai et al. 2015, D_s \u2248 -1.7 pJ/m for Pt/Co/AlOx).',
                '广泛用于布里渊光散射 (BLS) 变厚度系列研究以跨膜厚对比界面自旋轨道耦合强度。',
            ),
        },
        in_alpha: {
            equation: () => (
                <span>
                    {'\u2202'}
                    <var class="cf-math-base">m</var>/ {'\u2202'}
                    <var class="cf-math-base">t</var> = {'\u2212'}
                    <MathSym symbol="gamma_LL" /> (<var class="cf-math-base">m</var> {'\u00d7'}{' '}
                    <var class="cf-math-base">B</var>
                    <sub>eff</sub>) + <MathSym symbol="alpha" /> (<var class="cf-math-base">m</var>{' '}
                    {'\u00d7'} {'\u2202'}
                    <var class="cf-math-base">m</var>/ {'\u2202'}
                    <var class="cf-math-base">t</var>)
                </span>
            ),
            meaning: biCopy(
                'Dimensionless Gilbert viscous damping parameter controlling energy dissipation rate, FMR linewidth, and Walker mobility.',
                '无量纲 Gilbert 粘滞阻尼系数，决定进动能量耗散速率、FMR 频谱线宽与磁畴壁迁移率。',
            ),
            convention: biCopy(
                'Dimensionless scalar (\u2265 0 for 1D statics; must be > 0 for time-domain MuMax3 LLG dynamics, typically 10\u207b\u2074 in YIG to ~0.3 in ultrathin Pt/Co).',
                '纯无量纲量（静态尺度允许 0，MuMax3 动态时间演化须严格 > 0；YIG 约 10\u207b\u2074，超薄 Pt/Co 约 0.1 至 0.3）。',
            ),
        },
        in_g_factor: {
            equation: () => (
                <span>
                    <MathSym symbol="gamma_LL" /> = <MathSym symbol="g" />{' '}
                    <MathSym symbol="mu_B" /> / {'\u210f'} [rad/(s{'\u00b7'}T)]
                </span>
            ),
            meaning: biCopy(
                'Spectroscopic Land\u00e9 g-factor linking spin angular momentum to magnetic moment and FMR Larmor precession frequency.',
                '光谱朗德 g 因子，计入轨道磁矩混合后决定有效旋磁比 \u03b3_LL 与铁磁共振频率斜率。',
            ),
            convention: biCopy(
                'Free-electron CODATA value is g \u2248 2.00232 (3d metals typically 2.05 to 2.25); maps to explicit GammaLL in MuMax3.',
                '自由电子基准为 g \u2248 2.00232（3d 过渡金属常为 2.05 至 2.25），导出脚本时自动换算为显式 GammaLL。',
            ),
        },
        in_t: {
            equation: () => (
                <span>
                    <MathSym symbol="t" /> = <MathSym symbol="Nz" /> {'\u00b7'}{' '}
                    <MathSym symbol="dz" /> [<ChemUnit unit="nm" />]
                </span>
            ),
            meaning: biCopy(
                'Total magnetic film or exfoliated vdW flake thickness entering nonlocal skyrmion magnetostatics and t / l_c ratios.',
                '磁性薄膜或机械剥离二维薄片的总物理厚度，直接决定有限厚度斯格明子非局域退磁核与厚度比判据。',
            ),
            convention: biCopy(
                'Strictly positive (> 0); keep t aligned with vertical mesh thickness L_z = Nz \u00b7 dz when generating 3D MuMax3 slabs.',
                '须严格大于 0；构建 MuMax3 网格时建议保持膜厚 t 与网格总厚度 L_z = Nz \u00b7 dz 一致。',
            ),
        },
        in_Lx: {
            equation: () => (
                <span>
                    <MathSym symbol="Lx" /> = <MathSym symbol="Nx" /> {'\u00b7'}{' '}
                    <MathSym symbol="dx" /> [<ChemUnit unit="nm" />]
                </span>
            ),
            meaning: biCopy(
                'Lateral sample length along x used to evaluate exact 3D Aharoni rectangular-prism demagnetizing factors.',
                '三维矩形棱柱沿 x 轴的样品长度，用于计算精确 Aharoni 三维形状退磁因子 N_x,demag。',
            ),
            convention: biCopy(
                'Active when Demagnetization Geometry is set to 3D Prism; synced with Nx \u00b7 dx on preset and mesh updates.',
                '在“三维棱柱”几何模式下生效，切换预设或执行网格适配时自动与 Nx \u00b7 dx 同步。',
            ),
        },
        in_Ly: {
            equation: () => (
                <span>
                    <MathSym symbol="Ly" /> = <MathSym symbol="Ny" /> {'\u00b7'}{' '}
                    <MathSym symbol="dy" /> [<ChemUnit unit="nm" />]
                </span>
            ),
            meaning: biCopy(
                'Lateral sample width along y used to evaluate exact 3D Aharoni rectangular-prism demagnetizing factors.',
                '三维矩形棱柱沿 y 轴的样品宽度，用于计算精确 Aharoni 三维形状退磁因子 N_y,demag。',
            ),
            convention: biCopy(
                'When Lx \u2260 Ly in narrow strips or nanowires, shape anisotropy lifts in-plane degeneracy between x and y.',
                '在窄纳米条带中当 Lx \u2260 Ly 时，面内形状各向异性将解除 x 与 y 方向的退磁简并。',
            ),
        },
        in_Lz: {
            equation: () => (
                <span>
                    <MathSym symbol="Lz" /> = <MathSym symbol="Nz" /> {'\u00b7'}{' '}
                    <MathSym symbol="dz" /> [<ChemUnit unit="nm" />]
                </span>
            ),
            meaning: biCopy(
                'Vertical prism thickness along z in the 3D Aharoni magnetostatic demagnetization tensor.',
                '三维矩形棱柱沿法向 z 轴的厚度尺寸，决定面外退磁因子 N_z,demag 偏离超薄膜极限 1 的程度。',
            ),
            convention: biCopy(
                'As Lz / min(Lx, Ly) grows in thick flakes or nanopillars, N_z,demag drops below 1 and enhances effective K_eff.',
                '在厚薄片或纳米柱中随纵横比增大，N_z,demag 显著小于 1，从而减弱面外退磁并提升有效 K_eff。',
            ),
        },
        in_theta_B_deg: {
            equation: () => (
                <span>
                    <var class="cf-math-base">B</var>
                    <sub>ext</sub> = |<MathSym symbol="B_ext" />| (sin{' '}
                    <MathSym symbol="theta_B_deg" /> <var class="cf-math-base">e</var>
                    <sub>x</sub> + cos <MathSym symbol="theta_B_deg" />{' '}
                    <var class="cf-math-base">e</var>
                    <sub>z</sub>)
                </span>
            ),
            meaning: biCopy(
                'Polar angle of the external magnetic field measured from the film normal (+z axis).',
                '外加磁场矢量相对于薄膜法向 (+z 轴) 的极角。',
            ),
            convention: biCopy(
                '0\u00b0 corresponds to perpendicular (OOP) field; 90\u00b0 corresponds to in-plane (IP) hard-axis field; 45\u00b0 minimizes Stoner-Wohlfarth B_SW to 0.5 |B_K,eff|.',
                '0\u00b0 对应垂直膜面外场，90\u00b0 对应平行膜面外场；45\u00b0 处一致转动翻转场 B_SW 达极小值 0.5 |B_K,eff|。',
            ),
        },
        in_Nx: {
            equation: () => (
                <span>
                    <MathSym symbol="Nx" /> = 2<sup>a</sup> {'\u00b7'} 3<sup>b</sup> {'\u00b7'} 5
                    <sup>c</sup> {'\u00b7'} 7<sup>d</sup>,{'  '}
                    <MathSym symbol="Lx" /> = <MathSym symbol="Nx" /> {'\u00b7'}{' '}
                    <MathSym symbol="dx" />
                </span>
            ),
            meaning: biCopy(
                'Number of finite-difference discretization cells along the x-axis.',
                '沿 x 轴方向的有限差分网格划分单元总数。',
            ),
            convention: biCopy(
                'Positive integer (\u2265 1) passed to SetGridsize(Nx, Ny, Nz); choose 7-smooth integers (prime factors \u2264 7) for fast MuMax3 cuFFT convolution.',
                '正整数 (\u2265 1)，对应 SetGridsize；强烈建议取质因数仅含 {2, 3, 5, 7} 的 7-Smooth 整数以获得最高 cuFFT 退磁速度。',
            ),
        },
        in_Ny: {
            equation: () => (
                <span>
                    <MathSym symbol="Ny" /> = 2<sup>a</sup> {'\u00b7'} 3<sup>b</sup> {'\u00b7'} 5
                    <sup>c</sup> {'\u00b7'} 7<sup>d</sup>,{'  '}
                    <MathSym symbol="Ly" /> = <MathSym symbol="Ny" /> {'\u00b7'}{' '}
                    <MathSym symbol="dy" />
                </span>
            ),
            meaning: biCopy(
                'Number of finite-difference discretization cells along the y-axis.',
                '沿 y 轴方向的有限差分网格划分单元总数。',
            ),
            convention: biCopy(
                'Positive integer (\u2265 1); keep 7-smooth alongside Nx to avoid slow Bluestein FFT fallbacks on GPU.',
                '正整数 (\u2265 1)；与 Nx 一同保持 7-Smooth 质因数分解，避免 GPU 退磁退化至慢速 FFT 路径。',
            ),
        },
        in_Nz: {
            equation: () => (
                <span>
                    <MathSym symbol="Nz" /> {'\u2265'} 1,{'  '}
                    <MathSym symbol="Lz" /> = <MathSym symbol="Nz" /> {'\u00b7'}{' '}
                    <MathSym symbol="dz" />
                </span>
            ),
            meaning: biCopy(
                'Number of vertical finite-difference layers across the film or flake thickness z.',
                '沿膜厚 z 方向的纵向有限差分网格层数。',
            ),
            convention: biCopy(
                'Use Nz = 1 for ultrathin films (t \u2264 l_ex) where magnetization is uniform along z; subdivide into 7-smooth Nz > 1 when modeling 3D vertical twisting in thick flakes.',
                '超薄膜 (t \u2264 l_ex) 取单层 Nz = 1 即可；研究厚片内部三维混合手性扭转帽时需取 7-Smooth 的多层 Nz > 1 且保证 dz \u2264 0.5 l_min。',
            ),
        },
        in_dx: {
            equation: () => (
                <span>
                    <MathSym symbol="dx" /> {'\u2264'} 0.5 <MathSym symbol="l_min" /> [
                    <ChemUnit unit="nm" />]
                </span>
            ),
            meaning: biCopy(
                'Lateral finite-difference cell dimension along x.',
                '沿 x 方向的单个有限差分网格物理步长。',
            ),
            convention: biCopy(
                'Maps to SetCellsize(dx, dy, dz) in meters [m]; keep dx \u2264 0.45 l_min (and \u2264 0.35 \u0394_eff for < 20\u00b0 wall steps) to prevent artificial lattice pinning.',
                '对应 SetCellsize [m]；须满足 dx \u2264 0.5 l_min（高精度畴壁模拟建议 \u2264 0.35 \u0394_eff），避免人工数值钉扎。',
            ),
        },
        in_dy: {
            equation: () => (
                <span>
                    <MathSym symbol="dy" /> {'\u2264'} 0.5 <MathSym symbol="l_min" /> [
                    <ChemUnit unit="nm" />]
                </span>
            ),
            meaning: biCopy(
                'Lateral finite-difference cell dimension along y.',
                '沿 y 方向的单个有限差分网格物理步长。',
            ),
            convention: biCopy(
                'Keep dx = dy isotropic in 2D skyrmion and domain-wall dynamics so numerical dispersion stays rotationally symmetric.',
                '二维斯格明子与磁畴壁动力学中建议保持横向步长各向同性 (dx = dy)，避免引入四重网格各向异性伪影。',
            ),
        },
        in_dz: {
            equation: () => (
                <span>
                    <MathSym symbol="dz" /> = <MathSym symbol="Lz" /> / <MathSym symbol="Nz" /> [
                    <ChemUnit unit="nm" />]
                </span>
            ),
            meaning: biCopy(
                'Vertical finite-difference cell thickness along z.',
                '沿厚度 z 方向的单个有限差分网格纵向步长。',
            ),
            convention: biCopy(
                'When Nz = 1, dz equals total film thickness t with zero vertical FD error; when Nz > 1, keep dz \u2264 0.5 l_min and aspect ratio max/min \u2264 4.',
                '单层二维网格 (Nz = 1) 下 dz 即代表总膜厚 t；多层三维模拟 (Nz > 1) 下需同时满足 dz \u2264 0.5 l_min 且单胞长宽比 \u2264 4。',
            ),
        },
        in_mesh_x: {
            equation: () => (
                <span>
                    <MathSym symbol="Lx" /> = <MathSym symbol="Nx" /> {'\u00b7'}{' '}
                    <MathSym symbol="dx" />,{'  '}
                    <MathSym symbol="dx" /> {'\u2264'} 0.5 <MathSym symbol="l_min" />
                </span>
            ),
            meaning: biCopy(
                'Paired x-axis cell step dx and grid count Nx defining lateral window width Lx = Nx \u00b7 dx.',
                '成对配置的 x 轴网格步长 dx 与格点数 Nx，共同决定横向模拟窗口尺寸 Lx = Nx \u00b7 dx。',
            ),
            convention: biCopy(
                'Keep dx \u2264 0.5 l_min for numerical exchange stability and choose 7-smooth Nx (prime factors in {2, 3, 5, 7}) for fast MuMax3 cuFFT.',
                '步长需满足 dx \u2264 0.5 l_min 以消除有限差分钉扎，格点数 Nx 应取仅含 {2, 3, 5, 7} 质因数的 7-Smooth 值。',
            ),
        },
        in_mesh_y: {
            equation: () => (
                <span>
                    <MathSym symbol="Ly" /> = <MathSym symbol="Ny" /> {'\u00b7'}{' '}
                    <MathSym symbol="dy" />,{'  '}
                    <MathSym symbol="dy" /> {'\u2264'} 0.5 <MathSym symbol="l_min" />
                </span>
            ),
            meaning: biCopy(
                'Paired y-axis cell step dy and grid count Ny defining lateral window height Ly = Ny \u00b7 dy.',
                '成对配置的 y 轴网格步长 dy 与格点数 Ny，共同决定横向模拟窗口宽度 Ly = Ny \u00b7 dy。',
            ),
            convention: biCopy(
                'Match dy = dx for isotropic skyrmion and domain-wall motion, with 7-smooth Ny for optimal GPU FFT throughput.',
                '模拟各向同性斯格明子运动时建议取 dy = dx，并保持 Ny 为 7-Smooth 高效 FFT 整数。',
            ),
        },
        in_mesh_z: {
            equation: () => (
                <span>
                    <MathSym symbol="Lz" /> = <MathSym symbol="Nz" /> {'\u00b7'}{' '}
                    <MathSym symbol="dz" />
                </span>
            ),
            meaning: biCopy(
                'Paired z-axis layer thickness dz and vertical cell count Nz defining total slab thickness Lz = Nz \u00b7 dz.',
                '成对配置的纵向网格厚度 dz 与层数 Nz，决定模拟平板总厚度 Lz = Nz \u00b7 dz。',
            ),
            convention: biCopy(
                'Single-layer 2D thin films (Nz = 1) bypass vertical derivative penalties; 3D multi-layer slabs (Nz > 1) require dz \u2264 0.5 l_min.',
                '二维单层薄膜 (Nz = 1) 在 z 向无差分导数，自动豁免纵向步长惩罚；三维多层平板 (Nz > 1) 则需满足 dz \u2264 0.5 l_min。',
            ),
        },
        in_PBC_x: {
            equation: () => (
                <span>
                    <span class="cf-code cf-inline-code">SetPBC</span>(<MathSym symbol="PBC_x" />,{' '}
                    <MathSym symbol="PBC_y" />, <MathSym symbol="PBC_z" />)
                </span>
            ),
            meaning: biCopy(
                'Number of periodic demagnetizing-kernel image repetitions on each side along x (0 = open boundary).',
                'MuMax3 沿 x 轴正负两侧叠加偶极退磁镜像副本的周期边界重复次数（0 代表开放边界）。',
            ),
            convention: biCopy(
                'Setting PBC_x > 0 activates periodic exchange/DMI wrapping and integrates demag across (2 PBC_x + 1) images.',
                '当 PBC_x > 0 时同时开启交换/DMI 周期卷绕并在 (2 PBC_x + 1) 个镜像盒上积分退磁核。',
            ),
        },
        in_PBC_y: {
            equation: () => (
                <span>
                    <span class="cf-code cf-inline-code">SetPBC</span>(<MathSym symbol="PBC_x" />,{' '}
                    <MathSym symbol="PBC_y" />, <MathSym symbol="PBC_z" />)
                </span>
            ),
            meaning: biCopy(
                'Number of periodic demagnetizing-kernel image repetitions on each side along y (0 = open boundary).',
                'MuMax3 沿 y 轴两侧叠加退磁镜像的周期边界重复次数（0 代表开放边界）。',
            ),
            convention: biCopy(
                'For extended 2D thin-film sheets in MuMax3, SetPBC(4, 4, 0) or SetPBC(8, 8, 0) suppresses artificial edge stray fields.',
                '模拟准无限延展二维薄膜时通常取 SetPBC(4, 4, 0) 以消除有限计算窗口的边缘退磁场伪影。',
            ),
        },
        in_PBC_z: {
            equation: () => (
                <span>
                    <span class="cf-code cf-inline-code">SetPBC</span>(<MathSym symbol="PBC_x" />,{' '}
                    <MathSym symbol="PBC_y" />, <MathSym symbol="PBC_z" />)
                </span>
            ),
            meaning: biCopy(
                'Number of periodic demagnetizing-kernel image repetitions along thickness z (0 for planar films/flakes).',
                '沿法向厚度 z 轴的周期边界镜像重复次数（薄膜与二维薄片均保持为 0）。',
            ),
            convention: biCopy(
                'Keep PBC_z = 0 for thin films, multilayers, and exfoliated flakes; use > 0 only for bulk 3D periodic crystals.',
                '薄膜、异质多层膜与机械剥离薄片务必保持 PBC_z = 0；仅在模拟三维无限体单晶时取正整数。',
            ),
        },
        in_B_z: {
            equation: () => (
                <span>
                    <var class="cf-math-base">w</var>
                    <sub>Z</sub> = {'\u2212'}
                    <MathSym symbol="M_s" /> <MathSym symbol="B_z" /> <var class="cf-math-base">m</var>
                    <sub>z</sub> [<ChemUnit unit="J/m^3" />]
                </span>
            ),
            meaning: biCopy(
                'Perpendicular out-of-plane external magnetic flux density controlling skyrmion radius and collapse/strip-out stability.',
                '垂直膜面方向 (+z) 的外加偏置磁感应强度，直接调控孤立斯格明子平衡半径以及坍缩/条纹发散边界。',
            ),
            convention: biCopy(
                'For a negative-core skyrmion (p = -1) in a +z background, B_z > 0 antiparallel to the core shrinks R_Sk toward collapse.',
                '对于 +z 铁磁背景中的负核斯格明子 (p = -1)，正向外场 B_z > 0 会压缩斯格明子半径直至高场坍缩。',
            ),
        },
        in_B_ext: {
            equation: () => (
                <span>
                    <MathSym symbol="B_ext" /> = <MathSym symbol="mu_0" />{' '}
                    <var class="cf-math-base">H</var>
                    <sub>ext</sub> [<ChemUnit unit="T" />],{'  '}1 <ChemUnit unit="T" /> = 10
                    <sup>4</sup> <ChemUnit unit="Oe" />
                </span>
            ),
            meaning: biCopy(
                'Static external bias magnetic field magnitude setting the Kittel FMR operating point.',
                '设定 Kittel 铁磁共振工作点与静态磁化平衡态的外加偏置磁场幅值。',
            ),
            convention: biCopy(
                'MuMax3 B_ext uses SI Tesla [T]; entering raw mT or Oe numbers without 1e-3 / 1e-4 scaling is a common script bug caught by the auditor.',
                'MuMax3 中的 B_ext 严格采用特斯拉 [T]（1 mT = 10\u207b\u00b3 T，1 Oe = 10\u207b\u2074 T），切勿直接填入未换算的高斯或毫特数值。',
            ),
        },
        in_Delta_B0: {
            equation: () => (
                <span>
                    <MathSym symbol="dB_FWHM" />(<var class="cf-math-base">f</var>) ={' '}
                    <MathSym symbol="Delta_B0" /> + (4{'\u03c0'} <MathSym symbol="alpha" /> /{' '}
                    <MathSym symbol="gamma_LL" />) <var class="cf-math-base">f</var>
                </span>
            ),
            meaning: biCopy(
                'Zero-frequency inhomogeneous FMR linewidth intercept from spatial anisotropy, thickness, or disorder fluctuations.',
                '零频外推非均匀展宽线宽截距，反映样品空间各向异性分布、界面粗糙度或双磁振子散射贡献。',
            ),
            convention: biCopy(
                'Non-negative field (\u2265 0); set \u0394B_0 = 0 when comparing against spatially uniform single-domain MuMax3 ring-down spectra.',
                '非负实数 (\u2265 0)；与均匀单畴 MuMax3 脉冲弛豫谱对比本征阻尼线宽时可取 \u0394B_0 = 0。',
            ),
        },
        in_B_rf: {
            equation: () => (
                <span>
                    <var class="cf-math-base">b</var>
                    <sub>rf</sub>(<var class="cf-math-base">t</var>) = <MathSym symbol="B_rf" />{' '}
                    sinc[2{'\u03c0'} <MathSym symbol="f_max" /> (<var class="cf-math-base">t</var>{' '}
                    {'\u2212'} <MathSym symbol="t_0" />)]
                </span>
            ),
            meaning: biCopy(
                'Peak transverse RF magnetic pulse amplitude exciting broadband spin-wave / FMR ring-down oscillations.',
                '激发宽带铁磁共振与自旋波本征模弛豫的横向射频脉冲峰值磁感应强度。',
            ),
            convention: biCopy(
                'Keep B_rf \u226a 0.01 |B_ext + B_K,eff| (typically 0.5 to 2 mT) to remain strictly inside the linear small-angle response regime.',
                '建议保持 B_rf 远小于有效恢复场的 1%（通常取 0.5 至 2 mT），确保磁矩进动严格处于小角度线性响应区间。',
            ),
        },
        in_f_max: {
            equation: () => (
                <span>
                    sinc(2{'\u03c0'} <MathSym symbol="f_max" /> {'\u03c4'}) {'\u2194'} rect(
                    <var class="cf-math-base">f</var> / [2 <MathSym symbol="f_max" />])
                </span>
            ),
            meaning: biCopy(
                'Flat top-hat spectral cutoff frequency of the broadband sinc RF excitation pulse.',
                '宽带 sinc 射频激发脉冲在频域具有平坦功率谱的最高截止频率。',
            ),
            convention: biCopy(
                'Choose f_max comfortably above the highest target FMR/PSSW mode while keeping f_max \u2264 0.8 f_Nyq.',
                '应高于目标最高阶铁磁共振或驻波自旋波频率，同时确保 f_max \u2264 0.8 f_Nyq 以防频谱混叠。',
            ),
        },
        in_dt_sample: {
            equation: () => (
                <span>
                    <span class="cf-code cf-inline-code">TableAutoSave</span>(
                    <MathSym symbol="dt_sample" />),{'  '}
                    <MathSym symbol="f_Nyq" /> = 1 / (2 <MathSym symbol="dt_sample" />)
                </span>
            ),
            meaning: biCopy(
                'Uniform output time interval between saved magnetization frames for time-to-frequency FFT analysis.',
                'MuMax3 保存空间平均磁化时间序列用于傅里叶变换 (FFT) 的等间隔采样步长。',
            ),
            convention: biCopy(
                'Must satisfy \u0394t_samp \u2264 1 / (2.5 f_max); e.g., \u0394t_samp = 5 ps gives f_Nyq = 100 GHz.',
                '须满足 \u0394t_samp \u2264 1 / (2.5 f_max)；例如 5 ps 采样间隔对应 Nyquist 截止频率 100 GHz。',
            ),
        },
        in_T_total: {
            equation: () => (
                <span>
                    <MathSym symbol="df_FFT" /> = 1 / <MathSym symbol="T_total" />
                </span>
            ),
            meaning: biCopy(
                'Total dynamic ring-down simulation window setting the FFT frequency bin spacing \u0394f_FFT.',
                '脉冲激发后的总动态弛豫积分时长，直接决定离散傅里叶频谱的频率分辨率 \u0394f_FFT。',
            ),
            convention: biCopy(
                'T_tot = 10 ns yields \u0394f_FFT = 100 MHz; low-damping materials (YIG, Permalloy) require longer windows or Hann windowing.',
                '例如 T_tot = 10 ns 给出 100 MHz 频率分辨率；超低阻尼体系需延长采样窗口或结合窗函数抑制截断旁瓣。',
            ),
        },
        in_t_0: {
            equation: () => (
                <span>
                    <MathSym symbol="t_0" /> {'\u2265'} 6 / <MathSym symbol="f_max" />
                </span>
            ),
            meaning: biCopy(
                'Time offset of the sinc pulse peak from t = 0 so leading sidelobes start smoothly near zero amplitude.',
                'sinc 激发脉冲峰值中心相对于模拟起点 t = 0 的延迟时间。',
            ),
            convention: biCopy(
                'Choose t_0 \u2265 6 / f_max (e.g., 200 to 500 ps for 30 to 40 GHz) to avoid sharp t = 0 step-truncation spectral ripples.',
                '建议取 t_0 \u2265 6 / f_max（如 40 GHz 下取 200 至 250 ps），防止 t = 0 处脉冲硬截断造成频域振荡波纹。',
            ),
        },
        in_theta_SH: {
            equation: () => (
                <span>
                    <var class="cf-math-base">J</var>
                    <sub>s</sub> = ({'\u210f'} / 2<var class="cf-math-base">e</var>){' '}
                    <MathSym symbol="theta_SH" /> <MathSym symbol="J" />
                </span>
            ),
            meaning: biCopy(
                'Effective spin Hall angle (damping-like SOT efficiency) converting longitudinal charge current into transverse spin current.',
                '重金属/铁磁异质结的有效自旋霍尔角（类阻尼自旋轨道力矩转化效率）。',
            ),
            convention: biCopy(
                'Dimensionless signed ratio (Pt ~ +0.06 to +0.15, \u03b2-Ta ~ -0.12, \u03b2-W ~ -0.30); maps to Pol = \u03b8_SH in MuMax3 Slonczewski SOT mode.',
                '无量纲有符号参数（Pt 约 +0.08，\u03b2-Ta 约 -0.12，\u03b2-W 约 -0.30）；在纯 SOT 导出模式下映射至 MuMax3 的 Pol 寄存器。',
            ),
        },
        in_eta_FL: {
            equation: () => (
                <span>
                    <MathSym symbol="B_FL" /> = <MathSym symbol="eta_FL" />{' '}
                    <MathSym symbol="B_DL" />,{'  '}
                    <span class="cf-code cf-inline-code">EpsilonPrime</span> = {'\u00bd'}{' '}
                    <MathSym symbol="theta_SH" /> <MathSym symbol="eta_FL" />
                </span>
            ),
            meaning: biCopy(
                'Ratio of interfacial field-like spin-orbit torque to damping-like spin-orbit torque.',
                '界面类场 (Field-Like) 自旋轨道力矩相对于类阻尼 (Damping-Like) 力矩的无量纲比值。',
            ),
            convention: biCopy(
                'Dimensionless signed scalar; maps to EpsilonPrime = 0.5 \u03b8_SH \u03b7_FL when Lambda = 1 in MuMax3 cuda/slonczewski2.cu.',
                '无量纲有符号比值；在 MuMax3 对称 Lambda = 1 约定下精确对应 EpsilonPrime = 0.5 \u03b8_SH \u03b7_FL。',
            ),
        },
        in_J: {
            equation: () => (
                <span>
                    <MathSym symbol="J" /> [<ChemUnit unit="A/m^2" />],{'  '}1{' '}
                    <ChemUnit unit="MA/cm^2" /> = 10<sup>10</sup> <ChemUnit unit="A/m^2" /> = 10{' '}
                    <ChemUnit unit="GA/m^2" />
                </span>
            ),
            meaning: biCopy(
                'Applied electrical charge current density driving interfacial SOT and/or bulk Zhang-Li spin-transfer torque.',
                '驱动界面自旋轨道力矩 (SOT) 或铁磁体相 Zhang-Li 自旋转移力矩的传导电荷电流密度。',
            ),
            convention: biCopy(
                'MuMax3 J expects SI [A/m\u00b2] (e.g., 10 MA/cm\u00b2 = 10\u00b9\u00b9 A/m\u00b2). When both SOT and Zhang-Li are active, exporter decouples SOT via AddFieldTerm.',
                'MuMax3 电流密度 J 单位为 [A/m\u00b2]（1 MA/cm\u00b2 = 10\u00b9\u2070 A/m\u00b2）；同时开启 SOT 与 Zhang-Li 时导出器自动通过 AddFieldTerm 解耦寄存器。',
            ),
        },
        in_t_FM: {
            equation: () => (
                <span>
                    <MathSym symbol="B_DL" /> {'\u221d'} 1 / (<MathSym symbol="M_s" />{' '}
                    <MathSym symbol="t_FM" />)
                </span>
            ),
            meaning: biCopy(
                'Effective ferromagnetic layer thickness absorbing interfacial spin angular momentum in SOT.',
                '吸收重金属界面注入自旋角动量的铁磁自由层有效作用厚度。',
            ),
            convention: biCopy(
                'Maps to FreeLayerThickness [m] in MuMax3; should match slab thickness Nz \u00b7 dz unless modeling an effective dead-layer correction.',
                '对应 MuMax3 的 FreeLayerThickness [m]；除非计入磁性死层修正，一般应与网格总厚度 Nz \u00b7 dz 保持一致。',
            ),
        },
        in_Pol: {
            equation: () => (
                <span>
                    <MathSym symbol="u_LLG" /> = (<MathSym symbol="g" /> <MathSym symbol="mu_B" />{' '}
                    <MathSym symbol="Pol" /> <MathSym symbol="J" />) / (2{' '}
                    <var class="cf-math-base">e</var> <MathSym symbol="M_s" />)
                </span>
            ),
            meaning: biCopy(
                'Conduction-electron spin polarization fraction in the ferromagnetic bulk for Zhang-Li STT.',
                '铁磁层内部传导电流的自旋极化率，决定体相绝热 Zhang-Li 自旋漂移速度。',
            ),
            convention: biCopy(
                'Dimensionless fraction typically in [-1, 1] (0.4 to 0.7 in 3d ferromagnets); maps to MuMax3 Pol when Zhang-Li torque is active.',
                '无量纲极化率（通常位于 [-1, 1]，3d 铁磁金属约 0.4 至 0.7），对应 MuMax3 体相 Zhang-Li 模式下的 Pol 参数。',
            ),
        },
        in_xi: {
            equation: () => (
                <span>
                    {'\u03c4'}
                    <sub>ZL</sub> = {'\u2212'}(<MathSym symbol="u_LLG" /> {'\u00b7'} {'\u2207'})
                    <var class="cf-math-base">m</var> + <MathSym symbol="xi" />{' '}
                    <var class="cf-math-base">m</var> {'\u00d7'} [(<MathSym symbol="u_LLG" />{' '}
                    {'\u00b7'} {'\u2207'})<var class="cf-math-base">m</var>]
                </span>
            ),
            meaning: biCopy(
                'Dimensionless non-adiabatic Zhang-Li spin-transfer parameter (often denoted \u03b2 in literature, \u03be in MuMax3).',
                '体相 Zhang-Li 自旋转移力矩的无量纲非绝热系数（文献常记作 \u03b2，MuMax3 中记作 xi）。',
            ),
            convention: biCopy(
                'When \u03be = \u03b1, steady-state intrinsic current-driven domain-wall velocity equals u_LLG without Walker breakdown; when \u03be \u2260 \u03b1, skyrmion Hall angle shifts.',
                '对应 MuMax3 的 xi；\u03be 与阻尼 \u03b1 的比值 (\u03be / \u03b1) 直接决定电流驱动磁畴壁非绝热推力与斯格明子霍尔角。',
            ),
        },
        in_T: {
            equation: () => (
                <span>
                    <MathSym symbol="k_BT" /> = <MathSym symbol="k_B" /> <MathSym symbol="T" />,{'  '}
                    <span class="cf-code cf-inline-code">Temp</span> = <MathSym symbol="T" /> [
                    <ChemUnit unit="K" />]
                </span>
            ),
            meaning: biCopy(
                'Thermodynamic bath temperature in Kelvin driving Brownian stochastic thermal field fluctuations.',
                '驱动随机热涨落有效场 B_therm 的热浴绝对温度（单位：开尔文 K）。',
            ),
            convention: biCopy(
                'Non-negative (\u2265 0 K). Whenever Temp > 0 in MuMax3, you must set explicit FixDt > 0 and SetSolver(2) (Heun) and avoid double-counting T-softened constants.',
                '非负开尔文温度 (\u2265 0 K)；MuMax3 开启 Temp > 0 时须配合固定步长 FixDt 与 SetSolver(2)，并避免与已按温度折减的材料参数重复计入热软化。',
            ),
        },
        in_dt: {
            equation: () => (
                <span>
                    <span class="cf-code cf-inline-code">FixDt</span> = <MathSym symbol="dt" /> [
                    <ChemUnit unit="s" />],{'  '}
                    <MathSym symbol="B_th_rms" /> {'\u221d'} <MathSym symbol="dt" />
                    <sup>{'\u2212'}1/2</sup>
                </span>
            ),
            meaning: biCopy(
                'Fixed stochastic Runge-Kutta / Heun integration time step required for white-noise Langevin variance scaling.',
                '有限温度随机 Langevin 动力学积分所需的固定时间步长。',
            ),
            convention: biCopy(
                'Typically 5 to 50 fs (5\u00d710\u207b\u00b9\u2075 to 5\u00d710\u207b\u00b9\u2074 s); adaptive RK45 corrupts stochastic Wiener increments if FixDt is omitted.',
                '通常取 5 至 50 fs（5e-15 至 5e-14 s）；若未指定正值 FixDt，自适应变步长将破坏随机热噪声的方差标度。',
            ),
        },
        in_callen_m: {
            equation: () => (
                <span>
                    <MathSym symbol="callen_m" /> = <MathSym symbol="M_s" />(
                    <MathSym symbol="T" />) / <MathSym symbol="M_s" />(0) {'\u2208'} (0, 1]
                </span>
            ),
            meaning: biCopy(
                'Reduced spontaneous magnetization ratio normalizing finite-temperature M_s(T) against its 0 K saturation value M_s(0).',
                '有限温度饱和磁化强度相对于零温极限值的无量纲约化磁化比 m(T) = M_s(T) / M_s(0)。',
            ),
            convention: biCopy(
                'Lies strictly in (0, 1]: m(T) = 1 at T = 0 K and approaches 0 near T_C; drives Callen-Callen power-law scaling of A_ex(T), K_u1(T), and D(T).',
                '定义域严格为 (0, 1]（零温下为 1，趋近居里温度 T_C 时趋于 0），用于驱动交换、各向异性与 DMI 的幂律温度标度。',
            ),
        },
        in_m: {
            equation: () => (
                <span>
                    {'\u03a6'}(<var class="cf-math-base">{'\u03c6'}</var>) = <MathSym symbol="m" />{' '}
                    <var class="cf-math-base">{'\u03c6'}</var> + <MathSym symbol="helicity_deg" />
                </span>
            ),
            meaning: biCopy(
                'Integer azimuthal winding number (topological vorticity) of the in-plane spin vector around the texture core.',
                '面内自旋方位角绕织构核心旋转一周所环绕的整数拓扑涡度（缠绕数）。',
            ),
            convention: biCopy(
                'Exact integer: m = +1 for standard N\u00e9el/Bloch skyrmions, m = -1 for antiskyrmions (D_2d symmetry), |m| \u2265 2 for higher-order skyrmions.',
                '精确整数：m = +1 对应圆对称 N\u00e9el/Bloch 斯格明子，m = -1 对应四叶草反斯格明子，|m| \u2265 2 对应高阶拓扑态。',
            ),
        },
        in_helicity_deg: {
            equation: () => (
                <span>
                    {'\u03a6'}(<var class="cf-math-base">{'\u03c6'}</var>) = <MathSym symbol="m" />{' '}
                    <var class="cf-math-base">{'\u03c6'}</var> + <MathSym symbol="helicity_deg" /> [
                    <ChemUnit unit="deg" />]
                </span>
            ),
            meaning: biCopy(
                'Azimuthal spin helicity phase offset distinguishing radial N\u00e9el textures from circulating Bloch textures.',
                '面内自旋相对于径向矢量的螺旋相位偏置角，区分径向 N\u00e9el 织构与环向涡旋 Bloch 织构。',
            ),
            convention: biCopy(
                '\u03b3_h = 0\u00b0 / 180\u00b0: outward / inward N\u00e9el (zero Fresnel L-TEM contrast at 0\u00b0 tilt); \u03b3_h = \u00b190\u00b0: CCW / CW Bloch (strong axisymmetric 0\u00b0 L-TEM contrast).',
                '0\u00b0 / 180\u00b0 为向外/向内纯 N\u00e9el 态（零倾角 Fresnel L-TEM 消光）；\u00b190\u00b0 为逆/顺时针纯 Bloch 态（正入射下呈强环状衬度）。',
            ),
        },
        in_R_tex: {
            equation: () => (
                <span>
                    <var class="cf-math-base">m</var>
                    <sub>z</sub>(<MathSym symbol="R_tex" />) = 0
                </span>
            ),
            meaning: biCopy(
                'Characteristic radius of the 2D analytical reference spin-texture ansatz used for lattice Q_BL and L-TEM projection checks.',
                '二维理想解析参考自旋拟设的特征半径（面外分量 m_z 过零点半径），用于离散拓扑荷与 L-TEM 投影检验。',
            ),
            convention: biCopy(
                'Keep field-of-view Lx, Ly \u2265 4 R_tex so the texture relaxes cleanly to the background before hitting the sampling box boundary.',
                '建议保持采样视场尺寸 Lx, Ly \u2265 4 R_tex，确保织构在到达视场边界前充分弛豫至均匀铁磁背景。',
            ),
        },
        in_topo_Nx: {
            equation: () => (
                <span>
                    2 {'\u2264'} <MathSym symbol="topo_Nx" /> {'\u2264'} 256,{'  '}
                    <MathSym symbol="dx" /> = <MathSym symbol="topo_Lx" /> /{' '}
                    <MathSym symbol="topo_Nx" />
                </span>
            ),
            meaning: biCopy(
                'Horizontal grid resolution of the interactive 2D spin-texture and Fresnel L-TEM sampling window.',
                '二维拓扑织构与倾角 Fresnel L-TEM 交互采样视场的水平方向网格点数。',
            ),
            convention: biCopy(
                'Capped at 256 cells interactively for real-time Canvas 2D responsiveness; reduce Nx to observe coarse-grid Berg-L\u00fcscher Q_BL degradation.',
                '交互采样上限为 256；可故意调低网格数以直观检验过粗网格下的离散 Berg-L\u00fcscher 拓扑荷坍缩现象。',
            ),
        },
        in_topo_Ny: {
            equation: () => (
                <span>
                    2 {'\u2264'} <MathSym symbol="topo_Ny" /> {'\u2264'} 256,{'  '}
                    <MathSym symbol="dy" /> = <MathSym symbol="topo_Ly" /> /{' '}
                    <MathSym symbol="topo_Ny" />
                </span>
            ),
            meaning: biCopy(
                'Vertical grid resolution of the interactive 2D spin-texture and Fresnel L-TEM sampling window.',
                '二维拓扑织构与倾角 Fresnel L-TEM 交互采样视场的竖直方向网格点数。',
            ),
            convention: biCopy(
                'Match Ny = Nx on square fields of view so tilted detector foreshortening y = Y / cos \u03b2 is sampled isotropically.',
                '在正方形视场下建议取 Ny = Nx，以保证倾角投影坐标变换 y = Y / cos \u03b2 的空间采样对称性。',
            ),
        },
        in_topo_Lx: {
            equation: () => (
                <span>
                    <MathSym symbol="topo_Lx" /> &gt; 0 [<ChemUnit unit="nm" />]
                </span>
            ),
            meaning: biCopy(
                'Physical width along x of the 2D analytical spin-texture and simulated L-TEM micrograph field of view.',
                '二维自旋织构与模拟洛伦兹电镜图像在 x 方向的物理视场宽度。',
            ),
            convention: biCopy(
                'Controls the automatic 1-2-2.5-5 decade physical scale bar embedded in exported PNG and hybrid SVG micrographs.',
                '直接决定界面及导出的高清 PNG / 混合矢量 SVG 显微图内嵌自适应物理比例尺的长度。',
            ),
        },
        in_topo_Ly: {
            equation: () => (
                <span>
                    <MathSym symbol="topo_Ly" /> &gt; 0 [<ChemUnit unit="nm" />]
                </span>
            ),
            meaning: biCopy(
                'Physical height along y of the 2D analytical spin-texture and simulated L-TEM micrograph field of view.',
                '二维自旋织构与模拟洛伦兹电镜图像在 y 方向的物理视场高度。',
            ),
            convention: biCopy(
                'Under specimen tilt \u03b2 around the x-axis, projected y-features foreshorten by cos \u03b2 along the detector Y axis.',
                '当样品绕 x 轴倾斜 \u03b2 角时，沿 y 方向的磁结构在探测器平面投影会按 cos \u03b2 发生几何透视缩短。',
            ),
        },

        // Local Specialized Lab Inputs
        in_p_A: {
            equation: () => (
                <span>
                    <MathSym symbol="A_ex(T)" /> / <MathSym symbol="A_ex" />(0) = [
                    <MathSym symbol="callen_m" />]
                    <sup>
                        <MathSym symbol="p_A" />
                    </sup>
                </span>
            ),
            meaning: biCopy(
                'Power-law scaling exponent governing thermal softening of continuum exchange stiffness with reduced magnetization m(T).',
                '控制连续交换刚度 A_ex(T) 随约化磁化强度 m(T) 热软化衰减的幂律标度指数。',
            ),
            convention: biCopy(
                'Mean-field / random-phase theories give p_A = 2 (low-T magnon renormalization in 3D ferromagnets often fits p_A \u2248 1.66 to 1.8).',
                '分子场近似给出经典基准值 p_A = 2（三维铁磁体自旋波重整化实验拟合常介于 1.66 至 1.8）。',
            ),
        },
        in_p_K: {
            equation: () => (
                <span>
                    <MathSym symbol="K_u1(T)" /> / <MathSym symbol="K_u1" />(0) = [
                    <MathSym symbol="callen_m" />]
                    <sup>
                        <MathSym symbol="p_K" />
                    </sup>
                    ,{'  '}
                    <MathSym symbol="p_K" /> = <var class="cf-math-base">l</var>(
                    <var class="cf-math-base">l</var> + 1) / 2
                </span>
            ),
            meaning: biCopy(
                'Callen-Callen single-ion magnetocrystalline anisotropy scaling exponent.',
                'Callen-Callen 单离子磁晶各向异性随约化磁化强度衰减的幂律标度指数。',
            ),
            convention: biCopy(
                'Second-order uniaxial anisotropy (l = 2) yields p_K = 3; two-ion itinerant anisotropy (e.g., FePt L1_0) often scales closer to p_K \u2248 2.1.',
                '二阶单轴单离子机理 (l = 2) 对应 p_K = 3；双离子巡游交换各向异性体系（如 L1_0-FePt）实验指数常接近 2.1。',
            ),
        },
        in_p_D: {
            equation: () => (
                <span>
                    <MathSym symbol="D(T)" /> / <MathSym symbol="D" />(0) = [
                    <MathSym symbol="callen_m" />]
                    <sup>
                        <MathSym symbol="p_D" />
                    </sup>
                </span>
            ),
            meaning: biCopy(
                'Power-law scaling exponent governing thermal renormalization of effective DMI.',
                '描述有效 DMI 相互作用随约化磁化强度热折减的幂律指数。',
            ),
            convention: biCopy(
                'Two-site antisymmetric exchange scales canonically with p_D \u2248 2 alongside A_ex(T), keeping helical pitch L_D nearly T-independent.',
                '双格点反对称交换机理下基准取 p_D = 2（与 A_ex(T) 同幂次标度，使零场螺旋周期 L_D 近似不随温度剧烈漂移）。',
            ),
        },
        in_beta_K: {
            equation: () => (
                <span>
                    <var class="cf-math-base">K</var>
                    <sub>u1,def</sub> = <MathSym symbol="beta_K" /> <MathSym symbol="K_u1" />
                </span>
            ),
            meaning: biCopy(
                'Multiplicative modulation ratio of local uniaxial anisotropy inside a defect, grain boundary, or irradiated pinning site.',
                '局域缺陷、晶界或离子辐照钉扎区内单轴各向异性相对于基体 K_u1 的调制倍率。',
            ),
            convention: biCopy(
                '0 \u2264 \u03b2_K < 1 models a soft-anisotropy nucleation / attractive wall trap; \u03b2_K > 1 models a hard repulsive barrier.',
                '0 \u2264 \u03b2_K < 1 代表软磁形核区或吸引型畴壁势阱（降低反磁化形核场）；\u03b2_K > 1 代表排斥型硬磁势垒。',
            ),
        },
        in_beta_D: {
            equation: () => (
                <span>
                    <var class="cf-math-base">D</var>
                    <sub>def</sub> = <MathSym symbol="beta_D" /> <MathSym symbol="D" />
                </span>
            ),
            meaning: biCopy(
                'Multiplicative modulation ratio of local DMI strength inside a defect or interface-step region.',
                '局域缺陷或界面台阶区域内 DMI 常数相对于基体的调制倍率。',
            ),
            convention: biCopy(
                'Maps to region-specific Dind.SetRegion(id, ...) or Dbulk.SetRegion(id, ...) overrides in MuMax3.',
                '对应 MuMax3 中使用 SetRegion 对特定晶粒或台阶区单独设定的局域 DMI 参数覆盖。',
            ),
        },
        in_eta_A: {
            equation: () => (
                <span>
                    <var class="cf-math-base">A</var>
                    <sub>ex,def</sub> = <MathSym symbol="eta_A" /> <MathSym symbol="A_ex" />
                </span>
            ),
            meaning: biCopy(
                'Multiplicative modulation ratio of local exchange stiffness across a grain boundary or weakened inter-grain link.',
                '晶界或弱耦合缺陷区内交换刚度相对于基体 A_ex 的折减或增强倍率。',
            ),
            convention: biCopy(
                'In MuMax3 polycrystalline Voronoi meshes, inter-grain exchange reduction is set via ext_scaleExchange(r1, r2, \u03b7_A).',
                '在 MuMax3 多晶 Voronoi 网格中，晶粒间界面交换折减通常通过 ext_scaleExchange 函数按倍率设定。',
            ),
        },
        in_J_ij: {
            equation: () => (
                <span>
                    <var class="cf-math-base">H</var>
                    <sub>ex</sub> = {'\u2212'}(1/2) {'\u2211'}
                    <sub>i{'\u2260'}j</sub> <MathSym symbol="J_ij" />{' '}
                    <var class="cf-math-base">S</var>
                    <sub>i</sub> {'\u00b7'} <var class="cf-math-base">S</var>
                    <sub>j</sub> [<ChemUnit unit="meV" />]
                </span>
            ),
            meaning: biCopy(
                'Nearest-neighbor Heisenberg exchange coupling energy between unit spin vectors |S_i| = 1 from DFT or neutron spectroscopy.',
                '归一化经典单位自旋矢量 |S_i| = 1 之间的最近邻海森堡铁磁交换耦合常数。',
            ),
            convention: biCopy(
                'If your DFT Hamiltonian absorbs S(S+1) or S\u00b2 into J_raw, pass J_ij = J_raw S\u00b2 and match the 1/2 pair-counting toggle.',
                '若第一性原理文献采用未归一化自旋算符 S，需先将 S\u00b2 并入 J_ij，并在求和约定选择器中严格对齐单计键/双计键因子。',
            ),
        },
        in_d_ij: {
            equation: () => (
                <span>
                    <var class="cf-math-base">H</var>
                    <sub>DM</sub> = {'\u2212'}(1/2) {'\u2211'}
                    <sub>i{'\u2260'}j</sub> <var class="cf-math-base">d</var>
                    <sub>ij</sub> {'\u00b7'} (<var class="cf-math-base">S</var>
                    <sub>i</sub> {'\u00d7'} <var class="cf-math-base">S</var>
                    <sub>j</sub>) [<ChemUnit unit="meV" />]
                </span>
            ),
            meaning: biCopy(
                'In-plane nearest-neighbor Moriya bond vector magnitude driving antisymmetric chiral spin canting.',
                '相邻磁性原子键上的微观 Dzyaloshinskii-Moriya 反对称交换矢量幅值。',
            ),
            convention: biCopy(
                'Entered in [meV] per bond for unit spins |S_i| = 1, using the same half-sum or unique-pair convention as J_ij.',
                '针对归一化单位自旋以 [meV] 输入，求和因子约定与海森堡交换项 J_ij 自动保持同步。',
            ),
        },
        in_k_u: {
            equation: () => (
                <span>
                    <var class="cf-math-base">H</var>
                    <sub>SIA</sub> = {'\u2212'}
                    <MathSym symbol="k_u" /> {'\u2211'}
                    <sub>i</sub> (<var class="cf-math-base">S</var>
                    <sub>i</sub>
                    <sup>z</sup>)<sup>2</sup> [<ChemUnit unit="meV" />]
                </span>
            ),
            meaning: biCopy(
                'Microscopic single-ion magnetocrystalline anisotropy energy per magnetic lattice site.',
                '每个磁性格点携带的微观单离子磁晶各向异性能（常见于 DFT 磁各向异性能 MAE 输出）。',
            ),
            convention: biCopy(
                'k_u > 0 denotes out-of-plane easy-axis stabilization; divided by effective site volume V_site to yield continuum K_u1 [J/m\u00b3].',
                'k_u > 0 对应面外垂直易轴稳定；按单磁性格点有效占位体积 V_site 折算为连续介质 K_u1 [J/m\u00b3]。',
            ),
        },
        in_mu_s: {
            equation: () => (
                <span>
                    <MathSym symbol="M_s" /> = <MathSym symbol="mu_s" /> <MathSym symbol="mu_B" /> /{' '}
                    <MathSym symbol="V_site" />
                </span>
            ),
            meaning: biCopy(
                'Local atomic spin-plus-orbital magnetic moment per magnetic lattice site in Bohr magnetons [\u03bc_B].',
                '单个磁性格点携带的局域原子总磁矩（以玻尔磁子 \u03bc_B 为单位）。',
            ),
            convention: biCopy(
                'Non-negative (\u2265 0 \u03bc_B); for multi-site compounds, enter the site-averaged moment per magnetic sublattice atom.',
                '非负实数 (\u2265 0 \u03bc_B)；对于含不等价磁性铁位的化合物，填入每个磁性原子的平均玻尔磁子数。',
            ),
        },
        in_a_lat: {
            equation: () => (
                <span>
                    <var class="cf-math-base">a</var> &gt; 0 [<ChemUnit unit="angstrom" />],{'  '}1{' '}
                    <ChemUnit unit="angstrom" /> = 0.1 <ChemUnit unit="nm" /> = 10
                    <sup>{'\u2212'}10</sup> <ChemUnit unit="m" />
                </span>
            ),
            meaning: biCopy(
                'In-plane crystallographic lattice constant (or nearest-neighbor bond distance when selected on honeycomb lattices).',
                '晶体面内晶格常数 a（蜂窝晶格高级模式下可切换为最近邻原子键长定义）。',
            ),
            convention: biCopy(
                'For 2D hexagonal vdW magnets (e.g., CrI3, Fe3GeTe2, Fe3GaTe2, a \u2248 3.99 to 4.05 \u00c5), verify lattice vs NN-bond length convention.',
                '六方/蜂窝二维磁体中晶格常数 a 与最近邻键长相差 \u221a3 因子，转换 DFT 参数前请核对原文几何定义。',
            ),
        },
        in_t_z: {
            equation: () => (
                <span>
                    <MathSym symbol="t_z" /> &gt; 0 [<ChemUnit unit="angstrom" />],{'  '}
                    <MathSym symbol="V_site" /> = <var class="cf-math-base">A</var>
                    <sub>site,2D</sub> {'\u00b7'} <MathSym symbol="t_z" />
                </span>
            ),
            meaning: biCopy(
                'Effective out-of-plane monolayer thickness (van der Waals c-axis layer spacing per magnetic layer) converting 2D sheet energies into 3D volumetric densities.',
                '将二维单层能量面密度折算为三维微磁体能量密度的层间有效厚度（单层范德瓦尔斯层间距）。',
            ),
            convention: biCopy(
                'For 2H / P6_3/mmc AB-stacked crystals with 2 layers per c-axis cell (c \u2248 16.2 \u00c5), single-layer spacing is t_z = c / 2 \u2248 8.1 \u00c5.',
                '对于单晶胞含两层范德瓦尔斯层的 P6_3/mmc 结构（如 Fe3GaTe2 c \u2248 16.2 \u00c5），单层有效厚度取 t_z = c / 2 \u2248 8.1 \u00c5。',
            ),
        },
        in_Z_fu: {
            equation: () => (
                <span>
                    <MathSym symbol="M_s" /> = (<MathSym symbol="Z_fu" />{' '}
                    <MathSym symbol="mu_fu" /> <MathSym symbol="mu_B" />) /{' '}
                    <MathSym symbol="V_uc" />
                </span>
            ),
            meaning: biCopy(
                'Number of chemical formula units (Z) contained inside one crystallographic unit cell of volume V_uc.',
                '单个晶体学晶胞（体积 V_uc）内所包含的完整化学式单元数目 Z。',
            ),
            convention: biCopy(
                'Positive number from XRD / CIF structure refinement (e.g., Z = 2 for P6_3/mmc Fe3GaTe2 and Fe3GeTe2; Z = 8 for Ia-3d Y3Fe5O12).',
                '取自单晶/粉末 XRD 或 CIF 晶体结构文件（例如六方 Fe3GaTe2 与 Fe3GeTe2 为 Z = 2，石榴石 Y3Fe5O12 为 Z = 8）。',
            ),
        },
        in_mu_fu: {
            equation: () => (
                <span>
                    <MathSym symbol="mu_fu" /> = <MathSym symbol="n_mag" />{' '}
                    <var class="cf-math-base">{'\u03bc'}</var>
                    <sub>atom</sub> [<ChemUnit unit="uB" /> / f.u.]
                </span>
            ),
            meaning: biCopy(
                'Total saturation magnetic moment per chemical formula unit in Bohr magnetons [\u03bc_B / f.u.].',
                '每个化学式单元贡献的总饱和磁矩（单位：\u03bc_B / f.u.）。',
            ),
            convention: biCopy(
                'For Fe3GaTe2 with 3 Fe atoms per f.u. at ~1.60 \u03bc_B/Fe, \u03bc_fu = 3 \u00d7 1.60 = 4.80 \u03bc_B/f.u.',
                '例如每个 Fe3GaTe2 化学式含 3 个 Fe 原子，若单 Fe 磁矩为 1.60 \u03bc_B，则 \u03bc_fu = 4.80 \u03bc_B/f.u.。',
            ),
        },
        in_V_uc: {
            equation: () => (
                <span>
                    <MathSym symbol="V_uc" /> [<ChemUnit unit="Å^3" />],{'  '}1{' '}
                    <ChemUnit unit="Å^3" /> = 10<sup>{'\u2212'}30</sup> <ChemUnit unit="m^3" />
                </span>
            ),
            meaning: biCopy(
                'Crystallographic unit-cell volume from X-ray or neutron diffraction refinement.',
                '由 X 射线或中子衍射精修得到的晶体学单晶胞体积（单位：\u00c5\u00b3）。',
            ),
            convention: biCopy(
                'Hexagonal cell: V_uc = (\u221a3 / 2) a\u00b2 c; cubic cell: V_uc = a\u00b3; orthorhombic cell: V_uc = a b c.',
                '六方晶胞满足 V_uc = (\u221a3 / 2) a\u00b2 c，立方晶胞为 a\u00b3，正交晶胞为 a b c。',
            ),
        },
        in_sq_formula: {
            equation: () => (
                <span>
                    <var class="cf-math-base">M</var>
                    <sub>mol</sub> = {'\u2211'} <var class="cf-math-base">v</var>
                    <sub>i</sub> <var class="cf-math-base">A</var>
                    <sub>r,i</sub> [g/mol]
                </span>
            ),
            meaning: biCopy(
                'Chemical stoichiometry string parsed against IUPAC standard atomic weights across all 118 elements.',
                '基于 118 元素 IUPAC 标准原子量表解析摩尔质量的化学计量式字符串。',
            ),
            convention: biCopy(
                'Supports fractional non-stoichiometric subscripts and nested parentheses, e.g., Fe2.99GaTe2, (Y0.99Pb0.01)3Fe5O12, Ni80Fe20.',
                '完整支持非整比小数下标与嵌套括号化学式（如 Fe2.99GaTe2、Ni80Fe20、Y3Fe5O12）。',
            ),
        },
        in_sq_nmag: {
            equation: () => (
                <span>
                    <var class="cf-math-base">{'\u03bc'}</var>
                    <sub>atom</sub> = <MathSym symbol="mu_fu" /> / <MathSym symbol="n_mag" /> [
                    <ChemUnit unit="uB" /> / atom]
                </span>
            ),
            meaning: biCopy(
                'Number of magnetic transition-metal or rare-earth atoms per chemical formula unit.',
                '单个化学式单元内承载磁矩的磁性原子数目（用于单原子磁矩与每化学式磁矩互转）。',
            ),
            convention: biCopy(
                'Match the formula unit as written: n_mag = 3 for Fe3GaTe2, n_mag = 2.87 for Fe2.87GeTe2, n_mag = 5 for Y3Fe5O12.',
                '须与所填化学式写法严格对应：如 Fe3GaTe2 取 3，缺铁相 Fe2.87GeTe2 取 2.87，Y3Fe5O12 取 5。',
            ),
        },
        in_sq_area: {
            equation: () => (
                <span>
                    <var class="cf-math-base">V</var> = <var class="cf-math-base">A</var>
                    <sub>sample</sub> {'\u00b7'} <MathSym symbol="t" /> [1{' '}
                    <ChemUnit unit="mm^2" /> = 10<sup>{'\u2212'}6</sup> <ChemUnit unit="m^2" />]
                </span>
            ),
            meaning: biCopy(
                'Lateral plan-view area of the thin-film die or exfoliated flake measured by optical microscopy or SEM.',
                '薄膜芯片或机械剥离样品的面内投影面积（用于将 SQUID 总磁矩 m [emu] 归一化为体积磁化强度）。',
            ),
            convention: biCopy(
                'Dominant uncertainty source in thin-film SQUID/VSM magnetometry; measure die edges after substrate dicing/cleaving.',
                '薄膜磁矩测量中最主要的系统误差来源之一，建议在切样装管后通过光学显微镜精确标定实际面积。',
            ),
        },
        in_sq_thick: {
            equation: () => (
                <span>
                    <MathSym symbol="M_s" /> = <var class="cf-math-base">m</var>
                    <sub>tot</sub> / (<var class="cf-math-base">A</var>
                    <sub>sample</sub> {'\u00b7'} <MathSym symbol="t" />)
                </span>
            ),
            meaning: biCopy(
                'Magnetic film or flake thickness from XRR, AFM, or cross-sectional TEM used for thin-film volume normalization.',
                '由 XRR、AFM 或截面 TEM 测得的磁性有效层厚度（用于计算样品磁性总体积）。',
            ),
            convention: biCopy(
                'Subtract any non-magnetic surface oxide or interfacial dead layer before computing intrinsic M_s.',
                '若样品表面存在氧化死层或界面非磁性死层，应先予以扣除以免低估本征饱和磁化强度 M_s。',
            ),
        },
        in_sq_layers: {
            equation: () => (
                <span>
                    <MathSym symbol="t" /> = <MathSym symbol="N_L" /> {'\u00b7'}{' '}
                    <var class="cf-math-base">t</var>
                    <sub>1L</sub>
                </span>
            ),
            meaning: biCopy(
                'Number of van der Waals monolayers stacked in an exfoliated 2D magnetic flake.',
                '二维范德瓦尔斯磁性薄片包含的单分子层堆叠层数 N_L。',
            ),
            convention: biCopy(
                'Multiplied by monolayer crystallographic thickness t_1L (e.g., ~0.815 nm for Fe3GaTe2) to avoid AFM surface-adsorbate offset errors.',
                '与单层晶体学厚度相乘可得精确磁性体积，规避裸露薄片 AFM 台阶测量中表面吸附水氧层的零点偏移。',
            ),
        },
        in_sq_rho: {
            equation: () => (
                <span>
                    <MathSym symbol="M_s" /> [<ChemUnit unit="kA/m" />] ={' '}
                    <var class="cf-math-base">{'\u03c3'}</var>
                    <sub>mass</sub> [emu/g] {'\u00b7'} <MathSym symbol="rho" /> [
                    <ChemUnit unit="g/cm^3" />]
                </span>
            ),
            meaning: biCopy(
                'Macroscopic or crystallographic mass density converting gravimetric magnetization [emu/g] into volumetric M_s [A/m].',
                '用于将粉末或体单晶比磁化强度 [emu/g] 换算为体积饱和磁化强度 M_s 的样品质量密度。',
            ),
            convention: biCopy(
                'In Advanced Unit-Cell mode, supplying experimental \u03c1 cross-checks XRD theoretical density Z \u00b7 M_mol / (N_A V_uc).',
                '在高级晶胞模式下同时输入实测密度 \u03c1，可自动与 XRD 理论晶体学密度进行偏差交叉核验。',
            ),
        },
        in_sq_val: {
            equation: () => (
                <span>
                    1 <ChemUnit unit="emu" /> = 10<sup>{'\u2212'}3</sup>{' '}
                    <ChemUnit unit="A*m^2" />,{'  '}1 <ChemUnit unit="emu/cm^3" /> = 10<sup>3</sup>{' '}
                    <ChemUnit unit="A/m" />
                </span>
            ),
            meaning: biCopy(
                'Experimental saturation magnetic signal (after diamagnetic/paramagnetic background subtraction) in the selected input unit.',
                '扣除衬底与样品杆抗磁/顺磁线性背底后的实验饱和磁测量数值（量纲对应所选实验测量输入源）。',
            ),
            convention: biCopy(
                'Converted to authoritative double-precision SI M_s [A/m] in the store and formatted cleanly to 5 significant digits on Core inputs.',
                '换算后底层计算器严格保留 IEEE-754 双精度 SI 数值 [A/m]，并在输入框以简洁的 5 位有效数字展示。',
            ),
        },
        in_demag_mode: {
            equation: () => (
                <span>
                    <MathSym symbol="K_eff" /> = <MathSym symbol="K_u1" /> {'\u2212'} {'\u00bd'}{' '}
                    <MathSym symbol="mu_0" /> <MathSym symbol="M_s" />
                    <sup>2</sup> [<MathSym symbol="N_z" /> {'\u2212'} min(<MathSym symbol="N_x" />,{' '}
                    <MathSym symbol="N_y" />)]
                </span>
            ),
            meaning: biCopy(
                'Selects between the infinite thin-film demagnetizing limit (N_z = 1, N_x = N_y = 0) and exact 3D Aharoni rectangular-prism factors from Lx, Ly, Lz.',
                '切换无限大超薄膜退磁极限（N_z = 1, N_x = N_y = 0）与基于 Lx, Ly, Lz 精确积分的三维 Aharoni 矩形棱柱退磁因子。',
            ),
            convention: biCopy(
                'Use Thin-Film for extended sheets where Lx, Ly \u226b t; switch to 3D Prism for patterned nanodots, nanowires, or thick pillars.',
                '大面积连续薄膜或横向尺寸远大于厚度的剥离薄片取超薄膜模式；微纳图案化圆盘、条带或厚柱体请切换至三维棱柱模式。',
            ),
        },
        in_dmi_convention: {
            equation: () => (
                <span>
                    <code class="cf-code cf-inline-code">Dind</code> = +<MathSym symbol="D_ind" />{' '}
                    (MuMax3),{'  '}
                    <code class="cf-code cf-inline-code">Dind</code> = {'\u2212'}
                    <MathSym symbol="D_ind" /> (BLS)
                </span>
            ),
            meaning: biCopy(
                'Reconciles the opposite interfacial DMI sign conventions used by MuMax3 Lifshitz energy functionals versus Damon-Eshbach BLS experiments.',
                '桥接 MuMax3 Lifshitz 能量泛函与布里渊光散射 (BLS) 实验文献之间相反的界面 DMI 正负号定义。',
            ),
            convention: biCopy(
                'In Pt(bottom)/Co/Oxide left-handed cycloids, BLS papers (e.g., Belmeguenai et al. 2015) report D < 0 while MuMax3 cuda/dmi.cu requires Dind > 0.',
                '对 Pt(底)/Co/Oxide 左旋摆线态，BLS 文献通常记为负号，而 MuMax3 底层 cuda/dmi.cu 对应正值 Dind > 0；切换此开关可无损映射导出脚本符号。',
            ),
        },
        in_dmi_symmetry: {
            equation: () => (
                <span>
                    <MathSym symbol="D_ind" /> (<MathSym symbol="C_nv" /> N{'\u00e9'}el) vs{' '}
                    <MathSym symbol="D_bulk" /> (<var class="cf-math-base">T</var>/<var class="cf-math-base">O</var>{' '}
                    Bloch)
                </span>
            ),
            meaning: biCopy(
                'Selects the active crystallographic DMI symmetry channel: interfacial C_nv (stabilizing radial N\u00e9el textures) or chiral bulk T/O (stabilizing Bloch helices).',
                '选择主导晶体对称性 DMI 通道：界面反演破缺型 D_ind（稳定径向 N\u00e9el 织构）或手性体相型 D_bulk（稳定环向 Bloch 螺旋）。',
            ),
            convention: biCopy(
                'Stock MuMax3 engine/exchange.go forbids non-zero Dind and Dbulk simultaneously; keep the inactive channel at 0 when exporting .mx3 scripts.',
                '标准 MuMax3 内核 engine/exchange.go 禁止同时启用非零 Dind 与 Dbulk；导出脚本前请保持非主导通道为 0。',
            ),
        },
        in_gamma_mode: {
            equation: () => (
                <span>
                    <MathSym symbol="gamma_LL" /> = <MathSym symbol="g" />{' '}
                    <MathSym symbol="mu_B" /> / {'\u210f'} [rad/(s{'\u00b7'}T)]
                </span>
            ),
            meaning: biCopy(
                'Selects the electron gyromagnetic ratio standard entering Kittel FMR dispersion, Larmor period, Brown thermal noise, and exported GammaLL.',
                '指定用于 Kittel 铁磁共振、进动周期、随机热噪声场及导出脚本 GammaLL 的电子旋磁比标准。',
            ),
            convention: biCopy(
                'MuMax3 built-in default is 1.7595\u00d710\u00b9\u00b9 rad/(s\u00b7T); CODATA free-electron is 1.76086\u00d710\u00b9\u00b9 rad/(s\u00b7T); Custom g computes g \u03bc_B / \u210f.',
                'MuMax3 默认值为 1.7595e11 rad/(s\u00b7T)，CODATA 自由电子值为 1.76086e11 rad/(s\u00b7T)，自定义 g 模式按实测朗德因子精确换算。',
            ),
        },
        in_polarity: {
            equation: () => (
                <span>
                    <var class="cf-math-base">p</var> = <MathSym symbol="m_z" />(<var class="cf-math-base">r</var>{' '}
                    = 0) {'\u2208'} {'{\u22121, +1}'},{'  '}
                    <MathSym symbol="m_z" />(<var class="cf-math-base">r</var> {'\u2192'} {'\u221e'}) ={' '}
                    {'\u2212'}
                    <var class="cf-math-base">p</var>
                </span>
            ),
            meaning: biCopy(
                'Out-of-plane magnetization direction at the center of the topological texture (p = -1: -z core in +z background; p = +1: +z core in -z background).',
                '拓扑自旋织构中心处的面外磁化极性（p = -1 为 +z 铁磁背景中的 -z 负核；p = +1 为 -z 背景中的 +z 正核）。',
            ),
            convention: biCopy(
                'Determines Pontryagin charge Q = p \u00b7 m and flips preferred N\u00e9el radial direction (outward vs inward) at fixed D_ind.',
                '直接决定拓扑荷符号 Q = p \u00b7 m，并在给定 D_ind 符号下反转能量最优的 N\u00e9el 径向指向（向外与向内互换）。',
            ),
        },
        in_helicity_mode: {
            equation: () => (
                <span>
                    {'\u03a6'}(<var class="cf-math-base">{'\u03c6'}</var>) ={' '}
                    <var class="cf-math-base">{'\u03c6'}</var> + <MathSym symbol="gamma_h" />,{'  '}
                    {'\u2202'}
                    <MathSym symbol="E_tot" /> / {'\u2202'}
                    <MathSym symbol="gamma_h" /> = 0
                </span>
            ),
            meaning: biCopy(
                'Constrains or variationally optimizes azimuthal wall helicity \u03b3_h during finite-thickness skyrmion energy minimization.',
                '在有限厚度斯格明子能量极小化过程中锁定或自由变分优化方位螺旋角 \u03b3_h。',
            ),
            convention: biCopy(
                'N\u00e9el locks \u03b3_h \u2208 {0\u00b0, 180\u00b0}; Bloch locks \u03b3_h = \u00b190\u00b0 (required for pure dipolar D = 0 bubbles); Free \u03b3_h solves mixed D_ind + D_bulk canting.',
                'N\u00e9el 模式锁定 0\u00b0/180\u00b0；Bloch 模式锁定 \u00b190\u00b0（纯偶极 D = 0 磁泡必选以消除体磁荷）；自由模式自动求优混合手性角。',
            ),
        },
        in_winding_order: {
            equation: () => (
                <span>
                    {'\u0398'}(0) {'\u2212'} {'\u0398'}({'\u221e'}) = <var class="cf-math-base">k</var>
                    {'\u03c0'} (Skyrmion family) or {'\u03c0'}/2 (Meron)
                </span>
            ),
            meaning: biCopy(
                'Controls radial polar rotation from core to boundary (k\u00b7\u03c0 multi-ring target/skyrmionium vs \u03c0/2 half-skyrmion meron) and SO(3) bimeron rotation.',
                '设定由核心至远场的极角旋转阶数（k\u00b7\u03c0 斯格明子/斯格明子偶/靶状多环态，或 \u03c0/2 半整数麦纫）以及面内双麦纫 SO(3) 整体旋转。',
            ),
            convention: biCopy(
                'k = 1 gives |Q| = |m|; k = 2 (2\u03c0 skyrmionium) gives net Q = 0; Meron gives |Q| = |m|/2 = 0.5; Bimeron preserves exact Q_BL under 90\u00b0 spin rotation.',
                'k = 1 对应标准斯格明子，k = 2 对应净拓扑荷 Q = 0 的斯格明子偶，麦纫模式对应半整数拓扑荷 |Q| = 0.5，双麦纫保持 Q_BL 严格不变。',
            ),
        },
        in_ltem_tilt: {
            equation: () => (
                <span>
                    <MathSym symbol="C_eff" /> = ({'\u2202'}
                    <sub>x</sub>
                    <MathSym symbol="m_y" /> {'\u2212'} sec<sup>2</sup>
                    <MathSym symbol="beta" /> {'\u2202'}
                    <sub>y</sub>
                    <MathSym symbol="m_x" />) {'\u2212'} ({'\u2202'}
                    <sub>x</sub>
                    <MathSym symbol="m_z" />) tan <MathSym symbol="beta" />
                </span>
            ),
            meaning: biCopy(
                'Specimen stage tilt angle \u03b2 around the horizontal x-axis and objective lens defocus sign (\u00b1\u0394f) in Fresnel Lorentz TEM.',
                '洛伦兹透射电镜 (Fresnel L-TEM) 中样品台绕 x 轴的倾转角 \u03b2 以及物镜过焦/欠焦符号 (\u00b1\u0394f)。',
            ),
            convention: biCopy(
                'Pure N\u00e9el skyrmions have curl-free in-plane magnetization (\u0394I = 0 at \u03b2 = 0\u00b0) and require specimen tilt (\u00b115\u00b0 to \u00b130\u00b0) to reveal black-white crescent contrast; flipping \u03b2 or \u0394f inverts contrast.',
                '纯 N\u00e9el 斯格明子面内旋度为零，正入射 (\u03b2 = 0\u00b0) 下完全消光，必须倾转样品（常取 \u00b115\u00b0 至 \u00b130\u00b0）方可呈现黑白新月双极衬度；反转 \u03b2 或 \u0394f 均使明暗反转。',
            ),
        },
        in_fmr_geom: {
            equation: () => (
                <span>
                    OOP: <MathSym symbol="B_ext" /> {'\u2225'} <var class="cf-math-base">z</var>,{'  '}
                    IP: <MathSym symbol="B_ext" /> {'\u22a5'} <var class="cf-math-base">z</var>,{'  '}
                    3D: (<MathSym symbol="N_x" />, <MathSym symbol="N_y" />, <MathSym symbol="N_z" />)
                </span>
            ),
            meaning: biCopy(
                'Selects the collinear saturation field orientation and shape demagnetization geometry used to evaluate Kittel FMR active mode period and relaxation.',
                '选择用于评估主工作点进动周期、阻尼弛豫时间与自旋波刚度的共线饱和外场几何构型。',
            ),
            convention: biCopy(
                'OOP and IP KPIs always display side-by-side; selecting 3D Ellipsoid in Advanced mode incorporates full triaxial demagnetizing factors from Core.',
                '面外 (OOP) 与面内 (IP) 共振频率始终并列对照展示；高级模式下切换三轴椭球可计入三维棱柱完整退磁张量分量。',
            ),
        },
        in_n_surf: {
            equation: () => (
                <span>
                    <MathSym symbol="K_u,tot" /> = <MathSym symbol="K_v" /> +{' '}
                    <MathSym symbol="n_surf" /> <MathSym symbol="K_s" /> / <MathSym symbol="t" />
                </span>
            ),
            meaning: biCopy(
                'Count of symmetry-equivalent heavy-metal / ferromagnet interfaces contributing interfacial perpendicular anisotropy K_s.',
                '对薄膜总有效垂直各向异性贡献表面项 K_s 的等效重金属/铁磁界面数目。',
            ),
            convention: biCopy(
                'Set n = 1 for asymmetric trilayers (e.g., Pt/Co/AlOx or Pt/Co/MgO where K_s represents net stack sum) and n = 2 for identical symmetric interfaces (Pt/Co/Pt) per single-interface K_s.',
                '非对称异质结构（如 Pt/Co/AlOx，或文献已将上下界面合并为总 K_s）取 n = 1；按单界面 K_s 报道的对称夹层（如 Pt/Co/Pt）取 n = 2。',
            ),
        },
        in_atom_conv: {
            equation: () => (
                <span>
                    <var class="cf-math-base">H</var>
                    <sub>1/2</sub> = {'\u2212'}(1/2) {'\u2211'}
                    <sub>i{'\u2260'}j</sub> <MathSym symbol="J_ij" /> <MathSym symbol="S_i" />
                    {'\u00b7'}
                    <MathSym symbol="S_j" /> vs <var class="cf-math-base">H</var>
                    <sub>pair</sub> = {'\u2212'} {'\u2211'}
                    <sub>{'\u27e8'}ij{'\u27e9'}</sub> <MathSym symbol="J_ij" />{' '}
                    <MathSym symbol="S_i" />
                    {'\u00b7'}
                    <MathSym symbol="S_j" />
                </span>
            ),
            meaning: biCopy(
                'Selects 2D/3D Bravais crystal coordination geometry and reconciles factor-of-2 Heisenberg bond-summation conventions across DFT codes.',
                '选择二维/三维晶格配位几何，并严格对齐不同第一性原理软件与自旋哈密顿量文献之间相差 2 倍的键求和约定。',
            ),
            convention: biCopy(
                '1/2 \u2211_{i\u2260j} counts each bond once effectively (standard VASP/TB2J convention); omitting 1/2 while summing over both (i,j) and (j,i) doubles continuum A_ex and D.',
                '含 1/2 因子（或仅对唯一键对 <ij> 求和）为单计键标准约定；若无 1/2 因子且对有序对 (i,j) 与 (j,i) 双重求和，连续介质 A_ex 与 D 映射值将精确翻倍。',
            ),
        },
        in_sq_source: {
            equation: () => (
                <span>
                    <MathSym symbol="M_s" /> [<ChemUnit unit="A/m" />] {'\u2194'}{' '}
                    <var class="cf-math-base">{'\u03bc'}</var> [<ChemUnit unit="uB" />],{' '}
                    <var class="cf-math-base">{'\u03c3'}</var> [emu/g],{' '}
                    <var class="cf-math-base">m</var> [emu], <MathSym symbol="4piMs" /> [G]
                </span>
            ),
            meaning: biCopy(
                'Selects which experimental magnetometry observable was reported in the paper or measured by SQUID / VSM / FMR.',
                '指定实验原始数据或文献所报道的磁矩测量物理量类型（单原子玻尔磁子、比磁化 emu/g、总磁矩 emu 或高斯磁感应强度）。',
            ),
            convention: biCopy(
                'Unit-Cell mode converts \u03bc_B/atom or \u03bc_B/f.u. via V_uc; Mass-Density mode converts emu/g via \u03c1; Thin-Film mode normalizes total emu by A \u00b7 t.',
                '晶胞模式结合 V_uc 换算微观玻尔磁子，质量密度模式结合 \u03c1 换算粉末/单晶 emu/g，薄膜体积模式按面积与有效厚度归一化总磁矩 emu。',
            ),
        },
    });

export interface DerivedEquationCardProps {
    readonly infoId: DerivedInfoId;
    readonly statusDetail?: BilingualCopy | null;
    readonly onClose: () => void;
}

export function DerivedEquationCard(props: DerivedEquationCardProps): JSX.Element {
    const spec = DERIVED_QUANTITY_INFO[props.infoId];
    return (
        <div
            id={`cf-eq-card-${props.infoId}`}
            data-info-popover={props.infoId}
            role="region"
            aria-label={`Formula and convention note for ${props.infoId}`}
            class="cf-info-popover mt-2 rounded border border-border bg-surface px-3 py-2.5 text-xs space-y-2 min-w-0 text-left"
        >
            {props.statusDetail ? (
                <div class="rounded border border-dashed border-accent bg-background px-2.5 py-1.5 space-y-0.5">
                    <div class="cf-popover-heading text-accent">
                        <span class="lang-en" lang="en">
                            Current Domain Status
                        </span>
                        <span class="lang-zh" lang="zh-CN">
                            当前状态说明
                        </span>
                    </div>
                    <p class="m-0 cf-popover-body text-foreground">
                        <RichBiProse text={props.statusDetail} />
                    </p>
                </div>
            ) : null}

            <div class="space-y-0.5">
                <div class="flex items-center justify-between gap-2">
                    <span class="cf-popover-heading text-foreground">
                        <span class="lang-en" lang="en">
                            Mathematical Definition
                        </span>
                        <span class="lang-zh" lang="zh-CN">
                            数学定义
                        </span>
                    </span>
                    <button
                        type="button"
                        onClick={props.onClose}
                        aria-label="Close parameter explanation"
                        class="cf-btn shrink-0 border border-border rounded bg-background px-1.5 py-0 text-[11px] text-text-muted hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent cursor-pointer"
                    >
                        {'\u00d7'}
                    </button>
                </div>
                <div class="cf-popover-eq text-foreground break-words">{spec.equation()}</div>
            </div>

            <div class="space-y-0.5">
                <div class="cf-popover-heading text-foreground">
                    <span class="lang-en" lang="en">
                        Physical Meaning
                    </span>
                    <span class="lang-zh" lang="zh-CN">
                        物理意义
                    </span>
                </div>
                <p class="m-0 cf-popover-body text-foreground">
                    <RichBiProse text={spec.meaning} />
                </p>
            </div>

            <div class="space-y-0.5">
                <div class="cf-popover-heading text-foreground">
                    <span class="lang-en" lang="en">
                        Conventions &amp; Notes
                    </span>
                    <span class="lang-zh" lang="zh-CN">
                        物理约定
                    </span>
                </div>
                <p class="m-0 cf-popover-body text-foreground">
                    <RichBiProse text={spec.convention} />
                </p>
            </div>
        </div>
    );
}
