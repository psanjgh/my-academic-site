/**
 * Lightweight Curated Featured Subset of the Citation-Backed Materials Explorer Catalog
 * (`src/utils/micromag/materialsExplorerFeatured.ts`).
 *
 * Contains the 6 complete, ready-to-use `'featured'` presets (where all 5 core solver
 * parameters `{ M_s, A_ex, K_u1, D, alpha }` and a verified 7-smooth `recommendedMesh`
 * are present), the 6 `MaterialsExplorerRegimeGroup` summaries, and a zero-overhead
 * featured preset patch builder so opening the Materials Explorer modal or applying a
 * Featured preset renders instantaneously without eagerly fetching the full 33-preset
 * catalog and partial-evaluator chunk. Sparse/partial experimental datasets remain
 * available in the Full Literature Catalog (`materialsExplorer.ts`).
 *
 * Split B compliant: imports zero heavy solver kernels (type-only imports from
 * `./types.ts` and `./materialsExplorer.ts`).
 */

import { normalizeZero, type GammaConfig } from './types.ts';
import type {
    BilingualText,
    MaterialsExplorerPreset,
    MaterialsExplorerPresetId,
    MaterialsExplorerRegimeGroup,
    MaterialsExplorerRegimeId,
    ParameterProvenance,
    PartialPresetCalculatorPatch,
    PartialPresetFieldKey,
    PartialPresetMixedStateNotice,
    PartialPresetPatchOptions,
    PartialPresetPatchResult,
    PartialPresetSolverFieldKey,
} from './materialsExplorer.ts';

function deepFreezeFeatured<T>(value: T, seen: WeakSet<object> = new WeakSet()): T {
    if (value !== null && typeof value === 'object') {
        if (seen.has(value)) {
            return value;
        }
        seen.add(value);
        Object.freeze(value);
        for (const key of Reflect.ownKeys(value)) {
            const prop = (value as Record<PropertyKey, unknown>)[key];
            if (prop !== null && typeof prop === 'object') {
                deepFreezeFeatured(prop, seen);
            }
        }
    }
    return value;
}

function isPlainObjectFeatured(x: unknown): boolean {
    if (x === null || typeof x !== 'object' || Array.isArray(x)) {
        return false;
    }
    const proto = Object.getPrototypeOf(x);
    return proto === Object.prototype || proto === null;
}

function bi(en: string, zh: string): BilingualText {
    return { en, zh };
}

export const TOTAL_MATERIALS_EXPLORER_PRESET_COUNT = 33;

export type FeaturedMaterialsExplorerPresetId =
    | 'permalloy-300k-mumag-sp4'
    | 'pt-co-300k-sampaio-2013'
    | 'fe3gate2-300k-huang-2026-synapse-sim'
    | 'fe3gate2-300k-lee-2025-neel-sim'
    | 'fe3gate2-2k-mei-2026-sim'
    | 'fe3gete2-low-t-garland-2025-stepped-sim';

export const UNMEASURED_KS: ParameterProvenance = deepFreezeFeatured({
    source: 'unmeasured',
    caveat: bi(
        'No explicit numerical surface anisotropy constant K_s [J/m^2] is reported in the primary source.',
        '原始文献未给出显式的表面各向异性常数 K_s [J/m^2] 数值。',
    ),
});

export const UNMEASURED_DS: ParameterProvenance = deepFreezeFeatured({
    source: 'unmeasured',
    caveat: bi(
        'Thickness-normalized interfacial DMI constant D_s [J/m] is not separately reported.',
        '文献未单独列出厚度归一化的界面 DMI 常数 D_s [J/m]。',
    ),
});

export const FEATURED_MATERIALS_EXPLORER_PRESET_IDS: readonly FeaturedMaterialsExplorerPresetId[] =
    Object.freeze([
        'permalloy-300k-mumag-sp4',
        'pt-co-300k-sampaio-2013',
        'fe3gate2-300k-huang-2026-synapse-sim',
        'fe3gate2-300k-lee-2025-neel-sim',
        'fe3gate2-2k-mei-2026-sim',
        'fe3gete2-low-t-garland-2025-stepped-sim',
    ]);

export const FEATURED_MATERIALS_EXPLORER_PRESETS: Readonly<
    Record<FeaturedMaterialsExplorerPresetId, MaterialsExplorerPreset>
> = {
    'permalloy-300k-mumag-sp4': {
        id: 'permalloy-300k-mumag-sp4',
        regimeId: 'permalloy-300k',
        materialSystem: 'Permalloy',
        tier: 'featured',
        name: bi(
            'Permalloy 300 K (NIST muMAG Standard Problem #4 Benchmark)',
            '坡莫合金 300 K（NIST muMAG 标准问题 #4 基准）',
        ),
        formula: 'Ni80Fe20',
        sampleForm: bi(
            '500 x 125 x 3 nm thin-film rectangle',
            '500 x 125 x 3 nm 矩形薄膜单元',
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Eicke & McMichael (2000), NIST muMAG SP#4',
            journalReference: 'NIST CTCMS muMAG Standard Problem #4 specification (2000)',
            doi: null,
            canonicalUrl: 'https://www.ctcms.nist.gov/~rdm/std4/spec4.html',
            sourceLocator: 'muMAG Standard Problem #4 specification pp. 1-2',
        },
        description: bi(
            'Community solver-validation benchmark modeling a soft in-plane Permalloy thin film with nominal room-temperature constants (M_s = 800 kA/m, A_ex = 13 pJ/m, K_u1 = 0, D = 0, alpha = 0.02) in an athermal deterministic LLG switching test.',
            '微磁学求解器通用验证基准：采用名义室温软磁坡莫合金常数（M_s = 800 kA/m, A_ex = 13 pJ/m, K_u1 = 0, D = 0, alpha = 0.02）的无热涨落确定性 LLG 翻转标准问题。',
        ),
        params: {
            M_s: 800000,
            A_ex: 1.3e-11,
            K_u1: 0,
            K_s: null,
            D: 0,
            D_type: 'none',
            D_sign_convention: 'none',
            D_s: null,
            alpha: 0.02,
            g_factor: 2.000725,
            thickness_m: 3.0e-9,
            temperature_K: null,
        },
        provenance: {
            M_s: {
                source: 'literature-benchmark',
                method: bi(
                    'Rounded Permalloy benchmark specification (800 emu/cm^3 = 8.0e5 A/m).',
                    'muMAG 标准问题约定的整数化坡莫合金饱和磁化强度（800 emu/cm^3 = 8.0e5 A/m）。',
                ),
            },
            A_ex: {
                source: 'literature-benchmark',
                method: bi(
                    'Rounded Permalloy benchmark specification (1.3e-6 erg/cm = 1.3e-11 J/m).',
                    'muMAG 标准问题约定的坡莫合金交换刚度（1.3e-6 erg/cm = 1.3e-11 J/m）。',
                ),
            },
            K_u1: {
                source: 'literature-benchmark',
                method: bi(
                    'Benchmark-defined zero magnetocrystalline anisotropy (K_u1 = 0 J/m^3).',
                    '标准问题规范显式设定磁晶各向异性为零（K_u1 = 0 J/m^3）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'literature-benchmark',
                method: bi(
                    "Benchmark-defined zero DMI (D = 0 J/m^2, D_type = 'none') in the achiral SP#4 Hamiltonian.",
                    "无手性 SP#4 哈密顿量规范显式定义零 DMI（D = 0 J/m^2, D_type = 'none'）。",
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'literature-benchmark',
                method: bi(
                    'Deterministic relaxation benchmark damping value (alpha = 0.02).',
                    '确定性弛豫与翻转基准设定的阻尼系数（alpha = 0.02）。',
                ),
            },
            g_factor: {
                source: 'derived-conversion',
                method: bi(
                    'Converted directly from the SP#4 specification Gilbert gyromagnetic ratio gamma_0 = 2.211e5 m/(A*s) using mu_0 and mu_B/hbar.',
                    '由 SP#4 规范给定的 Gilbert 旋磁比 gamma_0 = 2.211e5 m/(A*s) 结合 mu_0 与 mu_B/hbar 直接换算。',
                ),
            },
        },
        caveats: [
            {
                kind: 'regime-temperature-gap',
                summary: bi(
                    'SP#4 is an athermal deterministic LLG benchmark without stochastic thermal noise; constants represent rounded nominal 300 K Permalloy values rather than a single measured specimen.',
                    'SP#4 为不含随机热场的无热确定性 LLG 基准，其参数代表整数化的名义 300 K 坡莫合金常数，而非单一样品实测值。',
                ),
            },
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'Measured 300 K sputtered Ni80Fe20 films typically exhibit lower damping (alpha ~ 0.007 to 0.008), higher spectroscopic g (~2.1), and ~10% lower M_s and A_ex than SP#4.',
                    '室温实测溅射 Ni80Fe20 薄膜通常具有更低的阻尼（alpha ~ 0.007 至 0.008）、更高的光谱 g 因子（~2.1），以及比 SP#4 低约 10% 的 M_s 与 A_ex。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 256,
            Ny: 64,
            Nz: 2,
            dx: 1.953125e-9,
            dy: 1.953125e-9,
            dz: 1.5e-9,
            provenance: 'calculator-recommended',
            rationale: bi(
                'Calculator-recommended 7-smooth grid preserving the exact 500 x 125 x 3 nm SP#4 prism with 1.95 nm lateral cells (< 0.35 * l_ex where l_ex = 5.686 nm; refines the 128 x 32 x 1 3.91 nm grid used in MuMax3 Sec. V.D).',
                '计算器推荐的 7-smooth 网格：严格保持 500 x 125 x 3 nm SP#4 几何尺寸，横向单元 1.95 nm（< 0.35 * l_ex，l_ex = 5.686 nm；较 MuMax3 文献第 V.D 节的 128 x 32 x 1、3.91 nm 网格进一步加密）。',
            ),
        },
    },

    'pt-co-300k-sampaio-2013': {
        id: 'pt-co-300k-sampaio-2013',
        regimeId: 'pt-co-300k',
        materialSystem: 'Pt/Co',
        tier: 'featured',
        name: bi(
            'Pt/Co/AlOx Skyrmion Benchmark (Sampaio et al. 2013 Simulation Constants)',
            'Pt/Co/AlOx 斯格明子模拟基准（Sampaio 等 2013 模拟参数集）',
        ),
        formula: 'Pt/Co/AlOx',
        sampleForm: bi(
            'Asymmetric Pt/Co(0.4 nm)/AlOx nanodisk (80 nm diameter)',
            '非对称 Pt/Co(0.4 nm)/AlOx 纳米圆盘（直径 80 nm）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'primary-literature-audit',
        citation: {
            shortCitation: 'Sampaio et al. (2013)',
            journalReference: 'Nature Nanotechnology 8, 839-844 (2013)',
            doi: '10.1038/nnano.2013.210',
            canonicalUrl: 'https://doi.org/10.1038/nnano.2013.210',
            sourceLocator: 'Main pp. 839-840; Methods p. 843',
        },
        description: bi(
            'Standard ultrathin chiral-PMA simulation benchmark for isolated skyrmion nucleation and current-driven motion in asymmetric Pt/Co(0.4 nm)/AlOx nanostructures, pairing 300 K film constants with 0 K deterministic dynamics.',
            '非对称超薄膜 Pt/Co(0.4 nm)/AlOx 纳米结构中孤立斯格明子形核与电流驱动运动的经典手性 PMA 模拟基准（采用 300 K 薄膜常数开展 0 K 确定性动力学模拟）。',
        ),
        params: {
            M_s: 580000,
            A_ex: 1.5e-11,
            K_u1: 800000,
            K_s: null,
            D: 0.004,
            D_type: 'interfacial',
            D_sign_convention: 'signed-chirality',
            D_s: null,
            alpha: 0.3,
            g_factor: null,
            thickness_m: 0.4e-9,
            temperature_K: 0,
        },
        provenance: {
            M_s: {
                source: 'experiment',
                method: bi(
                    'SQUID magnetometry on sputtered Pt/Co(0.4 nm)/AlOx film (580 kA/m).',
                    '溅射 Pt/Co(0.4 nm)/AlOx 薄膜的 SQUID 磁测量值（580 kA/m）。',
                ),
            },
            A_ex: {
                source: 'secondary-citation',
                method: bi(
                    'Rounded value adopted from symmetric Pt/Co(0.5 to 0.8 nm)/Pt Curie-temperature estimates.',
                    '引自对称 Pt/Co(0.5 至 0.8 nm)/Pt 薄膜基于居里温度估算的交换刚度代表值。',
                ),
                upstreamCitation:
                    'Metaxas et al., Phys. Rev. Lett. 99, 217208 (2007) [DOI: 10.1103/PhysRevLett.99.217208]',
            },
            K_u1: {
                source: 'secondary-citation',
                method: bi(
                    'Total uniaxial perpendicular anisotropy K_u1 = 0.8 MJ/m^3 giving K_eff = 0.5886 MJ/m^3 (rounded to 0.6 MJ/m^3 in Methods).',
                    '总单轴垂直各向异性 K_u1 = 0.8 MJ/m^3，对应 K_eff = 0.5886 MJ/m^3（原文 Methods 四舍五入记为 0.6 MJ/m^3）。',
                ),
                upstreamCitation:
                    'Metaxas et al., Phys. Rev. Lett. 99, 217208 (2007) [DOI: 10.1103/PhysRevLett.99.217208]',
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'literature-benchmark',
                method: bi(
                    'Central interfacial DMI benchmark value (4 mJ/m^2, favoring outward Neel skyrmions for -z core in MuMax3 convention) within a 0 to 9 mJ/m^2 sweep; track motion runs use 3 mJ/m^2.',
                    '0 至 9 mJ/m^2 相图扫描中的界面 DMI 中心基准值（4 mJ/m^2，对应 MuMax3 约定下 -z 核外向 Neel 斯格明子）；跑道电流驱动模拟使用 3 mJ/m^2。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'secondary-citation',
                method: bi(
                    'Adopted from 300 K precessional domain-wall mobility fits on symmetric Pt/Co/Pt.',
                    '转引自对称 Pt/Co/Pt 薄膜在 300 K 下的进动畴壁迁移率拟合结果。',
                ),
                upstreamCitation:
                    'Metaxas et al., Phys. Rev. Lett. 99, 217208 (2007) [DOI: 10.1103/PhysRevLett.99.217208]',
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Lande g-factor is not specified separately from solver default gyromagnetic ratio.',
                    '未单独指定朗德 g 因子（使用微磁求解器默认旋磁比）。',
                ),
            },
        },
        caveats: [
            {
                kind: 'secondary-citation-chain',
                summary: bi(
                    'A_ex (15 pJ/m), K_u1 (0.8 MJ/m^3), and alpha (0.3) trace to Metaxas et al. (2007), where A_ex was estimated from T_C via a 2D thin-film model rather than spin-wave dispersion.',
                    'A_ex (15 pJ/m)、K_u1 (0.8 MJ/m^3) 与 alpha (0.3) 转引自 Metaxas 等 (2007)，其中 A_ex 系由居里温度 T_C 结合二维薄膜模型估算而非自旋波色散测量。',
                ),
            },
            {
                kind: 'cross-stack-or-temperature-mixing',
                summary: bi(
                    'Pairs SQUID M_s from 0.4 nm asymmetric Pt/Co/AlOx with 300 K constants from 0.5 to 0.8 nm symmetric Pt/Co/Pt inside 0 K OOMMF simulations; interfacial K_u1 and D scale ~1/t and require rescaling at other Co thicknesses.',
                    '将 0.4 nm 非对称 Pt/Co/AlOx 的 SQUID M_s 与 0.5 至 0.8 nm 对称 Pt/Co/Pt 的 300 K 参数结合用于 0 K 确定性 OOMMF 模拟；界面主导的 K_u1 与 D 随厚度近似按 1/t 标度，迁移至其他 Co 厚度时须重新标度。',
                ),
            },
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'At D = 4 mJ/m^2, kappa = |D| / D_c = 1.057 exceeds the infinite-film spiral threshold (D_c = 3.783 mJ/m^2), relying on 80 nm nanodisk edge confinement to stabilize an isolated skyrmion; use D = 3 mJ/m^2 (kappa = 0.793) for extended-film metastable skyrmions.',
                    '在 D = 4 mJ/m^2 时，kappa = |D| / D_c = 1.057 略高于无限大薄膜螺旋阈值（D_c = 3.783 mJ/m^2），孤立斯格明子依赖 80 nm 圆盘边界限制稳定；无限延展薄膜中的亚稳孤立斯格明子对应文中的 D = 3 mJ/m^2（kappa = 0.793）。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 64,
            Ny: 64,
            Nz: 1,
            dx: 1.25e-9,
            dy: 1.25e-9,
            dz: 0.4e-9,
            provenance: 'calculator-recommended',
            rationale: bi(
                'Calculator-recommended 7-smooth 80 x 80 x 0.4 nm nanodisk bounding grid with 1.25 nm lateral cells (< 0.25 * Delta_eff where Delta_eff = 5.048 nm, cell aspect ratio 3.125 <= 4).',
                '计算器推荐的 7-smooth 80 x 80 x 0.4 nm 纳米圆盘外接网格：横向单元尺寸 1.25 nm（< 0.25 * Delta_eff，其中 Delta_eff = 5.048 nm，单元长宽比 3.125 <= 4）。',
            ),
        },
    },

    'fe3gate2-300k-huang-2026-synapse-sim': {
        id: 'fe3gate2-300k-huang-2026-synapse-sim',
        regimeId: 'fe3gate2-300k',
        materialSystem: 'Fe3GaTe2',
        tier: 'featured',
        name: bi(
            'Pt/Fe3GaTe2 300 K Skyrmionic Synapse (Huang et al. 2026 MuMax3 Model)',
            'Pt/Fe3GaTe2 300 K 斯格明子人工突触（Huang 等 2026 MuMax3 模拟）',
        ),
        formula: 'Pt/Fe3GaTe2',
        sampleForm: bi(
            '60 nm Pt/Fe3GaTe2 continuum slab modeling 42 to 82 nm exfoliated Hall-bar devices',
            '模拟 42 至 82 nm 机械剥离霍尔器件的 60 nm Pt/Fe3GaTe2 连续介质平板',
        ),
        isBulkCrystal: false,
        sourceDataset: 'fe3gate2-project-audit',
        citation: {
            shortCitation: 'Huang et al. (2026)',
            journalReference: 'Advanced Materials 38(49), e20288 (2026)',
            doi: '10.1002/adma.202520288',
            canonicalUrl: 'https://doi.org/10.1002/adma.202520288',
            sourceLocator: 'Main pp. 4-5, 8-9 (Methods: Micromagnetic Simulation)',
        },
        description: bi(
            'Complete published MuMax3 parameter and mesh specification (1200 x 1200 x 60 nm^3 slab, 4 nm cubic cells, alpha = 0.02) modeling collective current-driven skyrmion-to-stripe transformation in room-temperature Pt/Fe3GaTe2 artificial synapses.',
            '室温 Pt/Fe3GaTe2 斯格明子人工突触的完整已发表 MuMax3 参数与网格规范（1200 x 1200 x 60 nm^3 平板，4 nm 立方网格，alpha = 0.02），重现电流脉冲驱动的斯格明子晶格向迷宫条纹畴集体相变。',
        ),
        params: {
            M_s: 376000,
            A_ex: 7.5e-12,
            K_u1: 200000,
            K_s: null,
            D: 0.00107,
            D_type: 'interfacial',
            D_sign_convention: 'signed-chirality',
            D_s: null,
            alpha: 0.02,
            g_factor: null,
            thickness_m: 60e-9,
            temperature_K: 300,
        },
        provenance: {
            M_s: {
                source: 'secondary-citation',
                method: bi(
                    'Reference saturation magnetization (3.76e5 A/m) printed in published simulation Methods (initialized at 4 K field cooling and Callen-Callen scaled during 300 K current-pulse dynamics).',
                    '已发表论文模拟方法给出的基准饱和磁化强度（3.76e5 A/m；用于 4 K 场冷初始化，并在 300 K 电流脉冲动力学中按 Callen-Callen 幂律热软化标度）。',
                ),
            },
            A_ex: {
                source: 'secondary-citation',
                method: bi(
                    'Continuum exchange stiffness (7.5 pJ/m) printed in published simulation Methods.',
                    '已发表论文模拟方法给出的连续介质交换刚度（7.5 pJ/m）。',
                ),
                caveat: bi(
                    'Exceeds C. Zhang et al. (2024) indirect domain-width estimate (0.70 pJ/m) by 10.7x.',
                    '较 C. Zhang 等 (2024) 基于条纹畴宽的间接估算值（0.70 pJ/m）高 10.7 倍。',
                ),
            },
            K_u1: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Effective uniaxial anisotropy (0.20 MJ/m^3) printed in published simulation Methods to stabilize field-cooled skyrmion lattices near the stripe crossover (kappa = 0.92).',
                    '已发表论文模拟方法采用的有效单轴各向异性（0.20 MJ/m^3），用于在条纹畴相变边界附近（kappa = 0.92）稳定场冷斯格明子晶格。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'secondary-citation',
                method: bi(
                    'Interfacial-symmetry DMI (1.07 mJ/m^2, positive MuMax3 Dind favoring outward Neel walls) adopted in Pt/Fe3GaTe2 continuum modeling.',
                    'Pt/Fe3GaTe2 连续介质模拟采用的界面对称性 DMI（1.07 mJ/m^2，MuMax3 正号 Dind 对应 -z 核外向 Neel 畴壁）。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'assumed',
                method: bi(
                    'Gilbert damping alpha = 0.02 specified in published Methods for 300 K spin-torque switching dynamics.',
                    '已发表论文方法指定的 300 K 自旋矩动力学 Gilbert 阻尼因子（alpha = 0.02）。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Lande g-factor is not specified separately from MuMax3 built-in GammaLL.',
                    '未单独指定朗德 g 因子（采用 MuMax3 默认旋磁比 GammaLL）。',
                ),
            },
        },
        caveats: [
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'Published Methods print the reference constants (M_s = 376 kA/m, A_ex = 7.5 pJ/m, K_u1 = 0.20 MJ/m^3, D = 1.07 mJ/m^2) and state that 4 K field-cooling initialization scales A_ex ~ M_s^2 and K_u1 ~ M_s^3 to 300 K without printing the reduced ratio m in the article; the printed baseline constants are preserved here.',
                    '已发表论文 Methods 印出基准常数（M_s = 376 kA/m, A_ex = 7.5 pJ/m, K_u1 = 0.20 MJ/m^3, D = 1.07 mJ/m^2）并说明由 4 K 场冷初始化按 A_ex ~ M_s^2、K_u1 ~ M_s^3 标度至 300 K，但正文未印出约化磁化比 m；此处严格保留已发表基准值。',
                ),
            },
            {
                kind: 'secondary-citation-chain',
                summary: bi(
                    'Simulation K_u1 (0.20 MJ/m^3) is 3.95x below Lee et al. (2025) 300 K bulk magnetometry (0.79 MJ/m^3), while simulation A_ex (7.5 pJ/m) is 10.7x higher than C. Zhang et al. (2024) indirect domain-width estimate (0.70 pJ/m).',
                    '模拟 K_u1 (0.20 MJ/m^3) 比 Lee 等 (2025) 的 300 K 体相实测值 (0.79 MJ/m^3) 低 3.95 倍，而模拟 A_ex (7.5 pJ/m) 比 C. Zhang 等 (2024) 的畴宽间接估算值 (0.70 pJ/m) 高 10.7 倍。',
                ),
            },
            {
                kind: 'multi-sublattice-approximation',
                summary: bi(
                    'Couples interfacial SOT (theta_SH = 0.22, eta_FL = 0.08) and bulk Zhang-Li STT (Pol = 0.415) in a single-sublattice ferromagnetic continuum model.',
                    '在单亚晶格铁磁连续介质近似下耦合界面自旋轨道矩（theta_SH = 0.22, eta_FL = 0.08）与体相 Zhang-Li 自旋转移矩（Pol = 0.415）。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 300,
            Ny: 300,
            Nz: 15,
            dx: 4.0e-9,
            dy: 4.0e-9,
            dz: 4.0e-9,
            provenance: 'paper-reported',
            rationale: bi(
                'Verbatim paper-reported 7-smooth 1200 x 1200 x 60 nm^3 grid (300 x 300 x 15 cells, 4 x 4 x 4 nm^3) with max(dx,dy,dz)/Delta_eff = 0.487 < 0.50 (Delta_eff = 8.214 nm, l_ex = 9.189 nm); refine lateral cells to <= 2.5 nm if < 20 deg neighbor spin angle is desired on unscaled constants.',
                '原论文一字不差报道的 7-smooth 1200 x 1200 x 60 nm^3 网格（300 x 300 x 15 单元，4 x 4 x 4 nm^3），满足 max(dx,dy,dz)/Delta_eff = 0.487 < 0.50（Delta_eff = 8.214 nm, l_ex = 9.189 nm）；若在未热软化常数下要求相邻自旋夹角 < 20 deg，可将横向网格加密至 <= 2.5 nm。',
            ),
        },
    },

    'fe3gate2-300k-lee-2025-neel-sim': {
        id: 'fe3gate2-300k-lee-2025-neel-sim',
        regimeId: 'fe3gate2-300k',
        materialSystem: 'Fe3GaTe2',
        tier: 'featured',
        name: bi(
            'Fe3GaTe2 300 K Neel-Skyrmion Model (Lee et al. 2025 MuMax3 Parametrization)',
            'Fe3GaTe2 300 K Neel 斯格明子模型（Lee 等 2025 MuMax3 参数化）',
        ),
        formula: 'Fe3GaTe2',
        sampleForm: bi(
            '75 nm continuum ferromagnetic slab (author simulation setup modeling 45 to 60 nm L-TEM flakes)',
            '75 nm 连续铁磁平板（模拟 45 至 60 nm L-TEM 实验薄片的作者原始模拟构型）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'fe3gate2-project-audit',
        citation: {
            shortCitation: 'Lee et al. (2025)',
            journalReference: 'ACS Nano 19, 28702-28718 (2025)',
            doi: '10.1021/acsnano.5c08312',
            canonicalUrl: 'https://doi.org/10.1021/acsnano.5c08312',
            sourceLocator: 'Main pp. 4, 9, 13; Supporting Information pp. 13-14, 22',
        },
        description: bi(
            'Room-temperature MuMax3 parameter set reproducing tilt-dependent Lorentz-TEM Neel-skyrmion contrast in locally inversion-broken Fe3GaTe2 using measured 300 K bulk M_s paired with reduced effective K_u1, with 75 nm slab geometry supplemented from the author simulation setup.',
            '采用实测 300 K 体相 M_s 与折减有效 K_u1 重现局域反演破缺 Fe3GaTe2 变倾角洛伦兹电镜 Neel 斯格明子衬度的室温 MuMax3 参数集（75 nm 平板几何补充自作者原始模拟配置）。',
        ),
        params: {
            M_s: 295000,
            A_ex: 7.5e-12,
            K_u1: 300000,
            K_s: null,
            D: 0.00107,
            D_type: 'interfacial',
            D_sign_convention: 'signed-chirality',
            D_s: null,
            alpha: 0.2,
            g_factor: null,
            thickness_m: 75e-9,
            temperature_K: 300,
        },
        thicknessProvenance: 'author-thesis-setup',
        provenance: {
            M_s: {
                source: 'experiment',
                method: bi(
                    '300 K SQUID magnetometry on CVT Fe2.99GaTe2 single crystal (2.95e5 A/m; companion Bloch-hybrid control simulation raises M_s to 4.8e5 A/m).',
                    'CVT Fe2.99GaTe2 单晶 300 K SQUID 实测值（2.95e5 A/m；同文 Bloch 混合型对照模拟将 M_s 提高至 4.8e5 A/m）。',
                ),
            },
            A_ex: {
                source: 'secondary-citation',
                method: bi(
                    'Literature continuum exchange stiffness (7.5 pJ/m) adopted for 300 K MuMax3 modeling because Lee et al. (2025) did not measure A_ex.',
                    'Lee 等 (2025) 未实验测量 A_ex，300 K MuMax3 建模采用文献连续交换刚度（7.5 pJ/m）。',
                ),
                caveat: bi(
                    'This simulation value (7.5 pJ/m) is 10.7x higher than C. Zhang et al. (2024) indirect domain-width estimate (0.70 pJ/m).',
                    '该模拟采用的 A_ex (7.5 pJ/m) 比 C. Zhang 等 (2024) 的条纹畴宽间接估算值 (0.70 pJ/m) 高 10.7 倍。',
                ),
            },
            K_u1: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Reduced effective anisotropy (0.30 MJ/m^3 printed in published article; 2.63x below the 0.79 MJ/m^3 300 K bulk crystal measurement in the same paper).',
                    '已发表论文印出的折减有效各向异性（0.30 MJ/m^3；比同篇论文 300 K 体单晶实测值 0.79 MJ/m^3 低 2.63 倍）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Interfacial-symmetry DMI (1.07 mJ/m^2, positive MuMax3 Dind) representing local Fe2 vertical displacements (0.16 to 0.17 A) inside globally centrosymmetric P63/mmc crystals.',
                    '表征宏观 P63/mmc 晶体内部局域 Fe2 垂直偏心位移（0.16 至 0.17 A）的界面对称性 DMI（1.07 mJ/m^2，MuMax3 正号 Dind）。',
                ),
            },
            D_s: {
                source: 'unmeasured',
                caveat: bi(
                    'DMI arises from local intralayer sublattice inversion breaking rather than a single heavy-metal interface.',
                    '该 DMI 源于层内亚晶格局域反演破缺，而非单一重金属界面 D_s。',
                ),
            },
            alpha: {
                source: 'assumed',
                method: bi(
                    'Phenomenological relaxation damping (alpha = 0.2) under 80 mT out-of-plane bias field.',
                    '80 mT 面外偏置场下用于平衡态弛豫的唯象阻尼因子（alpha = 0.2）。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Lande g-factor is not specified separately from MuMax3 built-in GammaLL.',
                    '未单独指定朗德 g 因子（采用 MuMax3 默认 GammaLL）。',
                ),
            },
        },
        caveats: [
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    "Within Lee et al. (2025), measured 300 K bulk K_u1 (0.79 MJ/m^3) is 2.63x larger than simulation K_u1 (0.30 MJ/m^3); separately, the adopted simulation A_ex (7.5 pJ/m, not measured in Lee 2025) is 10.7x larger than C. Zhang et al. (2024)'s indirect estimate (0.70 pJ/m).",
                    '在 Lee 等 (2025) 内部，300 K 体单晶实测 K_u1 (0.79 MJ/m^3) 为模拟值 (0.30 MJ/m^3) 的 2.63 倍；此外，Lee 等未测量 A_ex，其模拟采用的 A_ex (7.5 pJ/m) 为 C. Zhang 等 (2024) 间接估算值 (0.70 pJ/m) 的 10.7 倍。',
                ),
            },
            {
                kind: 'author-simulation-setup-supplement',
                summary: bi(
                    'The published ACS Nano article omitted grid dimensions, cell size, and simulated slab thickness (experimental L-TEM flakes span 45 to 60 nm); thickness_m = 75 nm comes from the author original MuMax3 setup (1500 x 1500 x 75 nm^3 on a 300 x 300 x 15 grid with 5 nm cubic cells and in-plane PBC).',
                    '已发表 ACS Nano 正文及补充材料未印出网格尺寸、单元大小与模拟平板厚度（实验 L-TEM 薄片厚度为 45 至 60 nm）；此处 thickness_m = 75 nm 补充自作者原始 MuMax3 模拟配置（1500 x 1500 x 75 nm^3，300 x 300 x 15 网格，5 nm 立方单元，面内周期边界）。',
                ),
            },
            {
                kind: 'multi-sublattice-approximation',
                summary: bi(
                    'Models room-temperature skyrmions with a single-sublattice ferromagnetic continuum near the ~290 K ferromagnetic-to-ferrimagnetic crossover identified in the same study.',
                    '在同文揭示的 ~290 K 铁磁至亚铁磁相变温区附近，采用单亚晶格铁磁连续介质近似描述室温斯格明子。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 256,
            Ny: 256,
            Nz: 50,
            dx: 1.5e-9,
            dy: 1.5e-9,
            dz: 1.5e-9,
            provenance: 'calculator-recommended',
            rationale: bi(
                'Calculator-recommended 7-smooth 384 x 384 x 75 nm^3 sub-window preserving the 75 nm author-setup slab thickness while refining the original 5 nm cubic cell (5.0 / Delta_eff = 0.904) to 1.5 nm (< 0.28 * Delta_eff where Delta_eff = 5.529 nm).',
                '计算器推荐的 7-smooth 384 x 384 x 75 nm^3 子窗口网格：保持作者原始配置中的 75 nm 平板厚度，并将原始 5 nm 立方单元（5.0 / Delta_eff = 0.904）加密至 1.5 nm（< 0.28 * Delta_eff，其中 Delta_eff = 5.529 nm）。',
            ),
        },
    },

    'fe3gate2-2k-mei-2026-sim': {
        id: 'fe3gate2-2k-mei-2026-sim',
        regimeId: 'fe3gate2-2k',
        materialSystem: 'Fe3GaTe2',
        tier: 'featured',
        name: bi(
            'Fe3GaTe2 2 K Exfoliated Flake Coercivity (Mei et al. 2026 MuMax3 Model)',
            'Fe3GaTe2 2 K 机械剥离薄片巨矫顽力（Mei 等 2026 MuMax3 模拟）',
        ),
        formula: 'Fe3GaTe2',
        sampleForm: bi(
            'hBN-encapsulated exfoliated Fe3GaTe2 flake model (swept <= 256 nm)',
            'hBN 封装机械剥离 Fe3GaTe2 薄片连续模型（厚度扫描 <= 256 nm）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'fe3gate2-project-audit',
        citation: {
            shortCitation: 'Mei et al. (2026)',
            journalReference: 'Advanced Electronic Materials 12(15), e70493 (2026)',
            doi: '10.1002/aelm.70493',
            canonicalUrl: 'https://doi.org/10.1002/aelm.70493',
            sourceLocator: 'Main pp. 6-10; Supporting Information p. 5',
        },
        description: bi(
            'Complete 2 K ferromagnetic continuum MuMax3 parameter set reproducing ~7.5 T hard-axis saturation, Stoner-Wohlfarth coherent reversal, and defect-nucleated Brown-paradox coercivity across <= 256 nm Fe3GaTe2 flakes (Q = 13.82, kappa = 0.21).',
            '2 K 下完整的铁磁连续介质 MuMax3 参数集，重现 <= 256 nm Fe3GaTe2 剥离薄片的 ~7.5 T 难轴饱和场、Stoner-Wohlfarth 相干转动蝴蝶回线及软缺陷形核导致的 Brown 佯谬矫顽力演化（Q = 13.82, kappa = 0.21）。',
        ),
        params: {
            M_s: 446600,
            A_ex: 1.0e-11,
            K_u1: 1732000,
            K_s: null,
            D: 0.00107,
            D_type: 'interfacial',
            D_sign_convention: 'signed-chirality',
            D_s: null,
            alpha: 0.1,
            g_factor: null,
            thickness_m: null,
            temperature_K: 2,
        },
        provenance: {
            M_s: {
                source: 'secondary-citation',
                method: bi(
                    '2 K bulk saturation magnetization (4.466e5 A/m) adopted for exfoliated flakes whose sub-100 nm volume precludes direct SQUID moment normalization.',
                    '采用 2 K 体单晶饱和磁化强度（4.466e5 A/m），因亚 100 nm 剥离薄片体积过小无法直接进行 SQUID 体积归一化。',
                ),
            },
            A_ex: {
                source: 'assumed',
                method: bi(
                    'Cryogenic continuum exchange stiffness (10 pJ/m) used in 2 K MuMax3 hysteresis modeling.',
                    '2 K MuMax3 磁滞模拟采用的低温连续介质交换刚度（10 pJ/m）。',
                ),
            },
            K_u1: {
                source: 'micromagnetic-fit',
                method: bi(
                    '2 K hard-axis saturation parametrization (1.732 MJ/m^3; bare 0.5 * mu_0 * H_K * M_s at 7.35 T gives 1.641 MJ/m^3 and thin-film demag-corrected gives 1.767 MJ/m^3).',
                    '2 K 难轴饱和磁化曲线标定值（1.732 MJ/m^3；按 7.35 T 直接计算 0.5 * mu_0 * H_K * M_s 为 1.641 MJ/m^3，计入薄膜退磁修正为 1.767 MJ/m^3）。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'secondary-citation',
                method: bi(
                    'Literature interfacial DMI value (1.07 mJ/m^2); at K_u1 = 1.732 MJ/m^3 this yields kappa = 0.21 << 1, energetically ruling out skyrmion formation.',
                    '采用文献界面 DMI 值（1.07 mJ/m^2）；在 K_u1 = 1.732 MJ/m^3 高各向异性下对应 kappa = 0.21 << 1，从能量上排除斯格明子形核机制。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'assumed',
                method: bi(
                    'Quasi-static hysteresis relaxation damping (alpha = 0.1).',
                    '准静态磁滞弛豫阻尼因子（alpha = 0.1）。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Lande g-factor is not specified separately from MuMax3 built-in GammaLL.',
                    '未单独指定朗德 g 因子（采用 MuMax3 默认 GammaLL）。',
                ),
            },
        },
        caveats: [
            {
                kind: 'author-simulation-setup-supplement',
                summary: bi(
                    'Simulation thickness is swept across 8 to 256 nm rather than fixed to a single value (leaving thickness_m null): in the author original MuMax3 setup, open-boundary hard-axis runs used 192 x 192 x 21 nm^3 (128 x 128 x 14) and 192 x 192 x 96 nm^3 (128 x 128 x 64) prisms with 1.5 nm cells, while periodic butterfly-loop and 50 nm soft-defect sweeps used 256 x 256 x 16 nm^3, 256 x 256 x 8 nm^3, and 128 x 128 x 256 nm^3 domains with 1.0 nm cells.',
                    '模拟在 8 至 256 nm 范围内扫描多个厚度（故 thickness_m 保留为 null）：在作者原始 MuMax3 配置中，开放边界难轴磁化基准采用 1.5 nm 单元的 192 x 192 x 21 nm^3 (128 x 128 x 14) 与 192 x 192 x 96 nm^3 (128 x 128 x 64) 棱柱，而周期边界倾角蝴蝶回线与 50 nm 软缺陷扫描采用 1.0 nm 单元的 256 x 256 x 16 nm^3、256 x 256 x 8 nm^3 与 128 x 128 x 256 nm^3 计算域。',
                ),
            },
            {
                kind: 'multi-sublattice-approximation',
                summary: bi(
                    'Models the 2 K state as a single-sublattice ferromagnet, suitable for high-field coherent Stoner-Wohlfarth rotation and defect-nucleated reversal while omitting low-field intralayer ferrimagnetism.',
                    '将 2 K 态简化为单亚晶格铁磁体，适用于高场 Stoner-Wohlfarth 相干转动与缺陷形核翻转分析，未包含低场层内亚铁磁序。',
                ),
            },
            {
                kind: 'continuum-discretization-limit',
                summary: bi(
                    'Strong 2 K PMA contracts Delta_eff to 2.495 nm (< l_ex = 8.933 nm); the paper-reported 1.5 nm cell equals 0.601 * Delta_eff (marginal resolution), so <= 0.8 nm cells are recommended for quantitative wall energetics.',
                    '2 K 强垂直各向异性将 Delta_eff 压缩至 2.495 nm（< l_ex = 8.933 nm）；论文报道的 1.5 nm 网格尺寸为 0.601 * Delta_eff（处于临界分辨率区），定量计算畴壁能建议加密至 <= 0.8 nm。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 320,
            Ny: 320,
            Nz: 20,
            dx: 0.8e-9,
            dy: 0.8e-9,
            dz: 0.8e-9,
            provenance: 'calculator-recommended',
            rationale: bi(
                'Calculator-recommended 7-smooth 256 x 256 x 16 nm^3 flake grid (matching the 256 x 256 x 16 nm^3 author defect-sweep box) refined to 0.8 nm isotropic cells (0.321 * Delta_eff < 0.50 where Delta_eff = 2.495 nm, tightening the 1.5 nm paper cell where c / Delta_eff = 0.601).',
                '计算器推荐的 7-smooth 256 x 256 x 16 nm^3 薄片网格（与作者原始缺陷扫描盒子尺寸一致）：将论文报道的 1.5 nm 单元（c / Delta_eff = 0.601）加密为 0.8 nm 各向同性单元（0.321 * Delta_eff < 0.50，Delta_eff = 2.495 nm）。',
            ),
        },
    },

    'fe3gete2-low-t-garland-2025-stepped-sim': {
        id: 'fe3gete2-low-t-garland-2025-stepped-sim',
        regimeId: 'fe3gete2-low-t',
        materialSystem: 'Fe3GeTe2',
        tier: 'featured',
        name: bi(
            'Fe3GeTe2 100 K Stepped-Flake Skyrmion Model (Garland et al. 2025 MuMax3)',
            'Fe3GeTe2 100 K 台阶薄片斯格明子模型（Garland 等 2025 MuMax3 模拟）',
        ),
        formula: 'Fe3GeTe2',
        sampleForm: bi(
            'Stepped exfoliated Fe3GeTe2 flake model (contiguous 45 nm and 75 nm thickness regions)',
            '机械剥离台阶状 Fe3GeTe2 薄片三维模型（相连的 45 nm 与 75 nm 厚度区）',
        ),
        isBulkCrystal: false,
        sourceDataset: 'fe3gete2-project-audit',
        citation: {
            shortCitation: 'Garland et al. (2025)',
            journalReference: 'Advanced Functional Materials 36, e18239 (2025)',
            doi: '10.1002/adfm.202518239',
            canonicalUrl: 'https://doi.org/10.1002/adfm.202518239',
            sourceLocator:
                'Main & Supporting Information (3D Stepped-Flake MuMax3 Simulation at 100 K)',
        },
        description: bi(
            'Complete published 100 K MuMax3 parameter set reproducing field-cooled outward Neel skyrmions (Q = -1), step-edge stray-field domain pinning, and 360-degree domain-wall polygonal patch networks across stepped 45 nm / 75 nm Fe3GeTe2 flakes.',
            '已发表的完整 100 K MuMax3 模拟参数集，成功重现 45 nm / 75 nm 台阶状 Fe3GeTe2 薄片中场冷外向 Neel 斯格明子（Q = -1）、台阶边缘杂散场钉扎势垒以及由 360 度畴壁围成的多边形畴网络演化。',
        ),
        params: {
            M_s: 370000,
            A_ex: 1.4e-11,
            K_u1: 400000,
            K_s: null,
            D: 0.00165,
            D_type: 'interfacial',
            D_sign_convention: 'signed-chirality',
            D_s: null,
            alpha: 0.01,
            g_factor: null,
            thickness_m: null,
            temperature_K: 100,
        },
        provenance: {
            M_s: {
                source: 'micromagnetic-fit',
                method: bi(
                    '100 K Fe_{3-x}GeTe2 (x = 0.1 +/- 0.1) saturation magnetization calibration (3.7e5 A/m) used in 3D stepped-flake MuMax3 simulations.',
                    '用于三维台阶薄片 MuMax3 模拟的 100 K Fe_{3-x}GeTe2 (x = 0.1 +/- 0.1) 饱和磁化强度标定值（3.7e5 A/m）。',
                ),
            },
            A_ex: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Phenomenological mesoscopic continuum exchange stiffness (14 pJ/m) calibrated to 100 K cryo-LTEM skyrmion and patch-network evolution.',
                    '面向 100 K 低温洛伦兹电镜斯格明子与多边形畴网络演化的介观连续交换刚度标定值（14 pJ/m）。',
                ),
            },
            K_u1: {
                source: 'micromagnetic-fit',
                method: bi(
                    '100 K uniaxial perpendicular anisotropy (0.40 MJ/m^3, Q = 4.65) capturing compact skyrmion walls and direct high-field saturation without core polarity inversion.',
                    '100 K 单轴垂直磁各向异性（0.40 MJ/m^3，Q = 4.65），准确刻画紧凑斯格明子边界及高反向场下无极性反转的直接饱和行为。',
                ),
            },
            K_s: UNMEASURED_KS,
            D: {
                source: 'micromagnetic-fit',
                method: bi(
                    'Interfacial-symmetry DMI (1.65 mJ/m^2, positive MuMax3 Dind verifying outward Neel helicity gamma_h = 0 deg) activated by native Fe vacancies, surface oxidation, or thickness steps.',
                    '由本征铁空位、表面氧化界面或厚度台阶激活的界面对称性 DMI（1.65 mJ/m^2，MuMax3 正号 Dind，证实 gamma_h = 0 deg 外向 Neel 手性）。',
                ),
            },
            D_s: UNMEASURED_DS,
            alpha: {
                source: 'assumed',
                method: bi(
                    'Gilbert damping alpha = 0.01 used in 40 ns per-step LLG field-cooling and reversal relaxations.',
                    '每场步 40 ns LLG 场冷与磁化翻转弛豫所采用的 Gilbert 阻尼因子（alpha = 0.01）。',
                ),
            },
            g_factor: {
                source: 'unmeasured',
                caveat: bi(
                    'Lande g-factor is not specified separately from MuMax3 built-in GammaLL.',
                    '未单独指定朗德 g 因子（采用 MuMax3 默认 GammaLL）。',
                ),
            },
        },
        caveats: [
            {
                kind: 'missing-parameters',
                summary: bi(
                    'Models a stepped 2000 x 4000 nm^2 lateral domain combining contiguous 45 nm and 75 nm thickness regions aligned along a shared bottom surface (experimental flake spans 23, 33, 43, 75, and 97 nm terraces), so single-value thickness_m is left null.',
                    '模拟计算域在 2000 x 4000 nm^2 横向范围内同时包含共底面对齐的 45 nm 与 75 nm 两个相连厚度区（实验剥离薄片跨越 23、33、43、75 与 97 nm 五个台阶区），故单一厚度字段 thickness_m 保留为 null。',
                ),
            },
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'Mesoscopic 100 K simulation A_ex (14 pJ/m) and K_u1 (0.40 MJ/m^3) yield Delta_0 = 5.916 nm and thin-film Delta_eff = 6.677 nm (kappa = 0.618), distinct from Leon-Brito et al. (2016) 4 to 5 K bulk domain-branching constants (A_ex = 0.95 pJ/m, K_u1 = 1.46 MJ/m^3, Delta_eff = 0.832 nm).',
                    '100 K 介观模拟标定的 A_ex (14 pJ/m) 与 K_u1 (0.40 MJ/m^3) 给出 Delta_0 = 5.916 nm、薄层 Delta_eff = 6.677 nm（kappa = 0.618），与 Leon-Brito 等 (2016) 在 4 至 5 K 体单晶磁畴分枝模型下的常数（A_ex = 0.95 pJ/m, K_u1 = 1.46 MJ/m^3, Delta_eff = 0.832 nm）分属不同温区与建模尺度。',
                ),
            },
            {
                kind: 'unit-or-definition-nuance',
                summary: bi(
                    'Here temperature_K = 100 denotes the 100 K cryo-LTEM physical state to which M_s, A_ex, K_u1, and D were calibrated; the 3D MuMax3 relaxations applied only a weak 4 K stochastic symmetry-breaking bath so thermal softening is not double-counted.',
                    '此处 temperature_K = 100 表示 M_s、A_ex、K_u1 与 D 所标定的 100 K 低温洛伦兹电镜物理温区；三维 MuMax3 弛豫仅施加了微弱的 4 K 随机对称破缺热浴，以免在已热软化参数上重复叠加 100 K 热涨落。',
                ),
            },
        ],
        recommendedMesh: {
            Nx: 256,
            Ny: 256,
            Nz: 40,
            dx: 2.0e-9,
            dy: 2.0e-9,
            dz: 1.875e-9,
            provenance: 'calculator-recommended',
            rationale: bi(
                'Calculator-recommended 7-smooth 512 x 512 x 75 nm^3 terrace window refined to 2.0 x 2.0 x 1.875 nm^3 cells (max cell / Delta_eff = 0.300 < 0.50 where Delta_eff = 6.677 nm), tightening the 5 nm cubic cell used across the full 2000 x 4000 nm^2 stepped domain in the paper (5.0 / Delta_eff = 0.749).',
                '计算器推荐的 7-smooth 512 x 512 x 75 nm^3 台阶子窗口网格：将论文中覆盖 2000 x 4000 nm^2 大尺度台阶域的 5 nm 立方网格（5.0 / Delta_eff = 0.749）加密为 2.0 x 2.0 x 1.875 nm^3（最大单元 / Delta_eff = 0.300 < 0.50，Delta_eff = 6.677 nm）。',
            ),
        },
    },
};

deepFreezeFeatured(FEATURED_MATERIALS_EXPLORER_PRESETS);

export const FEATURED_MATERIALS_EXPLORER_PRESET_LIST: readonly MaterialsExplorerPreset[] =
    Object.freeze(
        FEATURED_MATERIALS_EXPLORER_PRESET_IDS.map(
            (id) => FEATURED_MATERIALS_EXPLORER_PRESETS[id],
        ),
    );

export const MATERIALS_EXPLORER_REGIME_IDS: readonly MaterialsExplorerRegimeId[] = Object.freeze([
    'permalloy-300k',
    'pt-co-300k',
    'yig-300k',
    'fe3gate2-300k',
    'fe3gate2-2k',
    'fe3gete2-low-t',
]);

export const MATERIALS_EXPLORER_REGIMES: Readonly<
    Record<MaterialsExplorerRegimeId, MaterialsExplorerRegimeGroup>
> = {
    'permalloy-300k': {
        regimeId: 'permalloy-300k',
        materialSystem: 'Permalloy',
        label: bi('Permalloy (Ni80Fe20, 300 K)', '坡莫合金 (Ni80Fe20, 300 K)'),
        formula: 'Ni80Fe20',
        targetTemperatureLabel: bi('300 K', '300 K'),
        defaultPresetId: 'permalloy-300k-mumag-sp4',
        featuredPresetIds: ['permalloy-300k-mumag-sp4'],
        presetIds: [
            'permalloy-300k-mumag-sp4',
            'permalloy-300k-yin-2015-fmr',
            'permalloy-300k-vansteenkiste-2014-sp4',
        ],
        completeCorePresetIds: ['permalloy-300k-mumag-sp4'],
        coverageSummary: bi(
            'Soft in-plane metallic ferromagnet (K_eff < 0). Features the complete athermal NIST muMAG SP#4 solver benchmark (M_s = 800 kA/m, A_ex = 13 pJ/m, K_u1 = 0, D = 0, alpha = 0.02), while preserving measured 300 K sputtered-film FMR/PSSW constants (Yin et al. 2015, where K_u1 is not separated from M_eff) and the partial MuMax3 Sec. V.D secondary citation in the full catalog.',
            '面内易轴软磁金属铁磁体（K_eff < 0）：精选完整的无热 NIST muMAG SP#4 求解器标准基准（M_s = 800 kA/m, A_ex = 13 pJ/m, K_u1 = 0, D = 0, alpha = 0.02），并在完整目录保留 300 K 溅射薄膜宽频 FMR/PSSW 实测参数（Yin 等 2015，K_u1 未从 M_eff 分离）及 MuMax3 第 V.D 节的二次引用。',
        ),
    },
    'pt-co-300k': {
        regimeId: 'pt-co-300k',
        materialSystem: 'Pt/Co',
        label: bi('Ultrathin Pt/Co Heterostructures (300 K)', '超薄 Pt/Co 异质结体系 (300 K)'),
        formula: 'Pt/Co',
        targetTemperatureLabel: bi('300 K', '300 K'),
        defaultPresetId: 'pt-co-300k-sampaio-2013',
        featuredPresetIds: ['pt-co-300k-sampaio-2013'],
        presetIds: [
            'pt-co-300k-sampaio-2013',
            'pt-co-300k-belmeguenai-2015-0p6nm',
            'pt-co-300k-metaxas-2007-0p5nm',
            'pt-co-300k-metaxas-2007-0p6nm',
            'pt-co-300k-metaxas-2007-0p7nm',
            'pt-co-300k-metaxas-2007-0p8nm',
            'pt-co-300k-vansteenkiste-2014-thiaville',
            'pt-co-300k-belmeguenai-2015-0p8nm',
            'pt-co-300k-belmeguenai-2015-0p9nm',
            'pt-co-300k-belmeguenai-2015-0p95nm',
            'pt-co-300k-belmeguenai-2015-1p2nm',
        ],
        completeCorePresetIds: [
            'pt-co-300k-sampaio-2013',
            'pt-co-300k-metaxas-2007-0p5nm',
            'pt-co-300k-metaxas-2007-0p6nm',
            'pt-co-300k-metaxas-2007-0p7nm',
            'pt-co-300k-metaxas-2007-0p8nm',
            'pt-co-300k-vansteenkiste-2014-thiaville',
        ],
        coverageSummary: bi(
            'Interfacial-PMA and interfacial-DMI heavy-metal/ferromagnet trilayers where K_u1 and D scale ~1/t. Features the complete Sampaio et al. (2013) skyrmion simulation benchmark (0.4 nm Pt/Co/AlOx), while preserving direct 300 K BLS DMI measurements (Belmeguenai et al. 2015, 0.6 to 1.2 nm, A_ex and alpha unmeasured), the 0.5 to 0.8 nm symmetric Pt/Co/Pt domain-wall mobility series (Metaxas et al. 2007, D unmeasured), and the Thiaville Co/Pt strip benchmark in the full catalog.',
            'K_u1 与 D 近似按 1/t 标度的重金属/铁磁超薄多层膜：精选全参数完备的 Sampaio 等 (2013) 斯格明子模拟基准（0.4 nm Pt/Co/AlOx），并在完整目录收录 Belmeguenai 等 (2015) 300 K 布里渊光散射直接界面 DMI 测量（0.6 至 1.2 nm，A_ex 与 alpha 未测）、Metaxas 等 (2007) 对称 Pt/Co/Pt 厚度系列（0.5 至 0.8 nm，D 未测）及 Thiaville Co/Pt 条带基准。',
        ),
    },
    'yig-300k': {
        regimeId: 'yig-300k',
        materialSystem: 'YIG',
        label: bi('Yttrium Iron Garnet (Y3Fe5O12, 300 K)', '钇铁石榴石 (Y3Fe5O12, 300 K)'),
        formula: 'Y3Fe5O12',
        targetTemperatureLabel: bi('300 K', '300 K'),
        defaultPresetId: 'yig-300k-chang-2014-sputtered',
        featuredPresetIds: [],
        presetIds: [
            'yig-300k-chang-2014-sputtered',
            'yig-300k-klingler-2015-lpe-e1',
            'yig-300k-chang-2014-sputtered-ip',
            'yig-300k-klingler-2015-lpe-e2',
            'yig-300k-klingler-2015-lpe-e3',
        ],
        completeCorePresetIds: [],
        coverageSummary: bi(
            'Ultra-low-damping insulating ferrimagnet in the low-energy acoustic single-sublattice limit. No single audited YIG paper measures a complete {M_s, A_ex, K_u1, alpha} tuple, and no composite preset is fabricated (so all 5 single-source records live in the Full Literature Catalog): Chang et al. (2014) measure M_s, alpha, and g on 22.3 nm sputtered YIG (OOP and IP FMR), whereas Klingler et al. (2015) measure M_s and A_ex on 0.90 to 2.59 um Pb-substituted LPE films (E1 to E3).',
            '低能声学支单亚晶格近似下的超低阻尼绝缘亚铁磁体。没有任何单一已审计文献同时测齐 {M_s, A_ex, K_u1, alpha}，本目录严格不拼凑合成预设（全部 5 条单源实验记录完整收录于完整文献目录）：Chang 等 (2014) 测定了 22.3 nm 溅射纯 YIG 的 M_s、alpha 与 g（面外与面内 FMR），Klingler 等 (2015) 测定了 0.90 至 2.59 um 掺 Pb 液相外延厚膜（E1 至 E3）的 M_s 与 A_ex。',
        ),
    },
    'fe3gate2-300k': {
        regimeId: 'fe3gate2-300k',
        materialSystem: 'Fe3GaTe2',
        label: bi('2D van der Waals Fe3GaTe2 (300 K)', '二维范德瓦尔斯磁体 Fe3GaTe2 (300 K)'),
        formula: 'Fe3GaTe2',
        targetTemperatureLabel: bi('300 K', '300 K'),
        defaultPresetId: 'fe3gate2-300k-huang-2026-synapse-sim',
        featuredPresetIds: [
            'fe3gate2-300k-huang-2026-synapse-sim',
            'fe3gate2-300k-lee-2025-neel-sim',
        ],
        presetIds: [
            'fe3gate2-300k-huang-2026-synapse-sim',
            'fe3gate2-300k-lee-2025-neel-sim',
            'fe3gate2-300k-lee-2025-bulk-exp',
            'fe3gate2-300k-zhang-2022-bulk',
            'fe3gate2-300k-zhang-2022-nanosheet-9p5nm',
            'fe3gate2-300k-zhang-2024-ltem',
        ],
        completeCorePresetIds: [
            'fe3gate2-300k-huang-2026-synapse-sim',
            'fe3gate2-300k-lee-2025-neel-sim',
        ],
        coverageSummary: bi(
            'Above-room-temperature 2D van der Waals magnet with two inequivalent Fe sites and pronounced defect/stoichiometry sensitivity. Features both complete 300 K MuMax3 presets: the 60 nm Pt/Fe3GaTe2 skyrmionic-synapse model (Huang et al. 2026, 4 nm cell, alpha = 0.02) and the 75 nm locally inversion-broken Neel-skyrmion parametrization (Lee et al. 2025), while retaining direct 300 K CVT bulk magnetometry (Lee et al. 2025), G. Zhang et al. (2022), and C. Zhang et al. (2024) experimental records in the full catalog.',
            '具有两个不等价磁性铁位且对化学计量比与局域缺陷高度敏感的室温以上二维范德瓦尔斯铁磁体：精选两套全参数完备的 300 K MuMax3 预设，即 60 nm Pt/Fe3GaTe2 斯格明子突触模型（Huang 等 2026，4 nm 网格，alpha = 0.02）与 75 nm 局域反演破缺 Neel 斯格明子模型（Lee 等 2025），并在完整目录保留 Lee 等 (2025) 体单晶实测、G. Zhang 等 (2022) 及 C. Zhang 等 (2024) 实验记录。',
        ),
    },
    'fe3gate2-2k': {
        regimeId: 'fe3gate2-2k',
        materialSystem: 'Fe3GaTe2',
        label: bi(
            '2D van der Waals Fe3GaTe2 (2 K Cryogenic Regime)',
            '二维范德瓦尔斯磁体 Fe3GaTe2 (2 K 低温区)',
        ),
        formula: 'Fe3GaTe2',
        targetTemperatureLabel: bi('2 K', '2 K'),
        defaultPresetId: 'fe3gate2-2k-mei-2026-sim',
        featuredPresetIds: ['fe3gate2-2k-mei-2026-sim'],
        presetIds: [
            'fe3gate2-2k-mei-2026-sim',
            'fe3gate2-2k-lee-2025-bulk-exp',
            'fe3gate2-2k-mei-2026-bulk-exp',
            'fe3gate2-2k-zhang-2022-bulk-3k',
            'fe3gate2-2k-zhang-2024-dft-0k',
        ],
        completeCorePresetIds: ['fe3gate2-2k-mei-2026-sim'],
        coverageSummary: bi(
            'Cryogenic high-anisotropy regime of Fe3GaTe2. Features the complete 2 K single-domain and Brown-paradox coercivity MuMax3 preset (Mei et al. 2026, Q = 13.82), while preserving direct 2 K bulk magnetometry (Lee et al. 2025, establishing an intralayer ferrimagnetic ground state below ~290 K), Mei et al. (2026) bulk torque fits, G. Zhang et al. (2022) 3 K VSM, and C. Zhang et al. (2024) 0 K DFT DMI records in the full catalog.',
            'Fe3GaTe2 极低温强各向异性温区：精选全参数完备的 2 K 单畴翻转与 Brown 佯谬巨矫顽力 MuMax3 模拟预设（Mei 等 2026，Q = 13.82），并在完整目录保留证实 ~290 K 以下层内亚铁磁基态的 2 K 体单晶实测数据（Lee 等 2025）、Mei 等 (2026) 体单晶拟合、G. Zhang 等 (2022) 3 K VSM 及 C. Zhang 等 (2024) 0 K DFT DMI 记录。',
        ),
    },
    'fe3gete2-low-t': {
        regimeId: 'fe3gete2-low-t',
        materialSystem: 'Fe3GeTe2',
        label: bi(
            '2D van der Waals Fe3GeTe2 (Low-T, 2 K to 100 K)',
            '二维范德瓦尔斯磁体 Fe3GeTe2 (2 K 至 100 K 低温区)',
        ),
        formula: 'Fe3GeTe2',
        targetTemperatureLabel: bi('2 K to 100 K', '2 K 至 100 K'),
        defaultPresetId: 'fe3gete2-low-t-garland-2025-stepped-sim',
        featuredPresetIds: ['fe3gete2-low-t-garland-2025-stepped-sim'],
        presetIds: [
            'fe3gete2-low-t-garland-2025-stepped-sim',
            'fe3gete2-low-t-leon-brito-2016-bulk-5k',
            'fe3gete2-low-t-wu-2020-wte2-94k',
        ],
        completeCorePresetIds: [
            'fe3gete2-low-t-garland-2025-stepped-sim',
            'fe3gete2-low-t-leon-brito-2016-bulk-5k',
        ],
        coverageSummary: bi(
            'High-Q cryogenic 2D van der Waals PMA ferromagnet (T_C ~ 200 to 230 K). Features the complete 100 K stepped-flake Neel-skyrmion and 360-degree domain-wall MuMax3 simulation preset (Garland et al. 2025), while preserving canonical 4 to 5 K bulk SQUID/MFM constants (Leon-Brito et al. 2016, where Delta_eff ~ 0.83 nm approaches atomic layer spacing and D is unmeasured) and 94 K WTe2/Fe3GeTe2 interfacial-DMI L-TEM data (Wu et al. 2020) in the full catalog.',
            '高 Q 低温二维范德瓦尔斯垂直各向异性铁磁体（T_C ~ 200 至 230 K）：精选全参数完备的 100 K 台阶薄片 Neel 斯格明子与 360 度畴壁网络 MuMax3 模拟预设（Garland 等 2025），并在完整目录保留经典的 4 至 5 K 体单晶 SQUID/MFM 参数（Leon-Brito 等 2016，Delta_eff ~ 0.83 nm 接近单层晶格厚度，D 未测）及 94 K WTe2/Fe3GeTe2 界面 DMI 洛伦兹电镜数据（Wu 等 2020）。',
        ),
    },
};

deepFreezeFeatured(MATERIALS_EXPLORER_REGIMES);

export const MATERIALS_EXPLORER_REGIME_LIST: readonly MaterialsExplorerRegimeGroup[] =
    Object.freeze(MATERIALS_EXPLORER_REGIME_IDS.map((id) => MATERIALS_EXPLORER_REGIMES[id]));

export function isFeaturedMaterialsExplorerPresetId(
    id: string,
): id is FeaturedMaterialsExplorerPresetId {
    return Object.prototype.hasOwnProperty.call(FEATURED_MATERIALS_EXPLORER_PRESETS, id);
}

export function getFeaturedMaterialsExplorerPreset(
    id: MaterialsExplorerPresetId,
): MaterialsExplorerPreset | null {
    return isFeaturedMaterialsExplorerPresetId(id)
        ? FEATURED_MATERIALS_EXPLORER_PRESETS[id]
        : null;
}

const FEATURED_SOLVER_PATCH_FIELDS: ReadonlySet<PartialPresetFieldKey> =
    new Set<PartialPresetFieldKey>([
        'M_s',
        'A_ex',
        'K_u1',
        'D',
        'alpha',
        'g_factor',
        'thickness_m',
        'temperature_K',
    ]);

function isFeaturedSolverField(k: PartialPresetFieldKey): k is PartialPresetSolverFieldKey {
    return FEATURED_SOLVER_PATCH_FIELDS.has(k);
}

function hasCarriedOverFieldInPriorState(
    state: NonNullable<PartialPresetPatchOptions['currentState']>,
    field: PartialPresetFieldKey,
): boolean {
    if (field === 'D') {
        return (
            (state.D !== undefined && state.D !== null) ||
            (state.D_ind !== undefined && state.D_ind !== null) ||
            (state.D_bulk !== undefined && state.D_bulk !== null)
        );
    }
    if (field === 'thickness_m') {
        return (
            (state.thickness_m !== undefined && state.thickness_m !== null) ||
            (state.t !== undefined && state.t !== null)
        );
    }
    if (field === 'g_factor') {
        return (
            (state.g_factor !== undefined && state.g_factor !== null) ||
            (state.gamma !== undefined && state.gamma !== null)
        );
    }
    return state[field] !== undefined && state[field] !== null;
}

/**
 * Lightweight, zero-overhead partial-fill patch builder strictly for the 6 curated
 * `'featured'` presets so applying a Featured preset in the Materials Explorer modal
 * never requires fetching the full 33-preset catalog chunk.
 * Produces bit-identical `PartialPresetPatchResult` output to `buildPartialPresetPatch`.
 */
export function buildFeaturedPresetPatch(
    presetOrId: FeaturedMaterialsExplorerPresetId | MaterialsExplorerPreset,
    options?: PartialPresetPatchOptions,
): PartialPresetPatchResult {
    const fail = (en: string, zh: string): PartialPresetPatchResult =>
        deepFreezeFeatured({
            ok: false,
            error: en,
            errorBilingual: bi(en, zh),
        });

    if (options !== undefined && !isPlainObjectFeatured(options)) {
        return fail(
            'PartialPresetPatchOptions must be a plain object when supplied.',
            '可选配置参数 PartialPresetPatchOptions 在提供时必须为纯对象。',
        );
    }
    if (options?.currentState !== undefined && !isPlainObjectFeatured(options.currentState)) {
        return fail(
            'PartialPresetPatchOptions.currentState must be a plain object when supplied.',
            '当前计算器状态 PartialPresetPatchOptions.currentState 在提供时必须为纯对象。',
        );
    }

    let preset: MaterialsExplorerPreset | null = null;
    if (typeof presetOrId === 'string') {
        preset = isFeaturedMaterialsExplorerPresetId(presetOrId)
            ? FEATURED_MATERIALS_EXPLORER_PRESETS[presetOrId]
            : null;
    } else if (
        isPlainObjectFeatured(presetOrId) &&
        typeof presetOrId.id === 'string' &&
        isFeaturedMaterialsExplorerPresetId(presetOrId.id) &&
        presetOrId === FEATURED_MATERIALS_EXPLORER_PRESETS[presetOrId.id]
    ) {
        preset = presetOrId;
    }

    if (preset === null) {
        const label = typeof presetOrId === 'string' ? presetOrId : '[object]';
        return fail(
            `Unknown or non-featured Materials Explorer preset '${label}'.`,
            `未知或非精选 Materials Explorer 预设 '${label}'。`,
        );
    }

    const raw = preset.params;
    const mutablePatch: {
        -readonly [K in keyof PartialPresetCalculatorPatch]: PartialPresetCalculatorPatch[K];
    } = {};
    const appliedFields: PartialPresetFieldKey[] = [];
    const unmeasuredFields: PartialPresetFieldKey[] = [];

    if (raw.M_s !== null) {
        mutablePatch.M_s = normalizeZero(raw.M_s);
        appliedFields.push('M_s');
    } else {
        unmeasuredFields.push('M_s');
    }

    if (raw.A_ex !== null) {
        mutablePatch.A_ex = normalizeZero(raw.A_ex);
        appliedFields.push('A_ex');
    } else {
        unmeasuredFields.push('A_ex');
    }

    if (raw.K_u1 !== null) {
        mutablePatch.K_u1 = normalizeZero(raw.K_u1);
        appliedFields.push('K_u1');
    } else {
        unmeasuredFields.push('K_u1');
    }

    if (raw.K_s !== null) {
        mutablePatch.K_s = normalizeZero(raw.K_s);
        appliedFields.push('K_s');
    } else {
        unmeasuredFields.push('K_s');
    }

    let chiralitySignNote: BilingualText | null = null;
    if (raw.D !== null) {
        const cleanD = normalizeZero(raw.D);
        const dType = raw.D_type;
        const dSign = raw.D_sign_convention;
        mutablePatch.D = cleanD;
        if (cleanD === 0) {
            mutablePatch.D_ind = 0;
            mutablePatch.D_bulk = 0;
            mutablePatch.D_type = dType ?? 'none';
            mutablePatch.D_sign_convention = dSign ?? 'none';
        } else if (dType === 'interfacial') {
            mutablePatch.D_ind = cleanD;
            mutablePatch.D_bulk = 0;
            mutablePatch.D_type = 'interfacial';
            mutablePatch.D_sign_convention = dSign;
        } else {
            mutablePatch.D_ind = 0;
            mutablePatch.D_bulk = cleanD;
            mutablePatch.D_type = 'bulk';
            mutablePatch.D_sign_convention = dSign;
        }
        if (cleanD !== 0 && dSign === 'magnitude-only') {
            chiralitySignNote = bi(
                `DMI magnitude |D| = ${cleanD} J/m^2 comes from a domain-width fit without chirality sign; verify whether +|D| or -|D| matches your sample stacking in 2D/3D simulations.`,
                `DMI 幅值 |D| = ${cleanD} J/m^2 提取自条纹畴宽拟合（不含手性正负号）；开展二维或三维模拟前请核实样品叠层对应 +|D| 或 -|D|。`,
            );
        }
        appliedFields.push('D');
    } else {
        unmeasuredFields.push('D');
    }

    if (raw.D_s !== null) {
        mutablePatch.D_s = normalizeZero(raw.D_s);
        appliedFields.push('D_s');
    } else {
        unmeasuredFields.push('D_s');
    }

    if (raw.alpha !== null) {
        mutablePatch.alpha = normalizeZero(raw.alpha);
        appliedFields.push('alpha');
    } else {
        unmeasuredFields.push('alpha');
    }

    if (raw.g_factor !== null) {
        const cleanG = normalizeZero(raw.g_factor);
        mutablePatch.g_factor = cleanG;
        mutablePatch.gamma = { mode: 'g-factor', g: cleanG } satisfies GammaConfig;
        appliedFields.push('g_factor');
    } else {
        unmeasuredFields.push('g_factor');
    }

    if (raw.thickness_m !== null) {
        const cleanT = normalizeZero(raw.thickness_m);
        mutablePatch.thickness_m = cleanT;
        mutablePatch.t = cleanT;
        appliedFields.push('thickness_m');
    } else {
        unmeasuredFields.push('thickness_m');
    }

    if (raw.temperature_K !== null) {
        mutablePatch.temperature_K = normalizeZero(raw.temperature_K);
        appliedFields.push('temperature_K');
    } else {
        unmeasuredFields.push('temperature_K');
    }

    const unmeasuredSolverFields = unmeasuredFields.filter(isFeaturedSolverField);
    const isPartial = unmeasuredFields.length > 0;
    const priorState = options?.currentState;
    const carriedOverFields =
        priorState !== undefined
            ? unmeasuredFields.filter((k) => hasCarriedOverFieldInPriorState(priorState, k))
            : unmeasuredFields;
    const carriedOverSolverFields = carriedOverFields.filter(isFeaturedSolverField);
    const hasCarriedOver = carriedOverFields.length > 0;
    const clearSingleSourceBadge = priorState !== undefined ? hasCarriedOver : isPartial;

    let mixedStateWarning: PartialPresetMixedStateNotice;
    if (hasCarriedOver) {
        const carriedListStr = carriedOverFields.join(', ');
        mixedStateWarning = {
            clearSingleSourceBadge: true,
            highlightCarriedOverFields: carriedOverFields,
            highlightCarriedOverSolverFields: carriedOverSolverFields,
            headline: bi(
                'Mixed parameter state: single-source preset badge cleared',
                '混合参数状态：已清除单一文献来源标识',
            ),
            body: bi(
                `Applied ${appliedFields.length} measured/defined field(s) and left ${carriedOverFields.length} carried-over field(s) untouched (${carriedListStr}). Highlight carried-over inputs in the calculator UI and do not cite the resulting combined state as a single-source dataset.`,
                `已填入 ${appliedFields.length} 项已测或规范定义参数，保留 ${carriedOverFields.length} 项既有输入字段未覆盖（${carriedListStr}）。请在计算器界面高亮沿用的原有输入值，切勿将混合后的参数状态归因为单一文献数据集。`,
            ),
            chiralitySignNote,
        };
    } else if (isPartial) {
        const unmeasuredListStr = unmeasuredFields.join(', ');
        mixedStateWarning = {
            clearSingleSourceBadge,
            highlightCarriedOverFields: [],
            highlightCarriedOverSolverFields: [],
            headline: clearSingleSourceBadge
                ? bi(
                      'Custom partial parameter set applied: single-source preset badge cleared',
                      '已应用自定义部分参数集：已清除单一文献来源标识',
                  )
                : bi(
                      'Single-source partial preset applied without carried-over fields',
                      '已应用单一文献来源部分预设（无跨预设沿用字段）',
                  ),
            body: bi(
                `Applied ${appliedFields.length} measured/defined field(s); ${unmeasuredFields.length} unmeasured field(s) (${unmeasuredListStr}) remain unset with zero carried-over values from prior calculator state.`,
                `已填入 ${appliedFields.length} 项已测或规范定义参数；其余 ${unmeasuredFields.length} 项未测字段（${unmeasuredListStr}）保持未设定状态，未沿用任何既有计算器输入值。`,
            ),
            chiralitySignNote,
        };
    } else {
        mixedStateWarning = {
            clearSingleSourceBadge,
            highlightCarriedOverFields: [],
            highlightCarriedOverSolverFields: [],
            headline: clearSingleSourceBadge
                ? bi(
                      'Custom complete parameter set applied: single-source preset badge cleared',
                      '已应用自定义完整参数集：已清除单一文献来源标识',
                  )
                : bi('Complete parameter set applied', '已应用完整参数集'),
            body: bi(
                'All 10 material, surface, thickness, and temperature fields were provided explicitly; zero fields were carried over from previous calculator state.',
                '全部 10 项材料、表面、厚度与温度字段均已显式给定，未沿用任何既有输入状态。',
            ),
            chiralitySignNote,
        };
    }

    return deepFreezeFeatured({
        ok: true,
        presetId: preset.id,
        isPartial,
        patch: mutablePatch,
        appliedFields,
        unmeasuredFields,
        unmeasuredSolverFields,
        mixedStateWarning,
    });
}
