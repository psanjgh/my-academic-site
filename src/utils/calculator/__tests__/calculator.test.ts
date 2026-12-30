import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
    Bi,
    CALCULATOR_FIELD_SPECS,
    CSS_VAR_SVG_PALETTE,
    DESIGN_CONTRACT,
    MAX_CANVAS_LTEM_TILT_DEG,
    PERMALINK_NULL_SENTINEL,
    PERMALINK_SCHEMA_VERSION,
    PRIMARY_SIGNED_CALCULATOR_FIELDS,
    PUBLICATION_DARK_SVG_PALETTE,
    PUBLICATION_LIGHT_SVG_PALETTE,
    SNAPSHOT_STORAGE_KEY,
    SiPreviewText,
    THESIS_BURD_STOPS,
    UnitLabel,
    analyzeInteractiveTopologyAsync,
    analyzeMx3ScriptAsync,
    applyGuidedMeshRepairToScript,
    batch,
    biCopy,
    buildCallenCallenPlot,
    buildDomainWallPlot,
    buildKittelFmrPlot,
    buildSkyrmionEnergyPlot,
    buildSkyrmionRadialProfilePlot,
    buildStonerWohlfarthAstroidPlot,
    buildStonerWohlfarthPlot,
    buildStructuredSiPreview,
    clampInteractiveTopologyGrid,
    computeAbPairComparison,
    computed,
    computeFresnelLtemRgbaBuffer,
    computeHslColorWheelRgbaBuffer,
    computeHslColorWheelSectors,
    computeMuMax3DemagFftPadding,
    computeNeelChiralityPreview,
    computePlotAnnotationPlacements,
    computeQuantityDelta,
    computeQuiverArrows,
    computeSpinTextureRgbaBuffer,
    convertExperimentalMagnetizationAsync,
    convertFromSi,
    convertToSi,
    createBrowserRuntime,
    createCalculatorStore,
    createCalculatorStoreCore,
    escapeXml,
    estimateSingleFrameOvfSizes,
    evaluateAbColumnStatics,
    createNumericFieldController,
    createSkyrmionWorkerClient,
    createSnapshotManager,
    decodePermalinkQuery,
    downloadBlobSafe,
    effect,
    encodePermalinkQuery,
    escapeLatexText,
    evaluateSotThicknessMismatch,
    flipDraftStringSign,
    formatByteCount,
    formatDisplayNumber,
    formatJsonExport,
    formatLatexExport,
    formatLog10AsSiScientific,
    formatMarkdownExport,
    formatMx3ExportAsync,
    formatSiScientificNumber,
    formatUnitOptionLabel,
    getFieldInputAttributes,
    getRegisteredHpcEstimatorProvider,
    isDimensionlessFieldSpec,
    loadFeaturedMaterialsCatalogAsync,
    loadMaterialsExplorerCatalogAsync,
    loadOvfPostModule,
    loadTopologyModule,
    mzToBurdRgb,
    normalizeNumericInputString,
    paintFresnelLtemCanvas,
    paintSpinTextureCanvas,
    parseChemicalFormulaAsync,
    parseFieldInput,
    pickBilingual,
    registerHpcEstimatorProvider,
    renderSvgPlotToString,
    resolveFieldDisplayUnit,
    runAtomisticToContinuumAsync,
    runCallenCallenAsync,
    runDynamicsAsync,
    runOrbitalTorqueAsync,
    runSkyrmionThieleAsync,
    runSotAsync,
    runThermalFluctuationsAsync,
    runZhangLiAsync,
    serializePublicationSvg,
    signal,
    spinToRgb,
    untracked,
    writePermalinkToHistory,
    type CalculatorFieldKey,
    type Canvas2DContextLike,
    type CanvasElementLike,
    type DocumentLike,
    type DownloadAnchorLike,
    type HtmlElementLike,
    type ImageDataLike,
    type MutationObserverLike,
    type OffscreenBlitSurfaceLike,
    type ReadonlySignal,
    type Signal,
    type SkyrmionWorkerRequest,
    type SkyrmionWorkerResponse,
    type StorageLike,
    type WorkerPortLike,
} from '../index.ts';
import { processSkyrmionWorkerRequest } from '../skyrmion.worker.ts';
import {
    batch as coreBatch,
    computed as coreComputed,
    effect as coreEffect,
    signal as coreSignal,
    untracked as coreUntracked,
} from '@preact/signals-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CALCULATOR_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(CALCULATOR_DIR, '..', '..', '..');

/**
 * Deeply walks any object/array and asserts that no numeric leaf anywhere is
 * NaN, +Infinity, -Infinity, or negative zero (-0).
 */
function assertNoNonFiniteOrNegZero(value: unknown, currentPath: string = 'root'): void {
    if (typeof value === 'number') {
        assert.equal(
            Number.isFinite(value),
            true,
            `Expected finite number at ${currentPath}, got ${String(value)}`,
        );
        assert.equal(
            Object.is(value, -0),
            false,
            `Expected +0 rather than -0 at ${currentPath}`,
        );
        return;
    }
    if (value === null || value === undefined || typeof value !== 'object') {
        return;
    }
    if (ArrayBuffer.isView(value)) {
        const arr = value as unknown as ArrayLike<number>;
        for (let i = 0; i < arr.length; i++) {
            const n = arr[i];
            if (typeof n === 'number') {
                assert.equal(Number.isFinite(n), true, `Non-finite typed-array item at ${currentPath}[${i}]`);
                assert.equal(Object.is(n, -0), false, `Negative zero typed-array item at ${currentPath}[${i}]`);
            }
        }
        return;
    }
    if (Array.isArray(value)) {
        for (let i = 0; i < value.length; i++) {
            assertNoNonFiniteOrNegZero(value[i], `${currentPath}[${i}]`);
        }
        return;
    }
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        assertNoNonFiniteOrNegZero(v, `${currentPath}.${k}`);
    }
}

describe('Stage 3A Architectural, Split B & Zero-Em-Dash Invariants', () => {
    const calcFiles = fs
        .readdirSync(CALCULATOR_DIR)
        .filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'));

    it('enforces zero U+2014 em-dashes, zero barrel imports, zero ?worker&inline, and worker-isolated skyrmion solver across all Stage 3A files', () => {
        assert.ok(calcFiles.length >= 12, 'Expected complete Stage 3A module set');

        for (const filename of calcFiles) {
            const fullPath = path.join(CALCULATOR_DIR, filename);
            const src = fs.readFileSync(fullPath, 'utf8');

            assert.equal(
                src.includes('\u2014'),
                false,
                `Found forbidden Unicode em-dash (U+2014) in ${filename}`,
            );
            assert.equal(
                /micromag\/index(?:\.ts|\.js)?['"]/.test(src),
                false,
                `Found forbidden micromag/index barrel reference in ${filename}`,
            );
            assert.equal(
                /micromag\/presets(?:\.ts|\.js)?['"]/.test(src),
                false,
                `Found forbidden micromag/presets barrel reference in ${filename}`,
            );
            assert.equal(
                src.includes('?worker&inline'),
                false,
                `Found forbidden ?worker&inline import in ${filename}`,
            );

            if (filename !== 'skyrmion.worker.ts') {
                // Non-worker files may only use `import type` for skyrmionVariational.ts, and never reference bessel.ts
                assert.equal(
                    /micromag\/bessel(?:\.ts|\.js)?['"]/.test(src),
                    false,
                    `Found forbidden main-thread bessel.ts reference in ${filename}`,
                );
                const lines = src.split('\n');
                for (let i = 0; i < lines.length; i++) {
                    const line = lines[i]!;
                    if (line.includes('micromag/skyrmionVariational')) {
                        assert.match(
                            line,
                            /^\s*(?:import\s+type\b|\}\s*from\s*['"]\.\.\/micromag\/skyrmionVariational\.ts['"])/,
                            `Non-worker file ${filename}:${i + 1} must not runtime-import skyrmionVariational.ts`,
                        );
                    }
                }
                assert.equal(
                    /import\s*\(\s*['"][^'"]*skyrmionVariational/.test(src),
                    false,
                    `Main-thread dynamic import() of skyrmionVariational.ts is forbidden in ${filename}`,
                );
            }
        }
    });

    it('verifies real Vite 8 / Rolldown chunk splitting (Split B) and standalone ES Web Worker emission in-memory', async () => {
        const { build: viteBuild } = await import('vite');
        const entryPath = path.join(CALCULATOR_DIR, 'index.ts');

        const buildResult = await viteBuild({
            root: REPO_ROOT,
            logLevel: 'silent',
            worker: {
                format: 'es',
            },
            build: {
                write: false,
                minify: false,
                target: 'es2022',
                rollupOptions: {
                    input: entryPath,
                    preserveEntrySignatures: 'exports-only',
                },
            },
        });

        const outputs = Array.isArray(buildResult) ? buildResult : [buildResult];
        const allItems = outputs.flatMap((o) => ('output' in o ? o.output : []));
        assert.ok(allItems.length > 0, 'Expected Rolldown output chunks and worker assets');

        const entryChunk = allItems.find(
            (item) => item.type === 'chunk' && item.isEntry,
        );
        assert.ok(entryChunk && entryChunk.type === 'chunk', 'Expected primary entry chunk');

        const byFileName = new Map(allItems.map((i) => [i.fileName, i]));
        const syncClosureNames = new Set<string>([entryChunk.fileName]);
        for (const fn of syncClosureNames) {
            const ch = byFileName.get(fn);
            if (ch && ch.type === 'chunk') {
                for (const imp of ch.imports) {
                    syncClosureNames.add(imp);
                }
            }
        }
        const entryModules: string[] = [];
        for (const fn of syncClosureNames) {
            const ch = byFileName.get(fn);
            if (ch && ch.type === 'chunk') {
                for (const id of ch.moduleIds) {
                    entryModules.push(id.replace(/\\/g, '/'));
                }
            }
        }

        // 1. Entry chunk moduleIds MUST only include allowed synchronous Stage 1 modules
        // (`constants.ts`, `types.ts`, `units.ts`, `demag.ts`, `core.ts`) among `src/utils/micromag/*`
        const forbiddenMainEntryMicromagModules = [
            'micromag/index.ts',
            'micromag/presets.ts',
            'micromag/materialsExplorer.ts',
            'micromag/skyrmionVariational.ts',
            'micromag/bessel.ts',
            'micromag/dynamics.ts',
            'micromag/spintronics.ts',
            'micromag/thermal.ts',
            'micromag/multiscale.ts',
            'micromag/codegen.ts',
            'micromag/mx3Parser.ts',
            'micromag/diagnostics.ts',
            'micromag/topology.ts',
            'micromag/experiment.ts',
        ];
        for (const forbidden of forbiddenMainEntryMicromagModules) {
            assert.equal(
                entryModules.some((m) => m.endsWith(forbidden)),
                false,
                `Entry chunk illegally bundled ${forbidden} synchronously (modules: ${entryModules.join(', ')})`,
            );
        }

        // Also check zero catalog prose / solver kernel code leaked into entry chunk text
        assert.equal(
            entryChunk.code.includes('NIST CTCMS muMAG Standard Problem #4 specification'),
            false,
            'Entry chunk leaked materialsExplorer.ts catalog prose synchronously',
        );
        assert.equal(
            entryChunk.code.includes('BISTABLE_DMI_DIPOLAR_BRANCHES'),
            false,
            'Entry chunk leaked skyrmionVariational.ts onto main thread',
        );

        // 2. Verify lazy dynamic chunks exist separately for materialsExplorer, topology, experiment, diagnostics, etc.
        const dynamicChunks = allItems.filter(
            (item) => item.type === 'chunk' && !item.isEntry,
        );
        assert.ok(
            dynamicChunks.length >= 8,
            `Expected >= 8 separate lazy async chunks, got ${dynamicChunks.length}`,
        );
        const hasMaterialsAsyncChunk = dynamicChunks.some(
            (c) =>
                c.type === 'chunk' &&
                c.moduleIds.some((m) => m.replace(/\\/g, '/').endsWith('micromag/materialsExplorer.ts')),
        );
        assert.equal(
            hasMaterialsAsyncChunk,
            true,
            'Expected materialsExplorer.ts to be emitted as a separate async chunk',
        );

        // Ensure skyrmionVariational.ts and bessel.ts do NOT appear in ANY main-thread chunk (entry or async)
        for (const chunk of allItems) {
            if (chunk.type === 'chunk') {
                const mods = chunk.moduleIds.map((id) => id.replace(/\\/g, '/'));
                assert.equal(
                    mods.some((m) => m.endsWith('micromag/skyrmionVariational.ts') || m.endsWith('micromag/bessel.ts')),
                    false,
                    `Main-thread chunk ${chunk.fileName} leaked skyrmionVariational.ts or bessel.ts`,
                );
            }
        }

        // 3. Verify skyrmion.worker.ts is emitted as a standalone ES worker asset (not inlined as base64 data URI)
        assert.equal(
            entryChunk.code.includes('data:text/javascript;base64'),
            false,
            'Worker must not be inlined as a base64 data URI',
        );
        const workerAsset = allItems.find(
            (item) =>
                item.fileName.includes('skyrmion.worker') &&
                item.fileName.endsWith('.js'),
        );
        assert.ok(workerAsset, 'Expected dedicated skyrmion.worker-*.js output file');
        const workerSource =
            workerAsset.type === 'asset'
                ? typeof workerAsset.source === 'string'
                    ? workerAsset.source
                    : Buffer.from(workerAsset.source).toString('utf8')
                : workerAsset.code;
        assert.equal(
            workerSource.includes('solveSkyrmionVariational') ||
                workerSource.includes('BISTABLE_DMI_DIPOLAR_BRANCHES'),
            true,
            'Expected skyrmion.worker output to bundle skyrmionVariational.ts',
        );
    });
});

describe('Unit Ergonomics, Multi-Format Parser, Drift Prevention & Mobile Keypad', () => {
    it('prevents floating-point unit round-trip drift (`15 pJ/m` <-> `1.5e-11 J/m` never becomes `15.000000000000002`)', () => {
        const unitMode = signal<'engineering' | 'si'>('engineering');
        const aexField = createNumericFieldController({
            fieldKey: 'A_ex',
            initialSiValue: 1.5e-11,
            unitSystem: unitMode,
        });

        assert.equal(aexField.displayUnit.value, 'pJ/m');
        assert.equal(aexField.displayText.value, '15');

        // Toggle to SI and back 5 times, including while focused
        for (let i = 0; i < 5; i++) {
            unitMode.value = 'si';
            aexField.setSiValue(aexField.siValue.value);
            assert.equal(aexField.displayUnit.value, 'J/m');
            assert.equal(aexField.displayText.value, '1.5e-11');

            unitMode.value = 'engineering';
            aexField.setSiValue(aexField.siValue.value);
            assert.equal(aexField.displayUnit.value, 'pJ/m');
            assert.equal(aexField.displayText.value, '15');
        }

        // Direct check on 0.1 + 0.2 and 15.000000000000002 raw float64 drift artifacts
        const driftedRaw = 0.1 + 0.2;
        assert.equal(driftedRaw, 0.30000000000000004);
        assert.equal(formatDisplayNumber(driftedRaw), '0.3');
        assert.equal(formatDisplayNumber(15.000000000000002), '15');
        assert.equal(formatDisplayNumber(-0), '0');
    });

    it('parses decimals, scientific notation, pasted strings with units, Unicode minus/en-dash, and thin spaces', () => {
        // Pasted engineering unit into SI mode
        const p1 = parseFieldInput('15 pJ/m', 'A_ex', 'J/m');
        assert.equal(p1.ok, true);
        if (p1.ok) {
            assert.equal(p1.siValue, 1.5e-11);
            assert.equal(p1.explicitUnit, 'pJ/m');
        }

        // Unicode minus (U+2212), thin space (U+2009), and Unicode superscript m²
        const p2 = parseFieldInput('\u22121.57\u2009mJ/m\u00b2', 'D_ind', 'mJ/m^2');
        assert.equal(p2.ok, true);
        if (p2.ok) {
            assert.equal(p2.siValue, -0.00157);
        }

        // En-dash (U+2013) + NBSP (U+00A0)
        const p3 = parseFieldInput('\u2013250\u00a0mT', 'B_z', 'T');
        assert.equal(p3.ok, true);
        if (p3.ok) {
            assert.equal(p3.siValue, -0.25);
        }

        // Pasted HTML-copied preview string `= 1.5 × 10−11 J/m` (without caret)
        const p4 = parseFieldInput('= 1.5 \u00d7 10\u221211 J/m', 'A_ex', 'pJ/m');
        assert.equal(p4.ok, true);
        if (p4.ok) {
            assert.equal(p4.siValue, 1.5e-11);
        }

        // CGS emu/cm³ pasted into magnetization field
        const p5 = parseFieldInput('376\u2009emu/cm\u00b3', 'M_s', 'kA/m');
        assert.equal(p5.ok, true);
        if (p5.ok) {
            assert.equal(p5.siValue, 3.76e5);
        }

        // Thin-space digit grouping
        const p6 = parseFieldInput('376\u2009000 A/m', 'M_s', 'kA/m');
        assert.equal(p6.ok, true);
        if (p6.ok) {
            assert.equal(p6.siValue, 3.76e5);
        }

        // Rejects incompatible unit dimension (`nm` on `A_ex`)
        const badUnit = parseFieldInput('15 nm', 'A_ex', 'pJ/m');
        assert.equal(badUnit.ok, false);
        if (!badUnit.ok) {
            assert.equal(badUnit.error.code, 'incompatible-unit');
        }

        // Rejects negative value on positive-only `M_s`
        const badDomain = parseFieldInput('-500', 'M_s', 'kA/m');
        assert.equal(badDomain.ok, false);
        if (!badDomain.ok) {
            assert.equal(badDomain.error.code, 'domain-positive');
        }

        // Edge cases: pure Unicode whitespace/ZWSP -> empty; float64 underflow `1e-325` -> rejected on positive A_ex;
        // float64 overflow `1e400` -> non-finite; `-0` normalized to `+0` on signed D_ind
        const wsOnly = parseFieldInput(' \u00a0\u2009\u200b ', 'A_ex', 'pJ/m');
        assert.equal(wsOnly.ok, false);
        if (!wsOnly.ok) {
            assert.equal(wsOnly.isEmpty, true);
            assert.equal(wsOnly.error.code, 'empty');
        }

        const underflowPos = parseFieldInput('1e-325', 'A_ex', 'J/m');
        assert.equal(underflowPos.ok, false);
        if (!underflowPos.ok) {
            assert.equal(underflowPos.error.code, 'domain-positive');
        }

        const overflowVal = parseFieldInput('1e400', 'K_u1', 'J/m^3');
        assert.equal(overflowVal.ok, false);
        if (!overflowVal.ok) {
            assert.equal(overflowVal.error.code, 'non-finite');
        }

        const negZeroSigned = parseFieldInput('\u22120.0 mJ/m^2', 'D_ind', 'mJ/m^2');
        assert.equal(negZeroSigned.ok, true);
        if (negZeroSigned.ok) {
            assert.equal(negZeroSigned.siValue, 0);
            assert.equal(Object.is(negZeroSigned.siValue, -0), false);
        }

        // Subnormal & MAX_VALUE structured SI preview resilience
        const subPreview = buildStructuredSiPreview(Number.MIN_VALUE, 'J/m');
        assert.ok(subPreview !== null);
        assertNoNonFiniteOrNegZero(subPreview);
        const maxPreview = buildStructuredSiPreview(Number.MAX_VALUE, 'J/m');
        assert.ok(maxPreview !== null);
        assertNoNonFiniteOrNegZero(maxPreview);
        assert.equal(buildStructuredSiPreview(Number.NaN, 'J/m'), null);
        assert.equal(buildStructuredSiPreview(Number.POSITIVE_INFINITY, 'J/m'), null);
    });

    it('preserves cursor-safe focusedDraft mid-typing and exposes structured SI preview + mobile keypad sign-flip', () => {
        const unitMode = signal<'engineering' | 'si'>('engineering');
        const kuField = createNumericFieldController({
            fieldKey: 'K_u1',
            initialSiValue: 2.0e5,
            unitSystem: unitMode,
        });

        // Mobile keypad contract across all 7 primary signed fields
        for (const signedKey of PRIMARY_SIGNED_CALCULATOR_FIELDS) {
            const engAttr = getFieldInputAttributes(signedKey, 'engineering');
            assert.equal(engAttr.inputMode, 'decimal');
            assert.equal(engAttr.supportsSignFlip, true);

            const siAttr = getFieldInputAttributes(signedKey, 'si');
            assert.equal(siAttr.inputMode, 'text');
            assert.equal(siAttr.supportsSignFlip, true);
        }

        kuField.onFocus();
        assert.equal(kuField.isFocused.value, true);
        assert.equal(kuField.focusedDraft.value, '200');

        // Typing trailing decimal zero does not clobber draft while updating SI value
        kuField.onInput('150.00');
        assert.equal(kuField.displayText.value, '150.00');
        assert.equal(kuField.siValue.value, 1.5e5);

        // Sign-flip while focused preserves draft decimal formatting
        kuField.flipSign();
        assert.equal(kuField.displayText.value, '-150.00');
        assert.equal(kuField.siValue.value, -1.5e5);

        // On blur, canonical `toPrecision(12)` formatting snaps to `-150`
        kuField.onBlur();
        assert.equal(kuField.isFocused.value, false);
        assert.equal(kuField.focusedDraft.value, null);
        assert.equal(kuField.displayText.value, '-150');

        // Structured SI preview for `15 pJ/m`
        const preview = buildStructuredSiPreview(1.5e-11, 'J/m');
        assert.ok(preview !== null);
        assert.equal(preview.mantissa, '1.5');
        assert.equal(preview.exponent, -11);
        assert.equal(preview.siUnit, 'J/m');
        assert.equal(preview.copyText, '1.5e-11');
        assert.equal(preview.plainText, '= 1.5 x 10^-11 J/m');

        // Light-DOM VNodes (`<Bi />`, `<UnitLabel />`, `<SiPreviewText />`)
        assert.throws(() => biCopy('Bad \u2014 dash', '无破折号'));
        const copy = biCopy('Exchange Stiffness', '交换刚度');
        assert.equal(pickBilingual(copy, 'en'), 'Exchange Stiffness');
        assert.equal(pickBilingual(copy, 'zh-CN'), '交换刚度');
        const biVNode = Bi({ text: copy });
        assert.ok(biVNode !== null && typeof biVNode === 'object');
        const unitVNode = UnitLabel({ unit: 'kJ/m^3' });
        assert.ok(unitVNode !== null);
        const previewVNode = SiPreviewText({ preview });
        assert.ok(previewVNode !== null);
    });
});

describe('Two-Tier Execution, Stale-Result Guard & Transparent Nz = 1 / Wall-Angle Mesh Health', () => {
    it('bypasses false Nz = 1 vertical dz penalties while keeping 0.50 * l_min vs 20 deg wall-angle warnings transparent', async () => {
        const store = createCalculatorStore();

        // Set up an Nz = 1 single-layer thin film where dz = 25 nm >> l_ex (~5.7 nm), but dx = dy = 1.5 nm < 0.5 * l_min
        store.fields.M_s.setSiValue(8.0e5);
        store.fields.A_ex.setSiValue(1.3e-11);
        store.fields.K_u1.setSiValue(0);
        store.fields.D_ind.setSiValue(0);
        store.fields.Nx.setSiValue(128);
        store.fields.Ny.setSiValue(128);
        store.fields.Nz.setSiValue(1);
        store.fields.dx.setSiValue(1.5e-9);
        store.fields.dy.setSiValue(1.5e-9);
        store.fields.dz.setSiValue(25e-9);

        const mh = store.meshHealth.value;
        assert.ok(mh !== null && mh.valid);
        assert.equal(mh.isSingle2DLayer, true);
        assert.equal(mh.raw.resolutionGrade, 'fail'); // Raw 3D max(dx,dy,dz) penalized by 25 nm
        assert.equal(mh.activeVerticalCell.value, 0);
        assert.equal(mh.activeGrade, 'pass');
        assert.equal(mh.nz1VerticalPenaltyBypassed, true);
        assert.ok(mh.transparencyNote !== null);

        // Now load Huang et al. (2026) Fe3GaTe2 300 K (`300 x 300 x 15`, `4 x 4 x 4 nm^3` finite 3D slab, open PBC)
        await store.applyMaterialsPresetCleanAsync('fe3gate2-300k-huang-2026-synapse-sim');
        assert.equal(store.demagOverrideMode.value, 'auto');
        assert.equal(store.demagMode.value, 'aharoni-prism');
        const huangMh = store.meshHealth.value;
        assert.ok(huangMh !== null && huangMh.valid);
        assert.equal(huangMh.activeGrade, 'warn'); // 3D prism Delta_eff = 7.81 nm -> 4 nm / 7.81 nm = 0.512 (marginal 0.50..0.75)
        assert.equal(huangMh.wallAngleStatus, 'undersampled'); // activeGrade === 'warn' + 29.4 deg > 20 deg
        assert.equal(store.thickFlake1DCaveat.value.triggered, true); // t = 60 nm > l_ex = 9.19 nm

        // Enabling lateral PBC switches Auto (from PBC) to Infinite Thin Film (`Delta_eff = 8.214 nm -> 0.487 < 0.50 -> 'pass'`)
        store.fields.PBC_x.setSiValue(4);
        store.fields.PBC_y.setSiValue(4);
        assert.equal(store.demagOverrideMode.value, 'auto');
        assert.equal(store.demagMode.value, 'thin-film');
        assert.equal(store.meshHealth.value?.activeGrade, 'pass');
        assert.equal(store.meshHealth.value?.wallAngleStatus, 'refinement-advisory');

        store.dispose();
    });

    it('tracks deterministic Tier-2 stale state (`isStale` + `changedKeys`) without wiping committed plots', () => {
        const store = createCalculatorStore();
        assert.equal(store.committedPlots.value, null);
        assert.equal(store.plotsStaleGuard.isStale.value, false);

        const plots = store.commitTier2Plots();
        assert.ok(plots !== null);
        assert.equal(plots.domainWall.valid, true);
        assert.equal(store.plotsStaleGuard.isStale.value, false);
        assert.deepEqual(store.plotsStaleGuard.changedKeys.value, []);

        // Mutate live inputs after committing Tier-2 calculation
        const origAex = store.fields.A_ex.siValue.value!;
        const origDx = store.fields.dx.siValue.value!;
        store.fields.A_ex.setSiValue(2.0e-11);
        store.fields.dx.setSiValue(2.0e-9);

        // Committed plots MUST remain intact (never wiped prematurely)
        assert.strictEqual(store.committedPlots.value, plots);
        assert.equal(store.plotsStaleGuard.isStale.value, true);
        assert.deepEqual(store.plotsStaleGuard.changedKeys.value, ['A_ex', 'dx']);

        // Reverting parameters back to committed values deterministically clears `isStale`
        store.fields.A_ex.setSiValue(origAex);
        store.fields.dx.setSiValue(origDx);
        assert.equal(store.plotsStaleGuard.isStale.value, false);
        assert.deepEqual(store.plotsStaleGuard.changedKeys.value, []);

        store.dispose();
    });
});

describe('Materials Explorer Multi-Hop Partial-Fill, Zero-Confirmation Gate & BLS Sign Toggle', () => {
    it('preserves frozen catalog integrity, multi-hop carried-over field highlights, and explicit zero-assumption confirmation', async () => {
        const catalog = await loadMaterialsExplorerCatalogAsync();
        assert.equal(catalog.presetList.length, 33);
        assert.equal(catalog.regimeIds.length, 6);

        const metaxasPreset = catalog.presets['pt-co-300k-metaxas-2007-0p5nm'];
        assert.equal(Object.isFrozen(metaxasPreset), true);
        assert.equal(Object.isFrozen(metaxasPreset.params), true);
        assert.equal(metaxasPreset.params.D, null);

        const store = createCalculatorStore();

        // 1. Clean load of partial preset (`D` is unmeasured `null`) onto empty form
        await store.applyMaterialsPresetCleanAsync('pt-co-300k-metaxas-2007-0p5nm');
        assert.equal(store.singleSourcePresetId.value, 'pt-co-300k-metaxas-2007-0p5nm');
        assert.deepEqual(store.carriedOverFields.value, []);
        assert.equal(store.unmeasuredFields.value.includes('D'), true);
        assert.equal(store.fields.D_ind.siValue.value, null);
        assert.equal(store.fields.D_bulk.siValue.value, null);

        // Must NOT silently coerce `D = null` to `0` before explicit confirmation
        assert.equal(store.promotionReadiness.coreStatics.value.ready, false);
        assert.deepEqual(store.promotionReadiness.coreStatics.value.unconfirmedZeroFields, ['D']);
        assert.equal(store.coreStatics.value, null);

        // Explicit user confirmation unlocks statics with D = 0
        store.confirmAssumptions({ assumeZeroDmi: true });
        assert.equal(store.promotionReadiness.coreStatics.value.ready, true);
        const unlockedStatics = store.coreStatics.peek();
        assert.ok(unlockedStatics !== null && unlockedStatics.valid);

        // 2. Multi-hop partial overlay:
        // Hop A: Load complete Sampaio 2013 cleanly (`D = 4.0 mJ/m^2`)
        await store.applyMaterialsPresetCleanAsync('pt-co-300k-sampaio-2013');
        assert.equal(store.singleSourcePresetId.peek(), 'pt-co-300k-sampaio-2013');
        assert.equal(store.fields.D_ind.siValue.peek(), 4.0e-3);

        // Hop B: Overlay Metaxas 2007 (`D` is `null`) onto Sampaio 2013 -> `D` carried over & badge cleared!
        await store.applyMaterialsPresetAsync('pt-co-300k-metaxas-2007-0p5nm');
        assert.equal(store.singleSourcePresetId.peek(), null);
        assert.equal(store.fields.D_ind.siValue.peek(), 4.0e-3);
        assert.equal(store.carriedOverFields.peek().includes('D'), true);

        // Hop C: Overlay Lee 2025 bulk Fe3GaTe2 (`A_ex`, `D`, `alpha`, `g_factor`, `thickness_m` are `null`; `M_s`, `K_u1`, `temperature_K` measured)
        await store.applyMaterialsPresetAsync('fe3gate2-300k-lee-2025-bulk-exp');
        assert.equal(store.singleSourcePresetId.peek(), null);
        assert.equal(store.carriedOverFields.peek().includes('D'), true);
        assert.equal(store.carriedOverFields.peek().includes('A_ex'), true);
        assert.equal(store.carriedOverFields.peek().includes('alpha'), true);

        // Manual user edit of `D_ind` clears `'D'` from `carriedOverFields`
        store.fields.D_ind.onInput('1.2');
        assert.equal(store.carriedOverFields.peek().includes('D'), false);
        assert.equal(store.carriedOverFields.peek().includes('A_ex'), true);

        // Reset form clears all carried-over highlights
        store.resetFormToEmpty();
        assert.deepEqual(store.carriedOverFields.peek(), []);

        // 3. Magnitude-only |D| confirmation gate (`zhang-2024-ltem`) preserved even across partial hops
        await store.applyMaterialsPresetCleanAsync('fe3gate2-300k-zhang-2024-ltem');
        assert.equal(store.chiralityPreview.value.requiresExplicitSignConfirmation, true);
        await store.applyMaterialsPresetAsync('fe3gate2-300k-lee-2025-bulk-exp');
        assert.equal(store.chiralityPreview.value.requiresExplicitSignConfirmation, true);
        store.confirmAssumptions({ magnitudeSign: -1 });
        assert.equal(store.chiralityPreview.value.requiresExplicitSignConfirmation, false);

        store.dispose();
    });

    it('toggles BLS (`D < 0`) vs MuMax3 (`Dind > 0`) Lifshitz sign convention with live outward/inward Neel chirality preview and g != 2 Zhang-Li warning', async () => {
        const store = createCalculatorStore();
        await store.applyMaterialsPresetCleanAsync('pt-co-300k-belmeguenai-2015-0p6nm');

        // Belmeguenai 2015 reports BLS D = -2.71 mJ/m^2 and g = 2.17
        assert.equal(store.fields.D_ind.siValue.value, -2.71e-3);
        assert.equal(store.fields.g_factor.siValue.value, 2.17);

        // Default MuMax3 Lifshitz mode: Dind = -2.71 mJ/m^2 -> -z core is inward Neel (`gamma_h = pi`)
        assert.equal(store.chiralityPreview.value.effectiveMuMax3Dind, -2.71e-3);
        assert.equal(store.chiralityPreview.value.neelDirection, 'inward');
        assert.equal(store.chiralityPreview.value.cycloidHandedness, 'right-handed');

        // Switch to BLS Cycloid Literature convention -> Dind = +2.71 mJ/m^2 -> -z core is outward Neel (`gamma_h = 0`)
        store.setDmiSignConvention('bls-cycloid');
        assert.equal(store.fields.D_ind.siValue.value, -2.71e-3); // Literature value never mutated!
        assert.equal(store.chiralityPreview.value.effectiveMuMax3Dind, 2.71e-3);
        assert.equal(store.chiralityPreview.value.neelDirection, 'outward');
        assert.equal(store.chiralityPreview.value.equilibriumHelicityRad, 0);
        assert.equal(store.chiralityPreview.value.cycloidHandedness, 'left-handed');

        // Flipping core polarity to +1 (+z core) flips radial direction to inward while staying left-handed cycloid
        const plusZPreview = computeNeelChiralityPreview({
            rawD_ind: -2.71e-3,
            conventionMode: 'bls-cycloid',
            corePolarity: 1,
        });
        assert.equal(plusZPreview.neelDirection, 'inward');
        assert.equal(plusZPreview.cycloidHandedness, 'left-handed');

        // Enable Zhang-Li STT with g = 2.17 -> triggers g != 2 drift-velocity mismatch warning (+8.50%)
        store.enableZhangLi.value = true;
        const zlWarn = store.zhangLiGFactorWarning.value;
        assert.equal(zlWarn.triggered, true);
        assert.equal(zlWarn.severity, 'warning');
        assert.ok(
            zlWarn.relativeDriftVelocityOffset !== null &&
                Math.abs(zlWarn.relativeDriftVelocityOffset - 0.085) < 1e-12,
        );

        // SOT thickness mismatch warning check
        const sotMismatch = evaluateSotThicknessMismatch({
            enableSot: true,
            t_FM: 5e-9,
            Nz: 15,
            dz: 4e-9,
        });
        assert.equal(sotMismatch.triggered, true);
        assert.ok(
            sotMismatch.ratioMeshOverSot !== null &&
                Math.abs(sotMismatch.ratioMeshOverSot - 12) < 1e-12,
        );

        store.dispose();
    });
});

describe('Lazy Backend Coverage (.mx3 Guided Repair, SQUID/VSM, Dynamics, Spintronics, Thermal, Multiscale, Topology Cap)', () => {
    it('executes lazy-loaded Stage 1 & Stage 2 engines and applies one-click Guided Mesh Advisor .mx3 repairs', async () => {
        // 1. Local .mx3 parser + Guided Mesh Advisor one-click script repair (including same-line & inline comments)
        const coarseMx3 = [
            '// Coarse non-7-smooth mesh test',
            'SetGridsize(101, 103, 1) // non-7-smooth primes',
            'SetCellsize(12e-9, 12e-9, 2e-9)',
            'Msat = 800e3',
            'Aex = 13e-12',
            'alpha = 0.02',
        ].join('\n');

        const report = await analyzeMx3ScriptAsync(coarseMx3);
        assert.ok(report.guidedMeshAdvisor?.triggered);
        const repaired = applyGuidedMeshRepairToScript(coarseMx3, report);
        assert.equal(repaired.repaired, true);
        assert.equal(repaired.script.includes('// non-7-smooth primes'), true);

        const rechecked = await analyzeMx3ScriptAsync(repaired.script);
        assert.equal(rechecked.mesh?.cufft.allSmooth, true);
        assert.equal(rechecked.mesh?.resolutionGrade, 'pass');

        // 2. SQUID / VSM 118-element formula parser & magnetometry converter
        const fgtFormula = await parseChemicalFormulaAsync('Fe3GaTe2');
        assert.equal(fgtFormula.valid, true);
        const expConv = await convertExperimentalMagnetizationAsync({
            formula: 'Fe3GaTe2',
            n_mag: 3,
            Z_fu: 2,
            V_uc_A3: 235.4,
            M_mass_emu_g: 42.5,
        });
        assert.equal(expConv.valid, true);
        assert.equal(expConv.M_s_A_m.status, 'ok');
        assertNoNonFiniteOrNegZero(expConv);

        // 3. Secondary Stage 1 lazy modules (dynamics, spintronics, thermal, multiscale)
        const dyn = await runDynamicsAsync({
            M_s: 8e5,
            A_ex: 1.3e-11,
            K_u1: 0,
            B_ext: 0.1,
            alpha: 0.01,
            geometry: 'IP',
        });
        assert.equal(dyn.valid, true);

        const sot = await runSotAsync({
            M_s: 5.8e5,
            t_FM: 0.6e-9,
            J: 1e11,
            theta_SH: 0.1,
        });
        assert.equal(sot.valid, true);

        const zl = await runZhangLiAsync({
            M_s: 8e5,
            J: 1e12,
            Pol: 0.5,
            gamma: { mode: 'g-factor', g: 2.17 },
        });
        assert.equal(zl.valid, true);

        const therm = await runThermalFluctuationsAsync({
            T: 300,
            V_cell: 8e-27,
            K_eff: 2e5,
            M_s: 3.76e5,
            alpha: 0.02,
            dt: 1e-13,
        });
        assert.equal(therm.valid, true);

        const cc = await runCallenCallenAsync({
            reference: { M_s: 3.76e5, A_ex: 7.5e-12, K_u1: 2.0e5, D_ind: 1.07e-3 },
            m: 0.7,
        });
        assert.equal(cc.valid, true);
        assert.equal(cc.statics.chiralRegime, 'spontaneous-chiral-stripe');

        const atom = await runAtomisticToContinuumAsync({
            lattice: 'honeycomb',
            convention: 'half-sum',
            J_J: 1.6e-21,
            d_J: 1.6e-22,
            k_u_J: 3.2e-23,
            mu_s_bohr: 2.0,
            a: 0.24e-9,
            t_z: 0.8e-9,
        });
        assert.equal(atom.valid, true);

        // 4. Interactive Topology controller capping grids > 256 x 256
        const clamped = clampInteractiveTopologyGrid({
            Nx: 512,
            Ny: 1024,
            Lx: 100e-9,
            Ly: 100e-9,
        });
        assert.equal(clamped.wasClamped, true);
        assert.equal(clamped.grid.Nx, 256);
        assert.equal(clamped.grid.Ny, 256);

        const topo = await analyzeInteractiveTopologyAsync({
            ansatz: {
                polarity: -1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 15e-9,
            },
            grid: {
                Nx: 300,
                Ny: 300,
                Lx: 120e-9,
                Ly: 120e-9,
            },
        });
        assert.equal(topo.gridClamp?.wasClamped, true);
        assert.equal(topo.sampledGrid?.Nx, 256);
        assert.equal(topo.evaluation.analytical.Q.value, -1);
        assert.ok(
            topo.evaluation.discretization?.Q_BL.value !== null &&
                Math.abs(topo.evaluation.discretization!.Q_BL.value + 1) < 1e-2,
        );
        assert.equal(topo.evaluation.ltem?.visibility, 'invisible');
    });
});

describe('Browser Runtime, Permalink Codec (Preserving history.state), A/B Snapshots & Exporters', () => {
    it('watches <html lang data-theme> via MutationObserver, manages wideView, and restores max-w-6xl on astro:before-swap', () => {
        const attrs = new Map<string, string>([
            ['lang', 'en'],
            ['data-theme', 'light'],
        ]);
        const shellClasses = new Set<string>([DESIGN_CONTRACT.defaultContainerMaxWidthClass]);
        const listeners = new Map<string, Set<() => void>>();
        let observerCallback: (() => void) | null = null;
        let observerDisconnected = false;

        const rootEl: HtmlElementLike = {
            getAttribute: (n) => attrs.get(n) ?? null,
            setAttribute: (n, v) => {
                attrs.set(n, v);
            },
            removeAttribute: (n) => {
                attrs.delete(n);
            },
        };
        const shellEl: HtmlElementLike = {
            getAttribute: () => null,
            setAttribute: () => {},
            removeAttribute: () => {},
            classList: {
                contains: (t) => shellClasses.has(t),
                add: (...tokens) => tokens.forEach((t) => shellClasses.add(t)),
                remove: (...tokens) => tokens.forEach((t) => shellClasses.delete(t)),
            },
        };
        const mockDoc: DocumentLike = {
            documentElement: rootEl,
            querySelector: () => shellEl,
            addEventListener: (type, fn) => {
                if (!listeners.has(type)) listeners.set(type, new Set());
                listeners.get(type)!.add(fn);
            },
            removeEventListener: (type, fn) => {
                listeners.get(type)?.delete(fn);
            },
        };

        const runtime = createBrowserRuntime();
        const handle = runtime.mount({
            documentRef: mockDoc,
            observerFactory: (cb): MutationObserverLike => {
                observerCallback = cb;
                return {
                    observe: () => {},
                    disconnect: () => {
                        observerDisconnected = true;
                    },
                };
            },
        });

        assert.equal(handle.locale.value, 'en');
        assert.equal(handle.theme.value, 'light');

        // Simulate navbar language + theme toggle on <html>
        attrs.set('lang', 'zh-CN');
        attrs.set('data-theme', 'dark');
        observerCallback!();
        assert.equal(handle.locale.value, 'zh-CN');
        assert.equal(handle.theme.value, 'dark');

        // Toggle wideView -> expands container to max-w-[90rem]
        handle.wideView.value = true;
        assert.equal(attrs.get(DESIGN_CONTRACT.wideViewHtmlAttribute), 'true');
        assert.equal(shellClasses.has(DESIGN_CONTRACT.wideViewContainerMaxWidthClass), true);
        assert.equal(shellClasses.has(DESIGN_CONTRACT.defaultContainerMaxWidthClass), false);

        // Simulate `<ClientRouter />` `astro:before-swap` -> must restore `max-w-6xl` (0 px jump!) and disconnect observer
        for (const fn of listeners.get('astro:before-swap') ?? []) {
            fn();
        }
        assert.equal(observerDisconnected, true);
        assert.equal(attrs.has(DESIGN_CONTRACT.wideViewHtmlAttribute), false);
        assert.equal(shellClasses.has(DESIGN_CONTRACT.defaultContainerMaxWidthClass), true);
    });

    it('round-trips compact v=1 permalinks (including Unmeasured `~` nulls), blocks citation spoofing, and strictly preserves history.state', async () => {
        const query = encodePermalinkQuery(
            {
                presetId: 'pt-co-300k-metaxas-2007-0p5nm',
                unitSystem: 'si',
                dmiConvention: 'bls-cycloid',
                fields: {
                    M_s: 6.4e5,
                    A_ex: 1.5e-11,
                    D_ind: null,
                },
            },
            { existingSearch: '?utm_source=arxiv&ms=1' },
        );

        assert.equal(query.includes(`v=${PERMALINK_SCHEMA_VERSION}`), true);
        assert.equal(query.includes('utm_source=arxiv'), true);
        assert.equal(query.includes(`di=${PERMALINK_NULL_SENTINEL}`), true);

        const decoded = decodePermalinkQuery(query);
        assert.equal(decoded.ok, true);
        if (decoded.ok) {
            assert.equal(decoded.payload.unitSystem, 'si');
            assert.equal(decoded.payload.dmiConvention, 'bls-cycloid');
            assert.equal(decoded.payload.fields.D_ind, null);
            assert.equal(decoded.payload.fields.A_ex, 1.5e-11);
        }

        // Unsupported future version rejected cleanly
        const v99 = decodePermalinkQuery('?v=99&ms=5e5');
        assert.equal(v99.ok, false);

        // Tampered preset URL must NOT display single-source badge when hydrated
        const store = createCalculatorStore();
        await store.applyMaterialsPresetCleanAsync('pt-co-300k-sampaio-2013');
        const genuinePermalink = store.encodePermalink();

        const restoredClean = createCalculatorStore();
        await restoredClean.hydratePermalinkAsync(genuinePermalink);
        assert.equal(restoredClean.singleSourcePresetId.value, 'pt-co-300k-sampaio-2013');

        const tamperedPermalink = genuinePermalink.replace('ms=580000', 'ms=999000');
        const restoredTampered = createCalculatorStore();
        await restoredTampered.hydratePermalinkAsync(tamperedPermalink);
        assert.equal(restoredTampered.singleSourcePresetId.value, null);

        // CRITICAL `<ClientRouter />` test: `history.replaceState(history.state, '', nextUrl)`
        const clientRouterHistoryState = Object.freeze({
            index: 7,
            scrollX: 0,
            scrollY: 512,
            key: 'astro-transition-token',
        });
        let capturedFirstArg: unknown = undefined;
        let capturedUrlArg: string | URL | null | undefined = undefined;

        const nextUrl = writePermalinkToHistory(
            {
                unitSystem: 'engineering',
                fields: { A_ex: 1.5e-11 },
            },
            {
                historyRef: {
                    state: clientRouterHistoryState,
                    replaceState(data, _unused, url) {
                        capturedFirstArg = data;
                        capturedUrlArg = url;
                    },
                },
                locationRef: {
                    pathname: '/calculator',
                    search: '?utm_medium=referral',
                    hash: '#statics',
                },
            },
        );

        assert.strictEqual(capturedFirstArg, clientRouterHistoryState);
        assert.equal(
            capturedUrlArg,
            '/calculator?utm_medium=referral&v=1&u=eng&a=1.5e-11#statics',
        );
        assert.equal(nextUrl, capturedUrlArg);

        store.dispose();
        restoredClean.dispose();
        restoredTampered.dispose();
    });

    it('pins A/B localStorage snapshots, computes finite deltas (including zero baseline), and exports .mx3/MD/LaTeX/JSON/.svg safely', async () => {
        const memMap = new Map<string, string>();
        const memStorage: StorageLike = {
            getItem: (k) => memMap.get(k) ?? null,
            setItem: (k, v) => {
                memMap.set(k, v);
            },
            removeItem: (k) => {
                memMap.delete(k);
            },
        };

        const store = createCalculatorStore({ storage: memStorage });
        const snapA = store.pinCurrentSnapshot('A', 'Pt/Co Baseline');
        assert.equal(snapA.slot, 'A');

        // Increase A_ex from 15 pJ/m to 30 pJ/m -> l_ex increases by sqrt(2) (+41.421%)
        store.fields.A_ex.setSiValue(3.0e-11);
        const cmp = store.activeSnapshotComparison.value;
        assert.ok(cmp !== null);
        assert.equal(cmp.inputDeltas.A_ex?.percentDelta, 100);
        assert.ok(
            cmp.outputDeltas.l_ex?.relDelta !== null &&
                Math.abs(cmp.outputDeltas.l_ex!.relDelta - (Math.SQRT2 - 1)) < 1e-10,
        );
        // Zero baseline delta (`D_bulk`: 0 -> 1e-3) must NOT produce Infinity or NaN
        const zeroBaseDelta = computeQuantityDelta(
            { value: 0, status: 'ok' },
            { value: 1e-3, status: 'ok' },
        );
        assert.equal(zeroBaseDelta.comparable, true);
        assert.equal(zeroBaseDelta.absDelta, 1e-3);
        assert.equal(zeroBaseDelta.relDelta, null);
        assert.equal(zeroBaseDelta.zeroBaselineNonZeroDelta, true);
        assertNoNonFiniteOrNegZero(cmp);

        // Hydrate fresh snapshot manager from storage
        const mgr2 = createSnapshotManager({ storage: memStorage });
        mgr2.hydrateFromStorage();
        assert.equal(mgr2.slotA.value?.label, 'Pt/Co Baseline');

        // Exporters: .mx3, Markdown, LaTeX, JSON, Publication .svg
        const mx3Export = await formatMx3ExportAsync({
            dmiConvention: 'bls-cycloid',
            presetId: 'pt-co-300k-belmeguenai-2015-0p6nm',
            assumedDefaults: ['D=0'],
            codegenInput: {
                grid: { Nx: 128, Ny: 128, Nz: 1, dx: 1e-9, dy: 1e-9, dz: 0.6e-9 },
                material: {
                    M_s: 1.07e6,
                    A_ex: 1.6e-11,
                    K_u1: 1.35e6,
                    D_ind: -2.71e-3,
                    alpha: 0.1,
                    gamma: { mode: 'g-factor', g: 2.17 },
                },
                zhangLi: {
                    J_vec: [1e11, 0, 0],
                    Pol: 0.5,
                },
            },
        });
        assert.equal(mx3Export.valid, true);
        assert.equal(mx3Export.effectiveDind, 2.71e-3);
        assert.equal(
            mx3Export.script.startsWith(
                '// Generated by Micromagnetic & MuMax3 Calculator (https://peiyucai.com/calculator)\n',
            ),
            true,
        );
        assert.equal(mx3Export.script.includes('Dind = 0.00271'), true);
        assert.equal(mx3Export.script.includes('Zhang-Li g-factor note'), true);

        const bundle = {
            title: 'Test & 100% Export_Check',
            generatedAtISO: '2026-12-26T00:00:00.000Z',
            presetId: 'pt-co-300k-sampaio-2013',
            fields: {
                M_s: 5.8e5,
                A_ex: 1.5e-11,
                K_u1: 8.0e5,
                D_ind: null,
            },
            statics: store.coreStatics.value,
            meshHealth: store.meshHealth.value,
        };

        const md = formatMarkdownExport(bundle);
        assert.equal(md.includes('\u2014'), false);
        assert.equal(md.includes('| `D_ind` | Unmeasured | Unmeasured |'), true);

        const tex = formatLatexExport(bundle);
        assert.equal(tex.includes('\\toprule'), true);
        assert.equal(tex.includes('Test \\& 100\\% Export\\_Check'), true);

        const jsonStr = formatJsonExport(bundle);
        const parsedJson = JSON.parse(jsonStr) as Record<string, unknown>;
        assert.equal(parsedJson.schemaVersion, '1.0.0');
        assertNoNonFiniteOrNegZero(parsedJson);

        const dwPlot = buildDomainWallPlot({ Delta_m: 5e-9, dx_m: 1e-9 });
        const domSvg = renderSvgPlotToString(dwPlot, {
            xmlDeclaration: false,
            includeBackgroundRect: false,
            palette: CSS_VAR_SVG_PALETTE,
        });
        assert.equal(domSvg.includes('var(--accent)'), true);

        const pubSvg = serializePublicationSvg(dwPlot);
        assert.equal(pubSvg.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), true);
        assert.equal(pubSvg.includes('var(--'), false);
        assert.equal(pubSvg.includes(PUBLICATION_LIGHT_SVG_PALETTE.accent), true);

        // `<ClientRouter />` download guard: `download` attribute MUST exist BEFORE `.click()` executes
        let downloadAttrAtClickMoment: string | null = null;
        let revokedUrl: string | null = null;
        const attrsOnAnchor = new Map<string, string>();
        const mockAnchor: DownloadAnchorLike = {
            href: '',
            download: '',
            rel: '',
            setAttribute(name, val) {
                attrsOnAnchor.set(name, val);
            },
            getAttribute(name) {
                return attrsOnAnchor.get(name) ?? null;
            },
            click() {
                downloadAttrAtClickMoment = attrsOnAnchor.get('download') ?? null;
            },
        };

        const dl = downloadBlobSafe({
            content: pubSvg,
            filename: 'domain wall:plot?.svg',
            mimeType: 'image/svg+xml',
            adapters: {
                createAnchor: () => mockAnchor,
                appendAnchor: () => {},
                removeAnchor: () => {},
                createObjectUrl: () => 'blob:https://peiyucai.com/mock-uuid',
                revokeObjectUrl: (u) => {
                    revokedUrl = u;
                },
                scheduleRevoke: (fn) => fn(),
            },
        });

        assert.equal(dl.triggered, true);
        assert.equal(downloadAttrAtClickMoment, 'domain_wall_plot_.svg');
        assert.equal(revokedUrl, 'blob:https://peiyucai.com/mock-uuid');

        store.dispose();
    });
});

describe('Pure-TS 1D SVG Plot Engine, HiDPI Canvas 2D Spin/L-TEM Painters & Skyrmion Web Worker', () => {
    it('generates finite, zero-NaN geometry across all 1D SVG plots and edge cases', () => {
        const dw = buildDomainWallPlot({ Delta_m: 8.2e-9, dx_m: 2e-9 });
        assert.equal(dw.valid, true);
        assert.ok(dw.gridlines.some((g) => g.kind === 'dx-cell'));
        assertNoNonFiniteOrNegZero(dw);

        const dwEmpty = buildDomainWallPlot({ Delta_m: null });
        assert.equal(dwEmpty.valid, false);
        assertNoNonFiniteOrNegZero(dwEmpty);

        const fmr = buildKittelFmrPlot({ B_Keff_T: 0.45, activeB_ext_T: 0.2 });
        assert.equal(fmr.valid, true);
        assert.equal(fmr.series.length, 2);
        assertNoNonFiniteOrNegZero(fmr);

        const sw = buildStonerWohlfarthPlot({ B_Keff_T: 0.8, activeThetaDeg: 30 });
        assert.equal(sw.valid, true);
        assertNoNonFiniteOrNegZero(sw);

        const swAstroid = buildStonerWohlfarthAstroidPlot({ B_Keff_T: 0.8 });
        assert.equal(swAstroid.valid, true);
        assertNoNonFiniteOrNegZero(swAstroid);

        // Callen-Callen plot on Huang et al. (2026) baseline detects kappa(m) = 1 chiral stripe crossover!
        const ccPlot = buildCallenCallenPlot({
            reference: {
                M_s: 3.76e5,
                A_ex: 7.5e-12,
                K_u1: 2.0e5,
                D_ind: 1.07e-3,
            },
            activeM: 0.7,
        });
        assert.equal(ccPlot.valid, true);
        assert.ok(ccPlot.markers.some((m) => m.id === 'kappa-crossover'));
        assertNoNonFiniteOrNegZero(ccPlot);
    });

    it('renders HiDPI Canvas 2D spin textures & zero-tilt Fresnel L-TEM (invisible Neel vs visible Bloch/antiskyrmion)', async () => {
        // 1. Pure Neel skyrmion (m = +1, gamma_h = 0) -> curl-free in-plane magnetization -> invisible at zero tilt
        const neelTopo = await analyzeInteractiveTopologyAsync({
            ansatz: {
                polarity: -1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 18e-9,
            },
            grid: { Nx: 64, Ny: 64, Lx: 100e-9, Ly: 100e-9 },
        });
        // 2. Pure Bloch skyrmion (m = +1, gamma_h = pi/2) -> strong axisymmetric Fresnel spot/ring
        const blochTopo = await analyzeInteractiveTopologyAsync({
            ansatz: {
                polarity: -1,
                vorticity: 1,
                helicityRad: Math.PI / 2,
                characteristicRadius: 18e-9,
            },
            grid: { Nx: 64, Ny: 64, Lx: 100e-9, Ly: 100e-9 },
        });
        // 3. Antiskyrmion (m = -1, gamma_h = 0) -> strong quadrupolar four-lobe cloverleaf
        const antiTopo = await analyzeInteractiveTopologyAsync({
            ansatz: {
                polarity: -1,
                vorticity: -1,
                helicityRad: 0,
                characteristicRadius: 18e-9,
            },
            grid: { Nx: 64, Ny: 64, Lx: 100e-9, Ly: 100e-9 },
        });

        assert.ok(neelTopo.sampledGrid && blochTopo.sampledGrid && antiTopo.sampledGrid);

        // Color wheel endpoints: mz = -1 -> black, mz = +1 -> white, (+1, 0, 0) -> pure red
        assert.deepEqual(spinToRgb(0, 0, -1), { r: 0, g: 0, b: 0 });
        assert.deepEqual(spinToRgb(0, 0, 1), { r: 255, g: 255, b: 255 });
        assert.deepEqual(spinToRgb(1, 0, 0), { r: 255, g: 0, b: 0 });

        const spinRgba = computeSpinTextureRgbaBuffer(neelTopo.sampledGrid);
        assert.equal(spinRgba.data.length, 64 * 64 * 4);

        const arrows = computeQuiverArrows(neelTopo.sampledGrid, 320, 320);
        assert.ok(arrows.length > 20);
        assertNoNonFiniteOrNegZero(arrows);

        const neelLtem = computeFresnelLtemRgbaBuffer(neelTopo.sampledGrid, {
            characteristicLength_m: 18e-9,
        });
        const blochLtem = computeFresnelLtemRgbaBuffer(blochTopo.sampledGrid, {
            characteristicLength_m: 18e-9,
        });
        const antiLtem = computeFresnelLtemRgbaBuffer(antiTopo.sampledGrid, {
            characteristicLength_m: 18e-9,
        });

        assert.ok(
            neelLtem.maxGrayDeviation <= 1,
            `Expected curl-free Neel skyrmion to have near-zero Fresnel L-TEM deviation, got ${neelLtem.maxGrayDeviation}`,
        );
        assert.ok(
            blochLtem.maxGrayDeviation >= 80,
            `Expected Bloch skyrmion to produce strong Fresnel L-TEM contrast, got ${blochLtem.maxGrayDeviation}`,
        );
        assert.ok(
            antiLtem.maxGrayDeviation >= 80,
            `Expected antiskyrmion to produce strong quadrupolar Fresnel contrast, got ${antiLtem.maxGrayDeviation}`,
        );

        // HiDPI Canvas 2D painter verification (`dpr = 2`)
        let appliedTransform: number[] = [];
        let strokeCalls = 0;
        const mockCtx: Canvas2DContextLike = {
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 1,
            lineCap: 'butt',
            lineJoin: 'miter',
            setTransform(a, b, c, d, e, f) {
                appliedTransform = [a, b, c, d, e, f];
            },
            clearRect() {},
            fillRect() {},
            beginPath() {},
            moveTo() {},
            lineTo() {},
            stroke() {
                strokeCalls++;
            },
        };
        const mockCanvas: CanvasElementLike = {
            width: 0,
            height: 0,
            style: {},
            getContext: () => mockCtx,
        };

        const spinMetrics = paintSpinTextureCanvas(mockCanvas, blochTopo.sampledGrid, {
            cssWidth: 300,
            cssHeight: 300,
            devicePixelRatio: 2,
        });
        assert.equal(spinMetrics.painted, true);
        assert.equal(mockCanvas.width, 600);
        assert.equal(mockCanvas.height, 600);
        assert.equal(mockCanvas.style?.width, '300px');
        assert.deepEqual(appliedTransform, [2, 0, 0, 2, 0, 0]);
        assert.ok(spinMetrics.quiverArrowCount > 20);
        assert.equal(strokeCalls, spinMetrics.quiverArrowCount * 2);

        const ltemMetrics = paintFresnelLtemCanvas(mockCanvas, blochTopo.sampledGrid, {
            cssWidth: 300,
            cssHeight: 300,
            devicePixelRatio: 2,
            characteristicLength_m: 18e-9,
        });
        assert.equal(ltemMetrics.painted, true);
        assert.ok(ltemMetrics.maxGrayDeviation >= 80);
    });

    it('pre-samples all bistable skyrmion branches inside worker, switches branches in 0 ms, and supports real mid-solve terminate() cancellation + respawn', async () => {
        // Known bistable DMI + dipolar skyrmion parameter tuple (coexisting small DMI & large dipolar minima)
        const bistableInput = {
            A: 1.0e-11,
            K_u: 1.073e6,
            M_s: 1.3e6,
            t: 3.0e-9,
            D_ind: 1.75e-3,
            D_bulk: 0,
            B_z: 0.032,
            polarity: -1 as const,
            helicityMode: 'neel' as const,
        };

        const directWorkerResp = processSkyrmionWorkerRequest({
            type: 'solve',
            requestId: 1,
            input: bistableInput,
        });
        assert.equal(directWorkerResp.type, 'result');

        // Also test client lifecycle: spawn -> mid-solve cancel (`terminate()`) -> lazy respawn -> bistable branch switch -> `astro:before-swap` disposal
        let spawnCount = 0;
        let terminateCount = 0;
        let holdNextResponse = true;
        let pendingDeferredDispatch: (() => void) | null = null;
        const swapListeners = new Set<() => void>();

        const client = createSkyrmionWorkerClient({
            swapEventTarget: {
                addEventListener(_t, fn) {
                    swapListeners.add(fn);
                },
                removeEventListener(_t, fn) {
                    swapListeners.delete(fn);
                },
            },
            workerFactory(): WorkerPortLike {
                spawnCount++;
                let terminated = false;
                const port: WorkerPortLike = {
                    onmessage: null,
                    onerror: null,
                    postMessage(req: SkyrmionWorkerRequest) {
                        const deliver = () => {
                            if (terminated) return;
                            const resp: SkyrmionWorkerResponse = processSkyrmionWorkerRequest(req);
                            port.onmessage?.({ data: resp });
                        };
                        if (holdNextResponse) {
                            holdNextResponse = false;
                            pendingDeferredDispatch = deliver;
                        } else {
                            queueMicrotask(deliver);
                        }
                    },
                    terminate() {
                        terminated = true;
                        terminateCount++;
                    },
                };
                return port;
            },
        });

        // 1. Start solve #1 (held mid-flight) and cancel it via `client.cancel()` -> must call `worker.terminate()`!
        const solve1Promise = client.solve(bistableInput);
        assert.equal(client.status.value, 'solving');
        assert.equal(spawnCount, 1);

        client.cancel();
        const outcome1 = await solve1Promise;
        assert.equal(outcome1.ok, false);
        assert.equal(outcome1.cancelled, true);
        assert.equal(terminateCount, 1);
        assert.equal(client.status.value, 'cancelled');
        // Even if old deferred callback tried to fire, terminated port drops it
        const fireDeferred = pendingDeferredDispatch as (() => void) | null;
        if (fireDeferred !== null) {
            fireDeferred();
        }

        // 2. Next `solve()` lazily respawns worker #2 and resolves with monotonic requestId = 2
        const outcome2 = await client.solve(bistableInput);
        assert.equal(spawnCount, 2);
        assert.equal(outcome2.ok, true);
        assert.equal(outcome2.requestId, 2);
        assert.equal(client.status.value, 'ready');

        if (outcome2.ok) {
            const res = outcome2.response.result;
            assert.ok(
                res.minima.length >= 1,
                `Expected converged skyrmion equilibria, got status=${res.status}`,
            );
            assert.equal(outcome2.response.branchProfiles.length, res.minima.length);

            for (let idx = 0; idx < res.minima.length; idx++) {
                assert.equal(outcome2.response.branchProfiles[idx]!.length, 160);
            }

            if (res.minima.length >= 2) {
                // Switch between bistable branches synchronously in 0 ms and verify SVG plots update
                client.selectBranch(0);
                const r0 = client.activeBranch.value!.R_Sk;
                const plot0 = buildSkyrmionRadialProfilePlot({
                    profile: client.activeRadialProfile.value,
                    R_Sk_m: r0,
                });

                client.selectBranch(1);
                const r1 = client.activeBranch.value!.R_Sk;
                const plot1 = buildSkyrmionRadialProfilePlot({
                    profile: client.activeRadialProfile.value,
                    R_Sk_m: r1,
                });

                assert.notEqual(r0, r1);
                assert.notEqual(plot0.series[0]!.pathD, plot1.series[0]!.pathD);

                const ePlot = buildSkyrmionEnergyPlot({
                    solverResult: res,
                    selectedBranchIndex: 1,
                });
                assert.equal(ePlot.valid, true);
                assert.ok(ePlot.markers.some((m) => m.kind === 'barrier'));
                assertNoNonFiniteOrNegZero(ePlot);
            }
        }

        // 3. `astro:before-swap` failsafe terminates active worker and unregisters listener
        assert.equal(swapListeners.size, 1);
        for (const fn of swapListeners) {
            fn();
        }
        assert.equal(terminateCount, 2);
        assert.equal(swapListeners.size, 0);
    });
});

describe('Adversarial Regressions & Preact 11 + @preact/signals Integration Parity', () => {
    it('repairs multiline SetGridsize/SetCellsize .mx3 calls while ignoring block/line comments and overridden calls', async () => {
        const multilineAndCommentedMx3 = [
            '/* Commented out: SetGridsize(64, 64, 1) */',
            '// Inline comment: SetCellsize(1e-9, 1e-9, 1e-9)',
            'SetGridsize(50, 50, 1); SetGridsize(',
            '    101,',
            '    103,',
            '    1',
            ') // keep trailing comment',
            'SetCellsize(',
            '    12e-9,',
            '    12e-9,',
            '    2e-9',
            ')',
            'Msat = 800e3',
            'Aex = 13e-12',
            'alpha = 0.02',
        ].join('\n');

        const report = await analyzeMx3ScriptAsync(multilineAndCommentedMx3);
        assert.equal(report.guidedMeshAdvisor?.triggered, true);

        const repaired = applyGuidedMeshRepairToScript(multilineAndCommentedMx3, report);
        assert.equal(repaired.repaired, true);
        // Commented-out SetGridsize(64, 64, 1) and trailing comment MUST remain intact
        assert.equal(repaired.script.includes('/* Commented out: SetGridsize(64, 64, 1) */'), true);
        assert.equal(repaired.script.includes('// keep trailing comment'), true);

        // Re-analyzing the repaired script MUST reflect the new 7-smooth passing mesh (not overwritten by old multiline call!)
        const rechecked = await analyzeMx3ScriptAsync(repaired.script);
        assert.equal(rechecked.mesh?.cufft.allSmooth, true);
        assert.equal(rechecked.mesh?.resolutionGrade, 'pass');
    });

    it('parses positive-exponent HTML-copied SiPreviewText strings, middle-dot/space compound units, and zero sign-flip cleanly', () => {
        // Positive exponent copied from `<span>= 5.8 × 10<sup>5</sup> A/m</span>` -> `"= 5.8 × 105 A/m"`
        const posPreviewCopy = parseFieldInput('= 5.8 \u00d7 105 A/m', 'M_s', 'kA/m');
        assert.equal(posPreviewCopy.ok, true);
        if (posPreviewCopy.ok) {
            assert.equal(posPreviewCopy.siValue, 5.8e5);
        }

        const jPreviewCopy = parseFieldInput('= 1 \u00d7 1011 A/m\u00b2', 'J', 'MA/cm^2');
        assert.equal(jPreviewCopy.ok, true);
        if (jPreviewCopy.ok) {
            assert.equal(jPreviewCopy.siValue, 1.0e11);
        }

        // APS / Nature middle-dot and space-separated compound units (`15 pJ·m⁻¹`, `580 kA m⁻¹`, `1.07 mJ·m⁻²`)
        const midDotAex = parseFieldInput('15 pJ\u00b7m\u207b\u00b9', 'A_ex', 'J/m');
        assert.equal(midDotAex.ok, true);
        if (midDotAex.ok) {
            assert.equal(midDotAex.siValue, 1.5e-11);
        }

        const spaceMs = parseFieldInput('580 kA m\u207b\u00b9', 'M_s', 'A/m');
        assert.equal(spaceMs.ok, true);
        if (spaceMs.ok) {
            assert.equal(spaceMs.siValue, 5.8e5);
        }

        const midDotDmi = parseFieldInput('-1.07 mJ\u22c5m\u207b\u00b2', 'D_ind', 'J/m^2');
        assert.equal(midDotDmi.ok, true);
        if (midDotDmi.ok) {
            assert.equal(midDotDmi.siValue, -1.07e-3);
        }

        // Pressing +/- on '0' (focused or blurred) keeps '0' as '0', never staging a bare '-'
        assert.equal(flipDraftStringSign('0'), '0');
        assert.equal(flipDraftStringSign('+0'), '0');
        assert.equal(flipDraftStringSign('-0'), '0');
        assert.equal(flipDraftStringSign('0.0'), '0');
        assert.equal(flipDraftStringSign(''), '-');
        assert.equal(flipDraftStringSign('-'), '');

        const unitMode = signal<'engineering' | 'si'>('engineering');
        const bzField = createNumericFieldController({
            fieldKey: 'B_z',
            initialSiValue: 0,
            unitSystem: unitMode,
        });
        assert.equal(bzField.isFocused.value, false);
        bzField.flipSign();
        assert.equal(bzField.isFocused.value, false);
        assert.equal(bzField.displayText.value, '0');
        assert.equal(bzField.siValue.value, 0);
        assert.equal(bzField.validationError.value, null);
        // Empty field still supports pre-sign '-' staging on mobile decimal keypads
        bzField.onInput('');
        assert.equal(bzField.siValue.peek(), null);
        bzField.flipSign();
        assert.equal(bzField.displayText.peek(), '-');
        assert.equal(bzField.validationError.peek()?.code, 'incomplete-number');
        bzField.onInput('-25');
        assert.equal(bzField.siValue.value, -0.025);
        assert.equal(bzField.validationError.value, null);
    });

    it('matches Stage 1 computeDynamics on negative B_ext in buildKittelFmrPlot, resolves THEME_CONFIG palettes, and escapes LaTeX backslashes', async () => {
        // 1. Negative antiparallel B_ext = -0.15 T on B_Keff = +0.40 T PMA state:
        //    OOP stiffness = +0.25 T (> 0), IP unsaturated (-0.15 <= 0.40)
        const dynAntiparallel = await runDynamicsAsync({
            M_s: 5.8e5,
            A_ex: 1.5e-11,
            K_u1: 8.0e5,
            B_ext: -0.15,
            alpha: 0.02,
            geometry: 'OOP',
        });
        assert.equal(dynAntiparallel.valid, true);
        assert.equal(dynAntiparallel.f_FMR_OOP.status, 'ok');
        assert.equal(dynAntiparallel.f_FMR_IP.status, 'na');

        const bKeffExact = dynAntiparallel.B_Keff.value!;
        const fmrPlot = buildKittelFmrPlot({
            B_Keff_T: bKeffExact,
            activeB_ext_T: -0.15,
        });
        assert.equal(fmrPlot.valid, true);
        const opOop = fmrPlot.markers.find((m) => m.id === 'op-oop');
        const opIp = fmrPlot.markers.find((m) => m.id === 'op-ip');
        assert.ok(opOop, 'Expected OOP marker at B_ext = -0.15 T');
        assert.equal(opOop.xData, -0.15);
        assert.ok(
            Math.abs(opOop.yData - dynAntiparallel.f_FMR_OOP.value! * 1e-9) < 1e-9,
            'Expected Kittel plot marker frequency to match Stage 1 computeDynamics exactly',
        );
        assert.equal(opIp, undefined, 'Must not plot false IP marker at negative B_ext');

        // Unsaturated negative field B_ext = -2.0 T (< -B_Keff): zero operating-point markers
        const fmrUnsat = buildKittelFmrPlot({
            B_Keff_T: 0.4,
            activeB_ext_T: -2.0,
        });
        assert.equal(fmrUnsat.markers.length, 0);

        // Extreme B_max_T = 1e160 T does not drop IP branch due to unfactored b * (b - B_Keff) overflow
        const fmrLargeB = buildKittelFmrPlot({
            B_Keff_T: 0,
            B_max_T: 1e160,
        });
        assert.equal(fmrLargeB.valid, true);
        assert.ok(fmrLargeB.series.some((s) => s.id === 'fmr-ip'));
        assertNoNonFiniteOrNegZero(fmrLargeB);

        // 2. Publication palettes reflect THEME_CONFIG (`light_default` `#f9fafb`, `dark_notepad` `#241f1c`)
        assert.equal(PUBLICATION_LIGHT_SVG_PALETTE.background, '#f9fafb');
        assert.equal(PUBLICATION_DARK_SVG_PALETTE.background, '#241f1c');

        // 3. Single-pass LaTeX escaping never corrupts `\textbackslash{}` into `\textbackslash\{\}`
        const escaped = escapeLatexText('C:\\Users\\test_100% & {a}');
        assert.equal(
            escaped,
            'C:\\textbackslash{}Users\\textbackslash{}test\\_100\\% \\& \\{a\\}',
        );
        assert.equal(escaped.includes('\\textbackslash\\{'), false);
    });

    it('guards against snapshot __proto__ pollution, aharoni-prism stale misses, invalid-draft commits, and permalink state leaks', async () => {
        // 1. Malicious localStorage JSON with __proto__ and domain-invalid inputs
        const rawPoison = JSON.stringify({
            A: {
                schemaVersion: 1,
                slot: 'A',
                label: 'PoisonTest',
                pinnedAtISO: '2026-12-26T00:00:00Z',
                inputs: JSON.parse('{"__proto__": null, "bogusKey": 123, "M_s": -999, "A_ex": 1.5e-11}'),
                outputs: JSON.parse('{"__proto__": {"status": "ok", "value": 42}, "l_ex": {"status": "ok", "value": 5e-9}}'),
            },
        });
        const mem = new Map<string, string>([[SNAPSHOT_STORAGE_KEY, rawPoison]]);
        const snapMgr = createSnapshotManager({
            storage: {
                getItem: (k) => mem.get(k) ?? null,
                setItem: (k, v) => {
                    mem.set(k, v);
                },
                removeItem: (k) => {
                    mem.delete(k);
                },
            },
        });
        snapMgr.hydrateFromStorage();
        const hydratedA = snapMgr.slotA.value;
        assert.ok(hydratedA !== null);
        assert.equal(Object.getPrototypeOf(hydratedA.inputs), Object.prototype);
        assert.equal(Object.getPrototypeOf(hydratedA.outputs), Object.prototype);
        assert.equal('bogusKey' in hydratedA.inputs, false);
        assert.equal('M_s' in hydratedA.inputs, false); // negative M_s rejected
        assert.equal(hydratedA.inputs.A_ex, 1.5e-11);

        // 2. Aharoni-prism dimension mutations & active invalid drafts flag `isStale` and block Tier-2 commits
        const store = createCalculatorStore({ wideViewSignal: signal(false) });
        store.demagMode.value = 'aharoni-prism';
        assert.ok(store.commitTier2Plots() !== null);
        assert.equal(store.plotsStaleGuard.isStale.value, false);

        store.fields.Lz.setSiValue(50e-9);
        assert.equal(store.plotsStaleGuard.isStale.value, true);
        assert.deepEqual(store.plotsStaleGuard.changedKeys.value, ['Lz']);
        assert.ok(store.commitTier2Plots() !== null);
        assert.equal(store.plotsStaleGuard.isStale.value, false);

        // Invalid input draft on M_s blocks promotionReadiness & commitTier2Plots and marks plots stale
        store.fields.M_s.onInput('-500');
        assert.deepEqual(store.invalidDraftFields.value, ['M_s']);
        assert.equal(store.promotionReadiness.coreStatics.value.ready, false);
        assert.equal(store.plotsStaleGuard.isStale.value, true);
        assert.equal(store.commitTier2Plots(), null);

        // Fixing draft restores readiness
        store.fields.M_s.onInput('580');
        assert.deepEqual(store.invalidDraftFields.value, []);
        assert.equal(store.promotionReadiness.coreStatics.value.ready, true);

        // 3. Store-level .mx3 export enforces magnitude-only sign confirmation and exports confirmed -|D|
        await store.applyMaterialsPresetCleanAsync('fe3gate2-300k-zhang-2024-ltem');
        store.fields.M_s.setSiValue(1.89e5);
        store.fields.K_u1.setSiValue(3.22e5);
        store.fields.alpha.setSiValue(0.02);
        store.confirmAssumptions({ fallbackGammaMode: 'mumax3' });
        // Still blocked until magnitude-only |D| = 0.51 mJ/m^2 sign is confirmed!
        assert.equal(store.promotionReadiness.mx3Codegen.value.ready, false);
        assert.equal(store.promotionReadiness.mx3Codegen.value.requiresMagnitudeSignConfirmation, true);
        assert.equal(await store.exportMx3ScriptAsync(), null);
        store.confirmAssumptions({ magnitudeSign: -1 });
        assert.equal(store.promotionReadiness.mx3Codegen.value.ready, true);
        const mx3Out = await store.exportMx3ScriptAsync();
        assert.ok(mx3Out !== null && mx3Out.valid);
        assert.equal(mx3Out.effectiveDind, -0.00051);
        assert.equal(mx3Out.script.includes('Dind = -0.00051'), true);

        // 4. Applying a complete custom permalink after a magnitude-only partial preset clears stale gates & syncs wideView
        const customCompleteUrl =
            '?v=1&w=1&ms=580000&a=1.5e-11&ku=800000&di=0.004&db=0&al=0.3&g=2&t=4e-10&ks=0&ds=0&temp=300';
        store.applyPermalinkSearch(customCompleteUrl);
        assert.equal(store.wideView.value, true);
        assert.deepEqual(store.unmeasuredFields.value, []);
        assert.equal(store.chiralityPreview.value.requiresExplicitSignConfirmation, false);
        assert.equal(store.promotionReadiness.skyrmionSolver.value.ready, true);

        // 5. Tampering K_s / D_s / temperature_K on a single-source preset URL blocks citation spoofing
        await store.applyMaterialsPresetCleanAsync('pt-co-300k-sampaio-2013');
        const cleanUrl = store.encodePermalink();
        const tamperedKsUrl = cleanUrl.replace('ks=_', 'ks=0.001');
        assert.notEqual(tamperedKsUrl, cleanUrl);
        const verifyStore = createCalculatorStore({ wideViewSignal: signal(false) });
        await verifyStore.hydratePermalinkAsync(tamperedKsUrl);
        assert.equal(verifyStore.singleSourcePresetId.value, null);

        store.dispose();
        verifyStore.dispose();
    });

    it('renders Preact 11 + @preact/signals components bound to Stage 3A @preact/signals-core store cleanly', async () => {
        const { h: preactH } = await import('preact');
        await import('@preact/signals');
        const { renderToString } = await import('preact-render-to-string');

        const store = createCalculatorStore();
        const IslandProbe = () =>
            preactH(
                'div',
                { class: DESIGN_CONTRACT.flatCardClass },
                preactH(Bi, { text: store.fields.A_ex.spec.label }),
                preactH('output', { 'data-aex': store.fields.A_ex.displayText.value }, store.fields.A_ex.displayText),
                preactH(UnitLabel, { unit: store.fields.K_u1.displayUnit.value }),
                preactH(SiPreviewText, { preview: store.fields.A_ex.siPreview.value }),
            );

        const htmlEng = renderToString(preactH(IslandProbe, null));
        assert.equal(htmlEng.includes('class="lang-en" lang="en">Exchange Stiffness</span>'), true);
        assert.equal(htmlEng.includes('class="lang-zh" lang="zh-CN">交换刚度系数</span>'), true);
        assert.equal(htmlEng.includes('data-aex="15">15</output>'), true);
        assert.equal(htmlEng.includes('kJ/m<sup>3</sup>'), true);
        assert.equal(htmlEng.includes('= 1.5 \u00d7 10<sup>-11</sup>'), true);

        store.toggleUnitSystem();
        const htmlSi = renderToString(preactH(IslandProbe, null));
        assert.equal(htmlSi.includes('data-aex="1.5e-11">1.5e-11</output>'), true);
        assert.equal(htmlSi.includes('J/m<sup>3</sup>'), true);

        assert.throws(() => Bi({ en: 'Forbidden \u2014 dash', zh: '测试' }));
        store.dispose();
    });
});

describe('Round 2 Audit Regressions (Signals Contract, Compact Paste, Fast ImageData Blit, View Transition Snapshot, Assumption Permalinks & Stage 3B Island Chunking)', () => {
    it('declares @preact/signals-core in package.json and re-exports canonical deduplicated signal primitives from calculator/index.ts', async () => {
        const pkgJson = JSON.parse(
            fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'),
        ) as { dependencies?: Record<string, string> };
        assert.equal(pkgJson.dependencies?.['@preact/signals-core'], '^1.15.0');

        assert.strictEqual(signal, coreSignal);
        assert.strictEqual(computed, coreComputed);
        assert.strictEqual(effect, coreEffect);
        assert.strictEqual(batch, coreBatch);
        assert.strictEqual(untracked, coreUntracked);

        const preactSignals = await import('@preact/signals');
        const count: Signal<number> = signal(3);
        const doubled: ReadonlySignal<number> = computed(() => count.value * 2);
        let observed = 0;
        const stop = effect(() => {
            observed = doubled.value;
        });
        assert.equal(observed, 6);
        batch(() => {
            count.value = 5;
        });
        assert.equal(observed, 10);
        assert.equal(untracked(() => doubled.value), 10);
        // Verify @preact/signals shares the exact same underlying Signal prototype
        const psSig = preactSignals.signal(1);
        assert.strictEqual(Object.getPrototypeOf(count), Object.getPrototypeOf(psSig));
        stop();
    });

    it('parses compact no-space scientific notation + unit strings pasted from PDFs, HTML tables, and LaTeX', () => {
        assert.equal(
            normalizeNumericInputString('1.5\u00d710\u207b\u00b9\u00b9J/m'),
            '1.5e-11J/m',
        );
        assert.equal(normalizeNumericInputString('1.5 x 10^-11pJ/m'), '1.5e-11pJ/m');

        const cases: ReadonlyArray<{
            readonly raw: string;
            readonly field: 'A_ex' | 'M_s' | 'D_ind' | 'K_u1';
            readonly activeUnit: string;
            readonly expectedSi: number;
            readonly expectedExplicitUnit: string;
        }> = [
            {
                raw: '1.5\u00d710\u207b\u00b9\u00b9J/m',
                field: 'A_ex',
                activeUnit: 'pJ/m',
                expectedSi: 1.5e-11,
                expectedExplicitUnit: 'J/m',
            },
            {
                raw: '1.5 x 10^-11pJ/m',
                field: 'A_ex',
                activeUnit: 'J/m',
                expectedSi: 1.5e-23,
                expectedExplicitUnit: 'pJ/m',
            },
            {
                raw: '1.5 x 10^1pJ/m',
                field: 'A_ex',
                activeUnit: 'J/m',
                expectedSi: 1.5e-11,
                expectedExplicitUnit: 'pJ/m',
            },
            {
                raw: '=5.8\u00d7105A/m',
                field: 'M_s',
                activeUnit: 'kA/m',
                expectedSi: 5.8e5,
                expectedExplicitUnit: 'A/m',
            },
            {
                raw: '\u22121.57\u00d710\u207b\u00b3J/m\u00b2',
                field: 'D_ind',
                activeUnit: 'mJ/m^2',
                expectedSi: -1.57e-3,
                expectedExplicitUnit: 'J/m^2',
            },
            {
                raw: '1.5 x 10^{-11}J/m',
                field: 'A_ex',
                activeUnit: 'pJ/m',
                expectedSi: 1.5e-11,
                expectedExplicitUnit: 'J/m',
            },
            {
                raw: '1.5 * 10^(-11)J/m',
                field: 'A_ex',
                activeUnit: 'pJ/m',
                expectedSi: 1.5e-11,
                expectedExplicitUnit: 'J/m',
            },
            {
                raw: '1.5\u00b710\u207b\u00b9\u00b9J\u00b7m\u207b\u00b9',
                field: 'A_ex',
                activeUnit: 'pJ/m',
                expectedSi: 1.5e-11,
                expectedExplicitUnit: 'J/m',
            },
            {
                raw: '3.76\u00d710\u00b2emu/cm\u00b3',
                field: 'M_s',
                activeUnit: 'kA/m',
                expectedSi: 3.76e5,
                expectedExplicitUnit: 'emu/cm^3',
            },
            {
                raw: '376\u2009000A/m',
                field: 'M_s',
                activeUnit: 'kA/m',
                expectedSi: 3.76e5,
                expectedExplicitUnit: 'A/m',
            },
            {
                raw: '8.0\u00d710\u2075J/m\u00b3',
                field: 'K_u1',
                activeUnit: 'kJ/m^3',
                expectedSi: 8.0e5,
                expectedExplicitUnit: 'J/m^3',
            },
        ];

        for (const tc of cases) {
            const parsed = parseFieldInput(tc.raw, tc.field, tc.activeUnit);
            assert.equal(parsed.ok, true, `Expected '${tc.raw}' to parse cleanly`);
            if (parsed.ok) {
                assert.ok(
                    Math.abs(parsed.siValue - tc.expectedSi) <= Math.abs(tc.expectedSi) * 1e-12,
                    `Mismatch for '${tc.raw}': got ${parsed.siValue}, expected ${tc.expectedSi}`,
                );
                assert.equal(parsed.explicitUnit, tc.expectedExplicitUnit);
            }
        }

        const incompleteCaret = parseFieldInput('1.5 x 10^-', 'A_ex', 'J/m');
        assert.equal(incompleteCaret.ok, false);
        if (!incompleteCaret.ok) {
            assert.equal(incompleteCaret.error.code, 'incomplete-number');
        }
    });

    it('uses fast OffscreenCanvas / ImageData putImageData + drawImage blit with imageSmoothingEnabled=false and falls back to fillRect cleanly', async () => {
        const bloch64 = await analyzeInteractiveTopologyAsync({
            ansatz: {
                polarity: -1,
                vorticity: 1,
                helicityRad: Math.PI / 2,
                characteristicRadius: 18e-9,
            },
            grid: { Nx: 64, Ny: 64, Lx: 100e-9, Ly: 100e-9 },
        });
        assert.ok(bloch64.sampledGrid !== null);

        // 1. Test fast native OffscreenCanvas + putImageData + drawImage path (zero fillRect calls!)
        let offscreenInstancesCreated = 0;
        let putImageDataCalls = 0;
        let lastBlittedImageData: ImageDataLike | null = null;
        let drawImageCalls = 0;
        let lastDrawImageDims: number[] = [];
        let smoothingDuringDraw: boolean | undefined = undefined;
        let fillRectCalls = 0;

        class MockOffscreenCanvas implements OffscreenBlitSurfaceLike {
            width: number;
            height: number;
            constructor(w: number, h: number) {
                offscreenInstancesCreated++;
                this.width = w;
                this.height = h;
            }
            getContext(_id: '2d') {
                return {
                    createImageData: (sw: number, sh: number): ImageDataLike => ({
                        width: sw,
                        height: sh,
                        data: new Uint8ClampedArray(4 * sw * sh),
                    }),
                    putImageData: (img: ImageDataLike, _dx: number, _dy: number) => {
                        putImageDataCalls++;
                        lastBlittedImageData = img;
                    },
                };
            }
        }

        const fastCtx: Canvas2DContextLike = {
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 1,
            lineCap: 'butt',
            lineJoin: 'miter',
            imageSmoothingEnabled: true,
            setTransform() {},
            clearRect() {},
            fillRect() {
                fillRectCalls++;
            },
            drawImage(_img, dx, dy, dw, dh) {
                drawImageCalls++;
                smoothingDuringDraw = fastCtx.imageSmoothingEnabled;
                lastDrawImageDims = [dx, dy, dw, dh];
            },
            beginPath() {},
            moveTo() {},
            lineTo() {},
            stroke() {},
        };
        const fastCanvas: CanvasElementLike = {
            width: 0,
            height: 0,
            style: {},
            getContext: () => fastCtx,
        };

        const gObj = globalThis as Record<string, unknown>;
        const prevOffscreen = gObj.OffscreenCanvas;
        gObj.OffscreenCanvas = MockOffscreenCanvas;
        try {
            const spinFast = paintSpinTextureCanvas(fastCanvas, bloch64.sampledGrid, {
                cssWidth: 320,
                cssHeight: 320,
                devicePixelRatio: 2,
                showQuiver: false,
            });
            assert.equal(spinFast.painted, true);
            assert.equal(spinFast.blitMode, 'image-data');
            assert.equal(fillRectCalls, 0);
            assert.equal(putImageDataCalls, 1);
            assert.equal(drawImageCalls, 1);
            assert.equal(smoothingDuringDraw, false);
            assert.equal(fastCtx.imageSmoothingEnabled, false);
            assert.deepEqual(lastDrawImageDims, [0, 0, 320, 320]);
            assert.ok(lastBlittedImageData !== null);
            assert.equal((lastBlittedImageData as ImageDataLike).width, 64);
            assert.equal((lastBlittedImageData as ImageDataLike).height, 64);

            // Second frame (Fresnel L-TEM) reuses the exact same scratch OffscreenCanvas instance!
            const ltemFast = paintFresnelLtemCanvas(fastCanvas, bloch64.sampledGrid, {
                cssWidth: 320,
                cssHeight: 320,
                devicePixelRatio: 2,
                characteristicLength_m: 18e-9,
            });
            assert.equal(ltemFast.painted, true);
            assert.equal(ltemFast.blitMode, 'image-data');
            assert.equal(offscreenInstancesCreated, 1);
            assert.equal(fillRectCalls, 0);
            assert.equal(putImageDataCalls, 2);
            assert.equal(drawImageCalls, 2);
        } finally {
            if (prevOffscreen === undefined) {
                delete gObj.OffscreenCanvas;
            } else {
                gObj.OffscreenCanvas = prevOffscreen;
            }
        }

        // 2. Test automatic fallback to paintRgbaCellsToContext when OffscreenCanvas/document is absent
        //    (even when ctx.drawImage exists, confirming zero stale cached mock leak!)
        const fallbackMetrics = paintSpinTextureCanvas(fastCanvas, bloch64.sampledGrid, {
            cssWidth: 320,
            cssHeight: 320,
            devicePixelRatio: 1,
            showQuiver: false,
        });
        assert.equal(fallbackMetrics.painted, true);
        assert.equal(fallbackMetrics.blitMode, 'fill-rect');
        assert.equal(fillRectCalls, 64 * 64);
    });

    it('resets wideView and restores max-w-6xl on astro:after-preparation prior to outgoing View Transition screenshot capture', () => {
        const attrs = new Map<string, string>([
            ['lang', 'en'],
            ['data-theme', 'light'],
        ]);
        const shellClasses = new Set<string>([DESIGN_CONTRACT.defaultContainerMaxWidthClass]);
        const listeners = new Map<string, Set<() => void>>();
        let observerDisconnected = false;

        const rootEl: HtmlElementLike = {
            getAttribute: (n) => attrs.get(n) ?? null,
            setAttribute: (n, v) => {
                attrs.set(n, v);
            },
            removeAttribute: (n) => {
                attrs.delete(n);
            },
        };
        const shellEl: HtmlElementLike = {
            getAttribute: () => null,
            setAttribute: () => {},
            removeAttribute: () => {},
            classList: {
                contains: (t) => shellClasses.has(t),
                add: (...tokens) => tokens.forEach((t) => shellClasses.add(t)),
                remove: (...tokens) => tokens.forEach((t) => shellClasses.delete(t)),
            },
        };
        const mockDoc: DocumentLike = {
            documentElement: rootEl,
            querySelector: () => shellEl,
            addEventListener: (type, fn) => {
                if (!listeners.has(type)) listeners.set(type, new Set());
                listeners.get(type)!.add(fn);
            },
            removeEventListener: (type, fn) => {
                listeners.get(type)?.delete(fn);
            },
        };

        const runtime = createBrowserRuntime();
        const handle = runtime.mount({
            documentRef: mockDoc,
            observerFactory: (): MutationObserverLike => ({
                observe: () => {},
                disconnect: () => {
                    observerDisconnected = true;
                },
            }),
        });

        handle.wideView.value = true;
        assert.equal(attrs.get(DESIGN_CONTRACT.wideViewHtmlAttribute), 'true');
        assert.equal(shellClasses.has(DESIGN_CONTRACT.wideViewContainerMaxWidthClass), true);
        assert.equal(shellClasses.has(DESIGN_CONTRACT.defaultContainerMaxWidthClass), false);
        assert.equal(listeners.get('astro:after-preparation')?.size, 1);
        assert.equal(listeners.get('astro:before-swap')?.size, 1);

        // Step 1: Astro router fires `astro:after-preparation` BEFORE `document.startViewTransition(...)`
        for (const fn of listeners.get('astro:after-preparation') ?? []) {
            fn();
        }
        // Outgoing screenshot now sees `max-w-6xl` (`0 px` shift!) and `wideView === false`
        assert.equal(handle.wideView.value, false);
        assert.equal(attrs.has(DESIGN_CONTRACT.wideViewHtmlAttribute), false);
        assert.equal(shellClasses.has(DESIGN_CONTRACT.defaultContainerMaxWidthClass), true);
        assert.equal(shellClasses.has(DESIGN_CONTRACT.wideViewContainerMaxWidthClass), false);
        assert.equal(handle.isMounted.value, true);

        // Step 2: Inside `document.startViewTransition`, Astro fires `astro:before-swap` -> full cleanup
        for (const fn of listeners.get('astro:before-swap') ?? []) {
            fn();
        }
        assert.equal(observerDisconnected, true);
        assert.equal(handle.isMounted.value, false);
        assert.equal(listeners.get('astro:after-preparation')?.size, 0);
        assert.equal(listeners.get('astro:before-swap')?.size, 0);
    });

    it('round-trips confirmed partial-preset & magnitude-only assumptions across permalinks while blocking citation spoofing', async () => {
        // 1. Single-source partial preset with unmeasured D, alpha, and g_factor (`pt-co-300k-vansteenkiste-2014-thiaville`)
        const senderPartial = createCalculatorStore({ wideViewSignal: signal(false) });
        await senderPartial.applyMaterialsPresetCleanAsync('pt-co-300k-vansteenkiste-2014-thiaville');
        assert.equal(senderPartial.singleSourcePresetId.value, 'pt-co-300k-vansteenkiste-2014-thiaville');
        assert.equal(senderPartial.fields.D_ind.siValue.value, null);
        assert.equal(senderPartial.fields.alpha.siValue.value, null);
        assert.equal(senderPartial.fields.g_factor.siValue.value, null);
        assert.equal(senderPartial.promotionReadiness.coreStatics.value.ready, false);

        senderPartial.confirmAssumptions({
            assumeZeroDmi: true,
            assumeZeroAlpha: true,
            fallbackGammaMode: 'codata',
        });
        assert.equal(senderPartial.promotionReadiness.coreStatics.value.ready, true);
        assert.ok(senderPartial.coreStatics.value?.valid);

        const partialPermalink = senderPartial.encodePermalink();
        assert.equal(partialPermalink.includes('zd=1'), true);
        assert.equal(partialPermalink.includes('za=1'), true);
        assert.equal(partialPermalink.includes('fg=codata'), true);

        const recipientPartial = createCalculatorStore({ wideViewSignal: signal(false) });
        await recipientPartial.hydratePermalinkAsync(partialPermalink);
        assert.equal(
            recipientPartial.singleSourcePresetId.value,
            'pt-co-300k-vansteenkiste-2014-thiaville',
        );
        // Unmeasured fields remain `null` (never coerced to 0 in input state!) while confirmations unlock statics
        assert.equal(recipientPartial.fields.D_ind.siValue.value, null);
        assert.equal(recipientPartial.fields.alpha.siValue.value, null);
        assert.equal(recipientPartial.fields.g_factor.siValue.value, null);
        assert.equal(recipientPartial.confirmedZeroDmi.value, true);
        assert.equal(recipientPartial.confirmedZeroAlpha.value, true);
        assert.equal(recipientPartial.confirmedFallbackGamma.value, 'codata');
        assert.equal(recipientPartial.promotionReadiness.coreStatics.value.ready, true);
        assert.ok(recipientPartial.coreStatics.value?.valid);

        // 2. Single-source magnitude-only |D| preset (`fe3gate2-300k-zhang-2024-ltem`) with confirmed -|D|
        const senderMag = createCalculatorStore({ wideViewSignal: signal(false) });
        await senderMag.applyMaterialsPresetCleanAsync('fe3gate2-300k-zhang-2024-ltem');
        assert.equal(senderMag.magnitudeSignConfirmed.value, false);

        // Unconfirmed permalink preserves `requiresExplicitSignConfirmation === true` on recipient
        const unconfirmedMagUrl = senderMag.encodePermalink();
        const recipientUnconfirmed = createCalculatorStore({ wideViewSignal: signal(false) });
        await recipientUnconfirmed.hydratePermalinkAsync(unconfirmedMagUrl);
        assert.equal(recipientUnconfirmed.singleSourcePresetId.value, 'fe3gate2-300k-zhang-2024-ltem');
        assert.equal(recipientUnconfirmed.magnitudeSignConfirmed.value, false);
        assert.equal(recipientUnconfirmed.chiralityPreview.value.requiresExplicitSignConfirmation, true);

        // Confirm `-|D|` and `fallbackGammaMode: 'mumax3'` on single-source preset -> recipient gets both citation & `-|D|`!
        senderMag.confirmAssumptions({ magnitudeSign: -1, fallbackGammaMode: 'mumax3' });
        const confirmedSingleSourceMagUrl = senderMag.encodePermalink();
        assert.equal(confirmedSingleSourceMagUrl.includes('msgn=-1'), true);

        const recipientConfirmedSingle = createCalculatorStore({ wideViewSignal: signal(false) });
        await recipientConfirmedSingle.hydratePermalinkAsync(confirmedSingleSourceMagUrl);
        assert.equal(
            recipientConfirmedSingle.singleSourcePresetId.value,
            'fe3gate2-300k-zhang-2024-ltem',
        );
        assert.equal(recipientConfirmedSingle.magnitudeSignConfirmed.value, true);
        assert.equal(recipientConfirmedSingle.magnitudeSignChoice.value, -1);
        assert.equal(recipientConfirmedSingle.confirmedFallbackGamma.value, 'mumax3');
        assert.equal(recipientConfirmedSingle.chiralityPreview.value.effectiveMuMax3Dind, -0.00051);

        // 3. Custom-completed magnitude-only state (`M_s`, `K_u1`, `alpha` supplied manually + `msgn=-1`) unlocks `.mx3` on recipient
        senderMag.fields.M_s.setSiValue(1.89e5);
        senderMag.fields.K_u1.setSiValue(3.22e5);
        senderMag.fields.alpha.setSiValue(0.02);
        const completedMagUrl = senderMag.encodePermalink();
        const recipientCompletedMag = createCalculatorStore({ wideViewSignal: signal(false) });
        await recipientCompletedMag.hydratePermalinkAsync(completedMagUrl);
        assert.equal(recipientCompletedMag.singleSourcePresetId.value, null);
        assert.equal(recipientCompletedMag.promotionReadiness.mx3Codegen.value.ready, true);
        const mx3RoundTrip = await recipientCompletedMag.exportMx3ScriptAsync();
        assert.ok(mx3RoundTrip !== null && mx3RoundTrip.valid);
        assert.equal(mx3RoundTrip.effectiveDind, -0.00051);
        assert.equal(mx3RoundTrip.script.includes('D_sign=-|D|'), true);

        // 4. Anti-spoofing guard: injecting `&msgn=-1` onto a `signed-chirality` preset (`pt-co-300k-sampaio-2013`)
        //    MUST strip `singleSourcePresetId` so flipped chirality cannot spoof Sampaio's citation badge!
        const cleanSampaioStore = createCalculatorStore({ wideViewSignal: signal(false) });
        await cleanSampaioStore.applyMaterialsPresetCleanAsync('pt-co-300k-sampaio-2013');
        const spoofedSignSampaioUrl = `${cleanSampaioStore.encodePermalink()}&msgn=-1`;
        const recipientSpoofCheck = createCalculatorStore({ wideViewSignal: signal(false) });
        await recipientSpoofCheck.hydratePermalinkAsync(spoofedSignSampaioUrl);
        assert.equal(recipientSpoofCheck.singleSourcePresetId.value, null);

        senderPartial.dispose();
        recipientPartial.dispose();
        senderMag.dispose();
        recipientUnconfirmed.dispose();
        recipientConfirmedSingle.dispose();
        recipientCompletedMag.dispose();
        cleanSampaioStore.dispose();
        recipientSpoofCheck.dispose();
    });

    it('tree-shakes exporters.ts and canvas2d.ts out of a realistic Stage 3B Preact Island entry chunk in Vite 8 / Rolldown', async () => {
        const { build: viteBuild } = await import('vite');
        const virtualIslandId = '\0virtual:stage3b-island-entry.tsx';
        const indexImportPath = path.join(CALCULATOR_DIR, 'index.ts').replace(/\\/g, '/');

        const virtualIslandCode = [
            "import '@preact/signals';",
            `import { Bi, DESIGN_CONTRACT, SiPreviewText, UnitLabel, createCalculatorStore, mountBrowserRuntime } from '${indexImportPath}';`,
            'export { Bi, DESIGN_CONTRACT, SiPreviewText, UnitLabel, createCalculatorStore, mountBrowserRuntime };',
        ].join('\n');

        const buildResult = await viteBuild({
            root: REPO_ROOT,
            logLevel: 'silent',
            worker: {
                format: 'es',
            },
            plugins: [
                {
                    name: 'virtual-stage3b-island-probe',
                    resolveId(id) {
                        if (id === 'virtual:stage3b-island-entry.tsx') {
                            return virtualIslandId;
                        }
                        return null;
                    },
                    load(id) {
                        if (id === virtualIslandId) {
                            return virtualIslandCode;
                        }
                        return null;
                    },
                },
            ],
            build: {
                write: false,
                minify: false,
                target: 'es2022',
                rollupOptions: {
                    input: 'virtual:stage3b-island-entry.tsx',
                    preserveEntrySignatures: 'exports-only',
                },
            },
        });

        const outputs = Array.isArray(buildResult) ? buildResult : [buildResult];
        const allItems = outputs.flatMap((o) => ('output' in o ? o.output : []));
        const byFileName = new Map(allItems.map((i) => [i.fileName, i]));
        const entryChunk = allItems.find((item) => item.type === 'chunk' && item.isEntry);
        assert.ok(entryChunk && entryChunk.type === 'chunk', 'Expected Stage 3B Island entry chunk');

        // Compute the COMPLETE transitive synchronous chunk closure (`isEntry` + all static `chunk.imports`)
        const syncChunkNames = new Set<string>([entryChunk.fileName]);
        for (const fn of syncChunkNames) {
            const ch = byFileName.get(fn);
            if (ch && ch.type === 'chunk') {
                for (const staticImp of ch.imports) {
                    syncChunkNames.add(staticImp);
                }
            }
        }

        const renderedSyncModules: string[] = [];
        let combinedSyncCode = '';
        for (const fn of syncChunkNames) {
            const ch = byFileName.get(fn);
            if (ch && ch.type === 'chunk') {
                combinedSyncCode += ch.code;
                for (const [modId, modInfo] of Object.entries(ch.modules)) {
                    if (modInfo.renderedLength > 0) {
                        renderedSyncModules.push(modId.replace(/\\/g, '/'));
                    }
                }
            }
        }

        // `exporters.ts`, `mx3ExportImpl.ts`, and `canvas2d.ts` MUST render 0 bytes across ALL synchronous chunks!
        assert.equal(
            renderedSyncModules.some((m) => m.endsWith('calculator/exporters.ts')),
            false,
            `Stage 3B Island synchronous chunks failed to tree-shake exporters.ts (${renderedSyncModules.join(', ')})`,
        );
        assert.equal(
            renderedSyncModules.some((m) => m.endsWith('calculator/mx3ExportImpl.ts')),
            false,
            `Stage 3B Island synchronous chunks failed to lazy-split mx3ExportImpl.ts (${renderedSyncModules.join(', ')})`,
        );
        assert.equal(
            renderedSyncModules.some((m) => m.endsWith('calculator/canvas2d.ts')),
            false,
            `Stage 3B Island synchronous chunks failed to tree-shake canvas2d.ts (${renderedSyncModules.join(', ')})`,
        );
        assert.equal(combinedSyncCode.includes('booktabs'), false);

        // Only the 5 authorized Stage 1 micromag modules may appear in the synchronous closure
        const allowedSyncMicromag = new Set([
            'constants.ts',
            'types.ts',
            'units.ts',
            'demag.ts',
            'core.ts',
        ]);
        for (const modPath of renderedSyncModules) {
            const mmIdx = modPath.indexOf('utils/micromag/');
            if (mmIdx !== -1) {
                const mmFile = modPath.slice(mmIdx + 'utils/micromag/'.length);
                assert.equal(
                    allowedSyncMicromag.has(mmFile),
                    true,
                    `Forbidden micromag module ${mmFile} leaked into Stage 3B synchronous closure`,
                );
            }
        }

        // `.mx3` exporter implementation MUST be emitted as a separate lazy async chunk (not in `syncChunkNames`)
        const asyncChunks = allItems.filter(
            (item) => item.type === 'chunk' && !syncChunkNames.has(item.fileName),
        );
        const hasMx3ExporterAsyncChunk = asyncChunks.some(
            (c) =>
                c.type === 'chunk' &&
                Object.entries(c.modules).some(
                    ([m, info]) =>
                        m.replace(/\\/g, '/').endsWith('calculator/mx3ExportImpl.ts') &&
                        info.renderedLength > 0,
                ),
        );
        assert.equal(
            hasMx3ExporterAsyncChunk,
            true,
            'Expected mx3ExportImpl.ts to be emitted as a separate lazy async chunk',
        );
    });

    it('round-trips stripped HTML clipboard text from <SiPreviewText /> (<UnitLabel />), bare 10^exp, and LaTeX \\times pastes', async () => {
        const { h: preactH } = await import('preact');
        const { renderToString } = await import('preact-render-to-string');

        // 1. Render real <SiPreviewText /> VNodes across superscripted SI units (`J/m^3`, `J/m^2`, `A/m^2`, `J/m`, `A/m`),
        //    strip HTML tags identically to browser clipboard selection (`<sup>3</sup>` -> `3`), and parse back!
        const store = createCalculatorStore();
        const roundTripFields = ['K_u1', 'D_ind', 'J', 'A_ex', 'M_s'] as const;
        for (const fk of roundTripFields) {
            const expectedSi = store.fields[fk].siValue.value!;
            const html = renderToString(
                preactH(SiPreviewText, { preview: store.fields[fk].siPreview.value }),
            );
            const browserClipboardText = html.replace(/<[^>]+>/g, '');
            const parsed = parseFieldInput(
                browserClipboardText,
                fk,
                store.fields[fk].displayUnit.value,
            );
            assert.equal(
                parsed.ok,
                true,
                `Expected clipboard text '${browserClipboardText}' from <SiPreviewText /> on ${fk} to parse`,
            );
            if (parsed.ok) {
                assert.ok(
                    Math.abs(parsed.siValue - expectedSi) <= Math.abs(expectedSi) * 1e-12,
                    `Clipboard round-trip mismatch on ${fk}: got ${parsed.siValue}, expected ${expectedSi}`,
                );
            }
        }
        store.dispose();

        // 2. HTML-flattened exponents, negative compound exponents without caret, bare 10^exp, and LaTeX \times / \cdot
        const extraPasteCases: ReadonlyArray<{
            readonly raw: string;
            readonly field: 'A_ex' | 'M_s' | 'D_ind' | 'K_u1' | 'J';
            readonly activeUnit: string;
            readonly expectedSi: number;
        }> = [
            { raw: '8.0\u00d7105J/m3', field: 'K_u1', activeUnit: 'kJ/m^3', expectedSi: 8.0e5 },
            { raw: '-1.57 mJ/m2', field: 'D_ind', activeUnit: 'J/m^2', expectedSi: -1.57e-3 },
            { raw: '376 emu/cm3', field: 'M_s', activeUnit: 'kA/m', expectedSi: 3.76e5 },
            { raw: '10 MA/cm2', field: 'J', activeUnit: 'A/m^2', expectedSi: 1.0e11 },
            { raw: '15 pJ\u00b7m-1', field: 'A_ex', activeUnit: 'J/m', expectedSi: 1.5e-11 },
            { raw: '580 kA m-1', field: 'M_s', activeUnit: 'A/m', expectedSi: 5.8e5 },
            { raw: '10\u207b\u00b9\u00b9J/m', field: 'A_ex', activeUnit: 'pJ/m', expectedSi: 1.0e-11 },
            { raw: '10^-11 pJ/m', field: 'A_ex', activeUnit: 'J/m', expectedSi: 1.0e-23 },
            { raw: '-10^{-3}J/m^2', field: 'D_ind', activeUnit: 'mJ/m^2', expectedSi: -1.0e-3 },
            { raw: '10^{11}A/m2', field: 'J', activeUnit: 'MA/cm^2', expectedSi: 1.0e11 },
            { raw: '1.5\\times10^{-11}J/m', field: 'A_ex', activeUnit: 'pJ/m', expectedSi: 1.5e-11 },
            { raw: '1.5 \\cdot 10^{-11} J/m', field: 'A_ex', activeUnit: 'pJ/m', expectedSi: 1.5e-11 },
        ];
        for (const tc of extraPasteCases) {
            const res = parseFieldInput(tc.raw, tc.field, tc.activeUnit);
            assert.equal(res.ok, true, `Expected '${tc.raw}' on ${tc.field} to parse cleanly`);
            if (res.ok) {
                assert.ok(
                    Math.abs(res.siValue - tc.expectedSi) <= Math.abs(tc.expectedSi) * 1e-12,
                    `Expected ${tc.expectedSi} for '${tc.raw}', got ${res.siValue}`,
                );
            }
        }

        const incompleteBarePow10 = parseFieldInput('10^-', 'A_ex', 'J/m');
        assert.equal(incompleteBarePow10.ok, false);
        if (!incompleteBarePow10.ok) {
            assert.equal(incompleteBarePow10.error.code, 'incomplete-number');
        }
    });

    it('invalidates singleSourcePresetId on external setSiValue, syncs unmeasuredFields on clear, and blocks gm=mumax3 spoofing', async () => {
        const store = createCalculatorStore({ wideViewSignal: signal(false) });

        // 1. External programmatic `setSiValue` MUST clear single-source citation badge immediately
        await store.applyMaterialsPresetCleanAsync('pt-co-300k-sampaio-2013');
        assert.equal(store.singleSourcePresetId.value, 'pt-co-300k-sampaio-2013');

        // Unit switching must NOT clear singleSourcePresetId
        store.toggleUnitSystem();
        assert.equal(store.singleSourcePresetId.value, 'pt-co-300k-sampaio-2013');
        store.toggleUnitSystem();
        assert.equal(store.singleSourcePresetId.value, 'pt-co-300k-sampaio-2013');

        // Programmatic `setSiValue` with a changed material value MUST clear singleSourcePresetId
        store.confirmAssumptions({ fallbackGammaMode: 'mumax3' });
        store.fields.M_s.setSiValue(6.1e5);
        assert.equal(store.singleSourcePresetId.value, null);
        const mx3Edited = await store.exportMx3ScriptAsync();
        assert.ok(mx3Edited !== null && mx3Edited.valid);
        assert.equal(mx3Edited.script.includes('Source preset:'), false);

        // 2. Clearing `alpha` or `D_ind`+`D_bulk` back to empty updates `unmeasuredFields` synchronously
        assert.equal(store.unmeasuredFields.value.includes('alpha'), false);
        store.fields.alpha.onInput('');
        assert.equal(store.fields.alpha.siValue.value, null);
        assert.equal(store.unmeasuredFields.value.includes('alpha'), true);
        assert.equal(store.promotionReadiness.coreStatics.value.ready, false);

        store.fields.D_ind.onInput('');
        store.fields.D_bulk.onInput('');
        assert.equal(store.unmeasuredFields.value.includes('D'), true);

        // 3. Anti-spoofing: overriding `gm=mumax3` on a preset with measured custom `g_factor` (`belmeguenai-2015-0p6nm`, g = 2.17)
        //    must reject `singleSourcePresetId`
        await store.applyMaterialsPresetCleanAsync('pt-co-300k-belmeguenai-2015-0p6nm');
        assert.equal(store.singleSourcePresetId.value, 'pt-co-300k-belmeguenai-2015-0p6nm');
        assert.equal(store.gammaMode.value, 'g-factor');
        const belUrl = store.encodePermalink();
        assert.equal(belUrl.includes('gm=g-factor'), true);

        const spoofedGammaUrl = belUrl.replace('gm=g-factor', 'gm=mumax3');
        const recipientBel = createCalculatorStore({ wideViewSignal: signal(false) });
        await recipientBel.hydratePermalinkAsync(spoofedGammaUrl);
        assert.equal(recipientBel.gammaMode.value, 'mumax3');
        assert.equal(recipientBel.singleSourcePresetId.value, null);

        store.dispose();
        recipientBel.dispose();
    });

    it('falls back from WebGL-only OffscreenCanvas (getContext("2d") === null) to document.createElement("canvas") O(1) blit', async () => {
        const bloch32 = await analyzeInteractiveTopologyAsync({
            ansatz: {
                polarity: -1,
                vorticity: 1,
                helicityRad: Math.PI / 2,
                characteristicRadius: 18e-9,
            },
            grid: { Nx: 32, Ny: 32, Lx: 100e-9, Ly: 100e-9 },
        });
        assert.ok(bloch32.sampledGrid !== null);

        let docCanvasPutCalls = 0;
        let drawImageCalls = 0;
        let fillRectCalls = 0;

        // Simulate Safari 16.4-16.7 where `OffscreenCanvas` exists globally but `getContext('2d')` returns `null`,
        // while `document.createElement('canvas')` provides a working 2D context.
        class WebGlOnlyOffscreenCanvas implements OffscreenBlitSurfaceLike {
            width: number;
            height: number;
            constructor(w: number, h: number) {
                this.width = w;
                this.height = h;
            }
            getContext(_id: '2d') {
                return null;
            }
        }

        const mockDomDocument = {
            createElement(tag: string): OffscreenBlitSurfaceLike | null {
                if (tag !== 'canvas') return null;
                return {
                    width: 0,
                    height: 0,
                    getContext(_id: '2d') {
                        return {
                            putImageData() {
                                docCanvasPutCalls++;
                            },
                        };
                    },
                };
            },
        };

        const targetCtx: Canvas2DContextLike = {
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 1,
            lineCap: 'butt',
            lineJoin: 'miter',
            imageSmoothingEnabled: true,
            setTransform() {},
            clearRect() {},
            fillRect() {
                fillRectCalls++;
            },
            drawImage() {
                drawImageCalls++;
            },
            beginPath() {},
            moveTo() {},
            lineTo() {},
            stroke() {},
        };
        const targetCanvas: CanvasElementLike = {
            width: 0,
            height: 0,
            style: {},
            getContext: () => targetCtx,
        };

        const gObj = globalThis as Record<string, unknown>;
        const prevOffscreen = gObj.OffscreenCanvas;
        const prevDoc = gObj.document;
        gObj.OffscreenCanvas = WebGlOnlyOffscreenCanvas;
        gObj.document = mockDomDocument;
        try {
            const metrics = paintSpinTextureCanvas(targetCanvas, bloch32.sampledGrid, {
                cssWidth: 256,
                cssHeight: 256,
                devicePixelRatio: 2,
                showQuiver: false,
            });
            assert.equal(metrics.painted, true);
            assert.equal(metrics.blitMode, 'image-data');
            assert.equal(docCanvasPutCalls, 1);
            assert.equal(drawImageCalls, 1);
            assert.equal(fillRectCalls, 0);
        } finally {
            if (prevOffscreen === undefined) delete gObj.OffscreenCanvas;
            else gObj.OffscreenCanvas = prevOffscreen;
            if (prevDoc === undefined) delete gObj.document;
            else gObj.document = prevDoc;
        }

        // Also ensure throwing `createScratchSurface` never crashes and falls back to `fill-rect`
        const throwingFactoryMetrics = paintSpinTextureCanvas(targetCanvas, bloch32.sampledGrid, {
            cssWidth: 128,
            cssHeight: 128,
            devicePixelRatio: 1,
            showQuiver: false,
            createScratchSurface() {
                throw new Error('Synthetic scratch surface error');
            },
        });
        assert.equal(throwingFactoryMetrics.painted, true);
        assert.equal(throwingFactoryMetrics.blitMode, 'fill-rect');
        assert.equal(fillRectCalls, 32 * 32);
    });

    it('guards store .mx3 spintronics readiness, decouples combined SOT + Zhang-Li registers, and formats Joule barrier labels', async () => {
        const store = createCalculatorStore({ wideViewSignal: signal(false) });

        // 1. Enabling SOT with unset `J` blocks readiness instead of silently omitting SOT
        store.enableSot.value = true;
        store.fields.J.onInput('');
        assert.equal(store.promotionReadiness.mx3Codegen.value.ready, false);
        assert.equal(store.promotionReadiness.mx3Codegen.value.missingRequiredFields.includes('J'), true);
        assert.equal(await store.exportMx3ScriptAsync(), null);

        // 2. Enabling both SOT and Zhang-Li with valid parameters decouples SOT via `AddFieldTerm` (`custom-field`)
        //    so MuMax3 `Pol` and `J` registers never collide
        store.fields.J.onInput('10');
        store.enableZhangLi.value = true;
        assert.equal(store.promotionReadiness.mx3Codegen.value.ready, true);
        const combinedMx3 = await store.exportMx3ScriptAsync();
        assert.ok(combinedMx3 !== null && combinedMx3.valid);
        assert.equal(combinedMx3.script.includes('AddFieldTerm(Add(B_SOT_DL, B_SOT_FL))'), true);
        assert.equal(combinedMx3.script.includes('DisableSlonczewskiTorque = true'), true);
        assert.equal(combinedMx3.script.includes('Overwrites global Pol and J'), false);

        const diagCombined = await analyzeMx3ScriptAsync(combinedMx3.script);
        assert.equal(diagCombined.parseResult.extracted.hasCustomFieldTerm, true);
        assert.equal(
            diagCombined.diagnostics.some((d) => d.code === 'MX3_SPINTRONICS_REGISTER_CONFLICT'),
            false,
        );

        // 3. Simultaneous non-zero D_ind and D_bulk blocks .mx3 promotion readiness up front
        store.fields.D_bulk.setSiValue(1.0e-3);
        assert.equal(store.promotionReadiness.mx3Codegen.value.ready, false);
        store.fields.D_bulk.setSiValue(0);
        assert.equal(store.promotionReadiness.mx3Codegen.value.ready, true);

        // 4. `buildSkyrmionEnergyPlot` with `energyUnit: 'J'` formats barrier height label in `[J]`
        const bistableResp = processSkyrmionWorkerRequest({
            type: 'solve',
            requestId: 99,
            input: {
                A: 1.0e-11,
                K_u: 1.073e6,
                M_s: 1.3e6,
                t: 3.0e-9,
                D_ind: 1.75e-3,
                D_bulk: 0,
                B_z: 0.032,
                polarity: -1,
                helicityMode: 'neel',
            },
        });
        assert.equal(bistableResp.type, 'result');
        if (bistableResp.type === 'result' && bistableResp.result.barriers.length > 0) {
            const jPlot = buildSkyrmionEnergyPlot({
                solverResult: bistableResp.result,
                energyUnit: 'J',
            });
            const barrierMarker = jPlot.markers.find((m) => m.kind === 'barrier');
            assert.ok(barrierMarker?.label?.endsWith(' J'));
            assertNoNonFiniteOrNegZero(jPlot);
        }

        // 5. `pinSnapshot` rejects domain-invalid inputs in memory identically to `hydrateFromStorage`
        const snapMgr = createSnapshotManager({ storage: null });
        const pinned = snapMgr.pinSnapshot('A', {
            label: 'DomainGuard',
            inputs: { M_s: -100, A_ex: 1.5e-11 },
            outputs: {},
        });
        assert.equal('M_s' in pinned.inputs, false);
        assert.equal(pinned.inputs.A_ex, 1.5e-11);

        store.dispose();
    });

    it('enforces Stage 4 unit ordering (engineering first, canonical "(SI)" last) and dimensionless hygiene', () => {
        for (const key of Object.keys(CALCULATOR_FIELD_SPECS) as CalculatorFieldKey[]) {
            const spec = CALCULATOR_FIELD_SPECS[key];
            if (isDimensionlessFieldSpec(spec)) {
                assert.deepEqual(
                    spec.supportedUnits,
                    [''],
                    `Dimensionless field ${key} must have supportedUnits=[''] with zero '1' option`,
                );
                assert.equal(spec.siUnit, '');
                assert.equal(spec.engineeringUnit, '');
                assert.equal(formatUnitOptionLabel('', spec), '');
                assert.equal(formatUnitOptionLabel('1', spec), '');
            } else {
                assert.ok(
                    spec.supportedUnits.length >= 1,
                    `Expected dimensional field ${key} to list at least its canonical unit`,
                );
                const expectedSiOption =
                    spec.category === 'angle-deg' ? 'rad' : spec.siUnit;
                const lastUnit = spec.supportedUnits[spec.supportedUnits.length - 1];
                assert.equal(
                    lastUnit,
                    expectedSiOption,
                    `Expected canonical SI option '${expectedSiOption}' to sit last in ${key}.supportedUnits, got '${String(lastUnit)}'`,
                );
                if (spec.engineeringUnit !== expectedSiOption) {
                    assert.notEqual(
                        spec.supportedUnits[0],
                        expectedSiOption,
                        `Expected engineering unit first on ${key}, got SI '${expectedSiOption}'`,
                    );
                }

                // Verify formatUnitOptionLabel appends ' (SI)' strictly to canonical SI unit
                for (let idx = 0; idx < spec.supportedUnits.length; idx++) {
                    const u = spec.supportedUnits[idx]!;
                    const label = formatUnitOptionLabel(u, spec);
                    if (u === expectedSiOption) {
                        assert.equal(
                            label.endsWith(' (SI)'),
                            true,
                            `Expected SI label for ${key} (${u}) to end with ' (SI)', got '${label}'`,
                        );
                    } else {
                        assert.equal(
                            label.endsWith(' (SI)'),
                            false,
                            `Expected engineering label for ${key} (${u}) not to end with ' (SI)', got '${label}'`,
                        );
                    }
                    // Every formatted option label (including ' (SI)') resolves and round-trips cleanly
                    assert.equal(resolveFieldDisplayUnit(key, 'engineering', label), u);
                }
            }
        }

        // Exact A_ex order example from specification: pJ/m, nJ/m, erg/cm, J/m (SI)
        const aexLabels = CALCULATOR_FIELD_SPECS.A_ex.supportedUnits.map((u) =>
            formatUnitOptionLabel(u, CALCULATOR_FIELD_SPECS.A_ex),
        );
        assert.deepEqual(aexLabels, ['pJ/m', 'nJ/m', 'erg/cm', 'J/m (SI)']);

        // Round-trip conversion and controller selection with '(SI)' label suffix
        assert.equal(convertToSi(1.5e-11, 'J/m (SI)'), 1.5e-11);
        assert.equal(convertFromSi(1.5e-11, 'J/m (SI)'), 1.5e-11);
        const parsedSiSuffix = parseFieldInput('1.5e-11 J/m (SI)', 'A_ex', 'pJ/m');
        assert.equal(parsedSiSuffix.ok, true);
        if (parsedSiSuffix.ok) {
            assert.equal(parsedSiSuffix.siValue, 1.5e-11);
            assert.equal(parsedSiSuffix.explicitUnit, 'J/m');
        }

        // Legacy pasted '1' dimensionless unit token continues to parse backward-compatibly
        const parsedAlphaOne = parseFieldInput('0.02 1', 'alpha', '');
        assert.equal(parsedAlphaOne.ok, true);
        if (parsedAlphaOne.ok) {
            assert.equal(parsedAlphaOne.siValue, 0.02);
        }

        const unitMode = signal<'engineering' | 'si'>('engineering');
        const aexField = createNumericFieldController({
            fieldKey: 'A_ex',
            initialSiValue: 1.5e-11,
            unitSystem: unitMode,
        });
        aexField.setUnitOverride('J/m (SI)');
        assert.equal(aexField.displayUnit.value, 'J/m');
        assert.equal(aexField.displayText.value, '1.5e-11');
    });

    it('splits curated featured (6) vs full (33) Materials Explorer into distinct Vite async chunks and hydrates featured presets cleanly', async () => {
        const featuredSnap = await loadFeaturedMaterialsCatalogAsync();
        assert.equal(featuredSnap.featuredPresetList.length, 6);
        assert.equal(featuredSnap.regimeList.length, 6);
        assert.equal(featuredSnap.totalCatalogPresetCount, 33);

        // Verify Vite/Rolldown emits separate async chunks for materialsExplorerFeatured.ts vs materialsExplorer.ts
        const { build: viteBuild } = await import('vite');
        const calcEntry = fileURLToPath(new URL('../index.ts', import.meta.url));
        const buildOut = await viteBuild({
            logLevel: 'silent',
            build: {
                write: false,
                target: 'es2022',
                lib: {
                    entry: calcEntry,
                    formats: ['es'],
                    fileName: 'calculator-featured-split-probe',
                },
            },
        });
        const outputs = Array.isArray(buildOut) ? buildOut : [buildOut];
        const allItems = outputs.flatMap((o) => ('output' in o ? o.output : []));
        const entryChunk = allItems.find((item) => item.type === 'chunk' && item.isEntry);
        assert.ok(entryChunk && entryChunk.type === 'chunk', 'Expected entry chunk');

        assert.equal(
            entryChunk.moduleIds.some((id) =>
                id.replace(/\\/g, '/').includes('materialsExplorer'),
            ),
            false,
            'Synchronous entry chunk must not bundle either featured or full Materials Explorer',
        );

        const featuredOnlyChunks = allItems.filter((c) => {
            if (c.type !== 'chunk' || c.isEntry) return false;
            const norm = c.moduleIds.map((id) => id.replace(/\\/g, '/'));
            return (
                norm.some((id) => id.endsWith('micromag/materialsExplorerFeatured.ts')) &&
                !norm.some((id) => id.endsWith('micromag/materialsExplorer.ts'))
            );
        });
        const fullCatalogChunks = allItems.filter(
            (c) =>
                c.type === 'chunk' &&
                !c.isEntry &&
                c.moduleIds.some((id) =>
                    id.replace(/\\/g, '/').endsWith('micromag/materialsExplorer.ts'),
                ),
        );

        assert.ok(
            featuredOnlyChunks.length >= 1,
            'Expected a dedicated lightweight async chunk for materialsExplorerFeatured.ts that excludes materialsExplorer.ts',
        );
        assert.ok(
            fullCatalogChunks.length >= 1,
            'Expected a separate async chunk for the full 33-preset materialsExplorer.ts',
        );

        // Store applies featured and extended presets identically and hydrates featured permalinks
        const store = createCalculatorStore({ wideViewSignal: signal(false) });
        const applyFeat = await store.applyMaterialsPresetCleanAsync('fe3gate2-300k-huang-2026-synapse-sim');
        assert.equal(applyFeat.ok, true);
        assert.equal(store.singleSourcePresetId.value, 'fe3gate2-300k-huang-2026-synapse-sim');
        assert.equal(store.fields.M_s.siValue.value, 3.76e5);

        const urlFeat = store.encodePermalink();
        const storeHydrate = createCalculatorStore({ wideViewSignal: signal(false) });
        await storeHydrate.hydratePermalinkAsync(urlFeat);
        assert.equal(
            storeHydrate.singleSourcePresetId.value,
            'fe3gate2-300k-huang-2026-synapse-sim',
        );

        // Extended-series preset fallback still works
        const applyExt = await store.applyMaterialsPresetCleanAsync('pt-co-300k-metaxas-2007-0p6nm');
        assert.equal(applyExt.ok, true);
        assert.equal(store.singleSourcePresetId.value, 'pt-co-300k-metaxas-2007-0p6nm');

        store.dispose();
        storeHydrate.dispose();
    });

    it('renders tilted Fresnel L-TEM canvas buffers with 0 deg parity, +-15 deg Neel crescents, exact byte-level sign inversion, and tilt guards', async () => {
        const neelTopo = await analyzeInteractiveTopologyAsync({
            ansatz: {
                polarity: -1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 16e-9,
            },
            grid: { Nx: 64, Ny: 64, Lx: 100e-9, Ly: 100e-9 },
        });
        assert.ok(neelTopo.sampledGrid !== null);
        const grid = neelTopo.sampledGrid;

        // 1. 0 deg parity: pure Neel skyrmion remains uniform mid-gray (invisible)
        const bufDefault = computeFresnelLtemRgbaBuffer(grid);
        const bufZero = computeFresnelLtemRgbaBuffer(grid, { tiltDeg: 0 });
        assert.equal(bufDefault.valid, true);
        assert.equal(bufZero.valid, true);
        assert.equal(bufZero.effectiveTiltDeg, 0);
        assert.equal(bufZero.foreshorteningCosBeta, 1);
        assert.deepEqual(bufZero.data, bufDefault.data);
        assert.ok(
            bufZero.maxGrayDeviation <= 1,
            `Expected invisible pure Neel at 0 deg (maxGrayDeviation <= 1), got ${bufZero.maxGrayDeviation}`,
        );

        // 2. +-15 deg tilted Fresnel L-TEM: strong bipolar crescents + exact pixel-by-pixel contrast inversion
        const bufPlus15 = computeFresnelLtemRgbaBuffer(grid, { tiltDeg: 15 });
        const bufMinus15 = computeFresnelLtemRgbaBuffer(grid, { tiltDeg: -15 });
        assert.equal(bufPlus15.valid, true);
        assert.equal(bufMinus15.valid, true);
        assert.equal(bufPlus15.effectiveTiltDeg, 15);
        assert.equal(bufMinus15.effectiveTiltDeg, -15);
        assert.ok(
            bufPlus15.maxGrayDeviation >= 80,
            `Expected strong bipolar contrast at +15 deg (>= 80), got ${bufPlus15.maxGrayDeviation}`,
        );
        assert.equal(bufPlus15.maxGrayDeviation, bufMinus15.maxGrayDeviation);

        // Cross-module numerical parity with micromag/topology.ts computeTiltedFresnelPhaseGradientGrid
        const topoMod = await loadTopologyModule();
        const kernelPlus15 = topoMod.computeTiltedFresnelPhaseGradientGrid(grid, { tiltDeg: 15 });
        assert.equal(kernelPlus15.valid, true);
        assert.ok(
            Math.abs(bufPlus15.maxAbsCurlZ - kernelPlus15.maxAbsEffectiveCurlZ) <=
                1e-12 * kernelPlus15.maxAbsEffectiveCurlZ,
        );

        // Verify left vs right halves on mid-row have opposite bright/dark crescents and invert sign at -15 deg
        const midRow = 31;
        const leftGrayPlus = bufPlus15.data[4 * (midRow * 64 + 22)]!;
        const rightGrayPlus = bufPlus15.data[4 * (midRow * 64 + 41)]!;
        const leftGrayMinus = bufMinus15.data[4 * (midRow * 64 + 22)]!;
        const rightGrayMinus = bufMinus15.data[4 * (midRow * 64 + 41)]!;
        assert.ok(Math.abs(leftGrayPlus - 128) >= 50);
        assert.ok((leftGrayPlus - 128) * (rightGrayPlus - 128) < 0);
        assert.ok((leftGrayPlus - 128) * (leftGrayMinus - 128) < 0);
        assert.ok((rightGrayPlus - 128) * (rightGrayMinus - 128) < 0);

        // Cross-module pixel-by-pixel parity with micromag/topology.ts exact (1 / cos^2(beta)) kernel
        const charLen = Math.max(0.15 * Math.min(grid.Lx, grid.Ly), Math.max(grid.dx, grid.dy));
        const normScale = Math.max(kernelPlus15.maxAbsEffectiveCurlZ, 0.5 / charLen);
        for (let row = 0; row < grid.Ny; row++) {
            const iy = grid.Ny - 1 - row;
            for (let col = 0; col < grid.Nx; col++) {
                const cVal = kernelPlus15.effectiveCurlField[col * grid.Ny + iy]!;
                const scaledDelta = 118 * Math.tanh((-1 * cVal * 1.4) / normScale);
                const signedOffset =
                    scaledDelta === 0
                        ? 0
                        : scaledDelta > 0
                          ? Math.round(scaledDelta)
                          : -Math.round(-scaledDelta);
                const expectedGray = Math.min(255, Math.max(0, 128 + signedOffset));
                const actualGray = bufPlus15.data[4 * (row * grid.Nx + col)]!;
                assert.equal(
                    actualGray,
                    expectedGray,
                    `Pixel (${row},${col}) diverged from topology.ts kernel: actual=${actualGray}, expected=${expectedGray}`,
                );
            }
        }

        // Direct quantitative 1 / cos^2(beta) canvas buffer scaling on an x-invariant shear field
        const shearSpins = new Float64Array(grid.flatSpins.length);
        const alphaShear = 0.01 / 1e-9;
        for (let ix = 0; ix < grid.Nx; ix++) {
            for (let iy = 0; iy < grid.Ny; iy++) {
                const y = grid.yCoords[iy]!;
                const ay = alphaShear * y;
                const base = 3 * (ix * grid.Ny + iy);
                shearSpins[base] = Math.sin(ay);
                shearSpins[base + 1] = 0;
                shearSpins[base + 2] = Math.cos(ay);
            }
        }
        const shearGrid = { ...grid, flatSpins: shearSpins };
        const shear0 = computeFresnelLtemRgbaBuffer(shearGrid, { tiltDeg: 0 });
        const shear30 = computeFresnelLtemRgbaBuffer(shearGrid, { tiltDeg: 30 });
        const shear45 = computeFresnelLtemRgbaBuffer(shearGrid, { tiltDeg: 45 });
        assert.ok(
            Math.abs(shear30.maxAbsCurlZ / shear0.maxAbsCurlZ - 4 / 3) < 5e-4,
            `Expected 1/cos^2(30 deg) = 4/3 canvas curl ratio, got ${shear30.maxAbsCurlZ / shear0.maxAbsCurlZ}`,
        );
        assert.ok(
            Math.abs(shear45.maxAbsCurlZ / shear0.maxAbsCurlZ - 2) < 1e-3,
            `Expected 1/cos^2(45 deg) = 2 canvas curl ratio, got ${shear45.maxAbsCurlZ / shear0.maxAbsCurlZ}`,
        );

        // Exact 0-LSB byte-level inversion when in-plane curl vanishes identically (pure OOP bubble m_x = m_y = 0)
        const pureOopSpins = new Float64Array(grid.flatSpins.length);
        for (let i = 0; i < grid.Nx * grid.Ny; i++) {
            pureOopSpins[3 * i + 2] = grid.flatSpins[3 * i + 2]!;
        }
        const pureOopGrid = { ...grid, flatSpins: pureOopSpins };
        const oopPlus15 = computeFresnelLtemRgbaBuffer(pureOopGrid, { tiltDeg: 15 });
        const oopMinus15 = computeFresnelLtemRgbaBuffer(pureOopGrid, { tiltDeg: -15 });
        assert.ok(oopPlus15.maxGrayDeviation >= 80);
        for (let px = 0; px < 64 * 64; px++) {
            assert.equal(
                (oopPlus15.data[4 * px]! - 128) + (oopMinus15.data[4 * px]! - 128),
                0,
                `Exact curl-free OOP pixel ${px} failed zero-tolerance +15/-15 inversion`,
            );
        }

        // 3. Boundary guards on invalid/extreme tiltDeg in both buffer and canvas painter
        const mockCtx: Canvas2DContextLike = {
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 1,
            lineCap: 'butt',
            lineJoin: 'miter',
            setTransform() {},
            clearRect() {},
            fillRect() {},
            beginPath() {},
            moveTo() {},
            lineTo() {},
            stroke() {},
        };
        const mockCanvas: CanvasElementLike = {
            width: 0,
            height: 0,
            style: {},
            getContext: () => mockCtx,
        };

        const okPaint = paintFresnelLtemCanvas(mockCanvas, grid, {
            cssWidth: 128,
            cssHeight: 128,
            tiltDeg: 15,
        });
        assert.equal(okPaint.painted, true);
        assert.equal(okPaint.effectiveTiltDeg, 15);
        assert.ok(okPaint.maxGrayDeviation >= 80);

        for (const badTilt of [
            Number.NaN,
            Number.POSITIVE_INFINITY,
            MAX_CANVAS_LTEM_TILT_DEG + 1,
            -(MAX_CANVAS_LTEM_TILT_DEG + 5),
        ]) {
            const badBuf = computeFresnelLtemRgbaBuffer(grid, { tiltDeg: badTilt });
            assert.equal(badBuf.valid, false);
            const badPaint = paintFresnelLtemCanvas(mockCanvas, grid, {
                cssWidth: 128,
                cssHeight: 128,
                tiltDeg: badTilt,
            });
            assert.equal(badPaint.painted, false);
        }
    });

    it('enforces Stage 4 calc-final JSX escape hygiene, Split B initial closure, and .mx3 B_ext/preset-badge sync', async () => {
        const finalDir = path.join(REPO_ROOT, 'src', 'components', 'calculator', 'final');
        const finalAstroPath = path.join(REPO_ROOT, 'src', 'pages', 'calculator.astro');
        const finalFiles = [
            ...fs.readdirSync(finalDir).map((f) => path.join(finalDir, f)),
            finalAstroPath,
        ];

        for (const fp of finalFiles) {
            const rel = path.relative(REPO_ROOT, fp);
            const src = fs.readFileSync(fp, 'utf8');
            assert.equal(src.includes('\u2014'), false, `Forbidden U+2014 em-dash in ${rel}`);
            assert.equal(
                /shadow-(sm|md|lg|xl|2xl|inner)\b/.test(src),
                false,
                `Forbidden shadow-* utility in ${rel}`,
            );
            assert.equal(
                src.includes('inline-baseline'),
                false,
                `Invalid CSS display: inline-baseline in ${rel}`,
            );
            assert.equal(
                /dangerouslySetInnerHTML|\.innerHTML\s*=|\beval\s*\(|new\s+Function\s*\(/.test(src),
                false,
                `Forbidden unsafe DOM/eval construct in ${rel}`,
            );
            if (fp.endsWith('.astro')) {
                assert.equal(/<style\b/i.test(src), false, `Forbidden <style> tag in ${rel}`);
            }
            for (const bm of src.matchAll(/<button\b[^>]*>/gs)) {
                assert.equal(
                    /\btype=/.test(bm[0]),
                    true,
                    `Missing explicit type attribute on <button> in ${rel}: ${bm[0]}`,
                );
            }
        }

        // Compile CalcFinalApp.tsx via in-memory Vite 8 / Rolldown with Preact JSX transform
        // and verify zero literal \\uXXXX JSX attribute/text escape leaks and zero Split B leaks!
        const { build: viteBuild } = await import('vite');
        const buildResult = await viteBuild({
            root: REPO_ROOT,
            logLevel: 'silent',
            worker: {
                format: 'es',
            },
            build: {
                write: false,
                minify: false,
                target: 'es2022',
                rollupOptions: {
                    input: path.join(finalDir, 'CalcFinalApp.tsx'),
                    preserveEntrySignatures: 'exports-only',
                },
            },
        });
        const outputs = Array.isArray(buildResult) ? buildResult : [buildResult];
        const chunks = outputs
            .flatMap((o) => ('output' in o ? o.output : []))
            .filter((item): item is Extract<typeof item, { type: 'chunk' }> => item.type === 'chunk');
        assert.ok(chunks.length >= 6, 'Expected CalcFinalApp entry + lazy lab/modal/Split-B chunks');

        const entryChunk = chunks.find((c) => c.isEntry);
        assert.ok(entryChunk, 'Expected CalcFinalApp entry chunk');
        assert.equal(
            entryChunk.code.includes('MATERIALS_EXPLORER_PRESET_LIST'),
            false,
            'CalcFinalApp entry chunk must not inline full 33-preset catalog',
        );
        assert.equal(
            entryChunk.code.includes('FEATURED_MATERIALS_EXPLORER_PRESET_LIST'),
            false,
            'CalcFinalApp entry chunk must lazy-load featured presets on modal open',
        );

        for (const ch of chunks) {
            // Check for literal backslash-u escape sequences inside string literals produced by JSX attribute/text mistakes
            const badLiteralEscapes = [...ch.code.matchAll(/\\{2}u[0-9a-fA-F]{4}/g)];
            assert.equal(
                badLiteralEscapes.length,
                0,
                `Found literal \\\\uXXXX escape leak in compiled chunk ${ch.fileName}: ${badLiteralEscapes
                    .slice(0, 3)
                    .map((m) => m[0])
                    .join(', ')}`,
            );
        }

        // Verify applyExtractedMx3ToStore extracts B_ext, FreeLayerThickness, 3D box dimensions,
        // and invalidates singleSourcePresetId even for mesh-only .mx3 imports.
        const { applyExtractedMx3ToStore, describeConciseRegime } = await import(
            '../../../components/calculator/final/finalTypes.ts'
        );
        const store = createCalculatorStore();
        await store.applyMaterialsPresetCleanAsync('pt-co-300k-sampaio-2013');
        assert.equal(store.singleSourcePresetId.value, 'pt-co-300k-sampaio-2013');

        // Verify DmiChiralityStateHint underlying store chirality contract for Pt/Co (D_ind > 0, p = -1)
        assert.equal(store.chiralityPreview.value.cycloidHandedness, 'left-handed');
        assert.equal(store.chiralityPreview.value.neelDirection, 'outward');

        const meshAndFieldReport = await analyzeMx3ScriptAsync(`
            SetGridsize(128, 64, 2)
            SetCellsize(2e-9, 2e-9, 1e-9)
            B_ext = vector(0.03, 0.04, 0.12)
            FreeLayerThickness = 1.6e-9
        `);
        const applied = applyExtractedMx3ToStore(store, meshAndFieldReport);
        assert.ok(applied.length >= 3);
        assert.equal(store.singleSourcePresetId.value, null);
        assert.equal(store.fields.Nx.siValue.value, 128);
        assert.equal(store.fields.Ny.siValue.value, 64);
        assert.equal(store.fields.Nz.siValue.value, 2);
        assert.ok(Math.abs((store.fields.Lx.siValue.value ?? 0) - 256e-9) < 1e-18);
        assert.ok(Math.abs((store.fields.Ly.siValue.value ?? 0) - 128e-9) < 1e-18);
        assert.ok(Math.abs((store.fields.Lz.siValue.value ?? 0) - 2e-9) < 1e-18);
        assert.ok(Math.abs((store.fields.B_z.siValue.value ?? 0) - 0.12) < 1e-15);
        assert.ok(Math.abs((store.fields.B_ext.siValue.value ?? 0) - 0.13) < 1e-15);
        assert.ok(Math.abs((store.fields.t_FM.siValue.value ?? 0) - 1.6e-9) < 1e-18);

        const regime = describeConciseRegime(store.coreStatics.value);
        assert.equal(regime.axisKind, 'pma');
        assert.equal(regime.axisBadge.en.includes('K_eff'), false);

        store.dispose();
    });

    it('verifies Stage 4-R1 feature-aware .mx3 extraction + lab recommendations, localized l_c invalidity pills, SVG metadata/legend serialization, and 70 unified (i) cards', async () => {
        const {
            applyExtractedMx3ToStore,
            buildActiveParameterSubtitle,
            localizeQuantityInvalidity,
            recommendLabsForMx3Report,
        } = await import('../../../components/calculator/final/finalTypes.ts');
        const { createServer: createViteServer } = await import('vite');
        const viteSsr = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false },
            appType: 'custom',
        });
        let DERIVED_QUANTITY_INFO: Record<
            string,
            {
                equation: () => unknown;
                meaning: { en: string; zh: string };
                convention: { en: string; zh: string };
            }
        >;
        try {
            const mathSemMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/MathSemantics.tsx',
            );
            DERIVED_QUANTITY_INFO = mathSemMod.DERIVED_QUANTITY_INFO;
        } finally {
            await viteSsr.close();
        }

        // 1. Feature-aware .mx3 import with outputFormat = OVF1_TEXT, SOT, Temp, and sinc FMR excitation
        const richMx3 = `
            SetGridsize(128, 128, 1)
            SetCellsize(1.5e-9, 1.5e-9, 0.8e-9)
            outputFormat = OVF1_TEXT
            SnapshotFormat = "png"
            FilenameFormat = "%s_%06d"
            SetSolver(6)

            Msat = 620e3
            Aex = 14e-12
            Ku1 = 750e3
            anisU = vector(0, 0, 1)
            Dind = 3.2e-3
            alpha = 0.04

            // SOT Slonczewski mapping + built-in enum
            FixedLayerPosition = FIXEDLAYER_TOP
            FreeLayerThickness = 0.8e-9
            FixedLayer = vector(0, -1, 0)
            Lambda = 1
            Pol = 0.12
            EpsilonPrime = 0.0036
            DisableZhangLiTorque = true
            J = vector(0, 0, 2.5e11)

            // Finite temperature + FixDt
            Temp = 300
            FixDt = 40e-15

            // Broadband FMR sinc pulse + sampling
            B_ext = vector(0, 0.08, 0.0025 * sinc(2 * pi * 35e9 * (t - 200e-12)))
            TableAdd(E_total)
            TableAutoSave(5e-12)
            AutoSave(m, 100e-12)
            Run(8e-9)
        `;

        const report = await analyzeMx3ScriptAsync(richMx3);
        const parseErrors = report.diagnostics.filter((d) => d.code === 'MX3_PARSE_ERROR');
        assert.equal(
            parseErrors.length,
            0,
            `Expected 0 MX3_PARSE_ERROR on valid OVF1_TEXT/SOT/sinc script, got: ${JSON.stringify(parseErrors)}`,
        );

        // Every diagnostic emitted must carry non-empty natural Chinese messageZh and remediationZh
        for (const diag of report.diagnostics) {
            assert.ok(
                typeof diag.messageZh === 'string' && diag.messageZh.length > 0,
                `Missing messageZh on diagnostic ${diag.code}`,
            );
            assert.ok(
                /[\u4e00-\u9fff]/.test(diag.messageZh),
                `Expected Chinese characters in messageZh for ${diag.code}: ${diag.messageZh}`,
            );
            assert.ok(
                typeof diag.remediationZh === 'string' && /[\u4e00-\u9fff]/.test(diag.remediationZh),
                `Expected Chinese characters in remediationZh for ${diag.code}`,
            );
        }

        const store = createCalculatorStore();
        const applied = applyExtractedMx3ToStore(store, report);
        assert.ok(applied.length >= 10);
        assert.equal(store.enableSot.value, true);
        assert.equal(store.enableZhangLi.value, false);
        assert.ok(Math.abs((store.fields.theta_SH.siValue.value ?? 0) - 0.12) < 1e-12);
        // MuMax3 cuda/slonczewski2.cu at Lambda = 1: EpsilonPrime = 0.5 * Pol * eta_FL -> eta_FL = 2 * 0.0036 / 0.12 = 0.06
        assert.ok(Math.abs((store.fields.eta_FL.siValue.value ?? 0) - 0.06) < 1e-12);
        assert.ok(Math.abs((store.fields.J.siValue.value ?? 0) - 2.5e11) < 1e-3);
        assert.equal(store.fields.T.siValue.value, 300);
        assert.ok(Math.abs((store.fields.dt.siValue.value ?? 0) - 40e-15) < 1e-24);
        assert.ok(Math.abs((store.fields.B_ext.siValue.value ?? 0) - 0.08) < 1e-12);
        assert.ok(Math.abs((store.fields.B_rf.siValue.value ?? 0) - 0.0025) < 1e-12);
        assert.ok(Math.abs((store.fields.f_max.siValue.value ?? 0) - 35e9) < 1e-2);
        assert.ok(Math.abs((store.fields.t_0.siValue.value ?? 0) - 200e-12) < 1e-21);
        assert.ok(Math.abs((store.fields.dt_sample.siValue.value ?? 0) - 5e-12) < 1e-21);
        assert.ok(Math.abs((store.fields.T_total.siValue.value ?? 0) - 8e-9) < 1e-18);

        // Exact round-trip check: exporting .mx3 from store with pure SOT and re-importing preserves eta_FL & theta_SH;
        // exporting combined SOT (AddFieldTerm) + Zhang-Li and re-importing preserves enableSot, enableZhangLi, and Zhang-Li Pol!
        const pureSotExport = await store.exportMx3ScriptAsync();
        assert.ok(pureSotExport !== null && pureSotExport.valid);
        assert.ok(pureSotExport.script.includes('EpsilonPrime = 0.0036'));

        store.enableZhangLi.value = true;
        store.fields.Pol.setSiValue(0.45);
        store.fields.xi.setSiValue(0.02);
        const combinedExport = await store.exportMx3ScriptAsync();
        assert.ok(combinedExport !== null && combinedExport.valid);
        const combinedRep = await analyzeMx3ScriptAsync(combinedExport.script);
        const recipientCombined = createCalculatorStore();
        applyExtractedMx3ToStore(recipientCombined, combinedRep);
        assert.equal(recipientCombined.enableSot.value, true);
        assert.equal(recipientCombined.enableZhangLi.value, true);
        assert.ok(Math.abs((recipientCombined.fields.Pol.siValue.value ?? 0) - 0.45) < 1e-12);
        // theta_SH must NOT be overwritten by Zhang-Li Pol = 0.45
        assert.notEqual(recipientCombined.fields.theta_SH.siValue.value, 0.45);
        recipientCombined.dispose();

        // SetMesh in-place Guided Mesh Repair preserves PBC repeats
        const primeSetMesh = 'SetMesh(137, 128, 1, 2e-9, 2e-9, 0.8e-9, 3, 3, 0)\nMsat = 580e3\nAex = 15e-12';
        const primeSetMeshRep = await analyzeMx3ScriptAsync(primeSetMesh);
        const repairedSetMesh = applyGuidedMeshRepairToScript(primeSetMesh, primeSetMeshRep);
        assert.equal(repairedSetMesh.repaired, true);
        assert.equal(primeSetMeshRep.guidedMeshAdvisor?.suggestion?.after.Nx, 135);
        assert.ok(repairedSetMesh.script.startsWith('SetMesh(135, 128, 1,'));
        assert.ok(repairedSetMesh.script.includes(', 3, 3, 0)'));

        const recs = recommendLabsForMx3Report(report);
        const recIds = recs.map((r) => r.id);
        assert.ok(recIds.includes('rec-spintronics'));
        assert.ok(recIds.includes('rec-fmr'));
        assert.ok(recIds.includes('rec-thermal'));
        assert.ok(recIds.includes('rec-skyrmion'));
        for (const rec of recs) {
            assert.ok(rec.buttonLabel.en.length > 0 && /[\u4e00-\u9fff]/.test(rec.buttonLabel.zh));
            assert.ok(rec.reason.en.length > 0 && /[\u4e00-\u9fff]/.test(rec.reason.zh));
            assert.equal(rec.buttonLabel.en.includes('\u2014'), false);
            assert.equal(rec.reason.zh.includes('\u2014'), false);
        }

        // 2. Compact localized l_c invalidity pill when kappa >= 1 (sigma_DW <= 0)
        store.fields.D_ind.setSiValue(6.5e-3);
        const staticsOver = store.coreStatics.value;
        assert.ok(staticsOver && staticsOver.valid);
        assert.notEqual(staticsOver.l_c.status, 'ok');
        const locInvalid = localizeQuantityInvalidity(staticsOver.l_c);
        assert.equal(locInvalid.pill.en, 'N/A (\u03ba \u2265 1)');
        assert.equal(locInvalid.pill.zh, '\u4e0d\u9002\u7528 (\u03ba \u2265 1)');
        assert.ok(locInvalid.detail !== null);
        assert.ok(locInvalid.detail.en.includes('Thiele'));
        assert.ok(/[\u4e00-\u9fff]/.test(locInvalid.detail.zh));

        // 3. Publication SVG serialization embeds title, multi-line wrapped active parameter subtitle (zero right-edge overflow), and legend
        store.fields.D_ind.setSiValue(3.0e-3);
        const committed = store.commitTier2Plots();
        assert.ok(committed !== null);
        const longSubtitle = buildActiveParameterSubtitle(
            store,
            'Ansatz R=15 nm, p=-1, m=1, \u03b3_h=0\u00b0, \u03b2=+15\u00b0',
        );
        assert.ok(longSubtitle.length > 100);
        const pubSvg = serializePublicationSvg(committed.domainWall, {
            theme: 'light',
            subtitle: longSubtitle,
            titleOverride: '一维 Walker 磁畴壁自旋剖面与网格离散采样',
        });
        assert.ok(pubSvg.includes('xmlns="http://www.w3.org/2000/svg"'));
        assert.ok(/\bwidth="\d+"/.test(pubSvg) && /\bheight="\d+"/.test(pubSvg));
        assert.ok(pubSvg.includes(escapeXml('一维 Walker 磁畴壁自旋剖面与网格离散采样')));
        assert.ok(pubSvg.includes('M_s='));
        assert.ok(pubSvg.includes('\u03b2=+15\u00b0'));
        assert.ok(pubSvg.includes('data-svg-legend="true"'));
        assert.equal(pubSvg.includes('var(--'), false);
        // Verify subtitle was wrapped across >= 2 <text> lines so no single line exceeds 86 characters
        const subtitleMatches = [...pubSvg.matchAll(/font-size="10\.5">([^<]+)<\/text>/g)].map(
            (m) => m[1] ?? '',
        );
        assert.ok(
            subtitleMatches.length >= 2,
            `Expected long parameter subtitle (${longSubtitle.length} chars) to wrap onto >= 2 SVG text lines`,
        );
        for (const sLine of subtitleMatches) {
            assert.ok(
                sLine.length <= 86,
                `Expected wrapped SVG subtitle line <= 86 chars to prevent 640px right-edge clipping, got ${sLine.length}: '${sLine}'`,
            );
        }

        // Zero-temperature invalidity pill and .mx3 codegen warning localization checks
        const { localizeMx3CodegenWarning } = await import(
            '../../../components/calculator/final/finalTypes.ts'
        );
        const zeroTempOut = await runThermalFluctuationsAsync({ T: 0, V_cell: 1e-27, K_eff: 5e5 });
        const zeroTempInvalid = localizeQuantityInvalidity(zeroTempOut.B_th_rms);
        assert.equal(zeroTempInvalid.pill.en, 'N/A (T = 0 K)');
        assert.equal(zeroTempInvalid.pill.zh, '\u4e0d\u9002\u7528 (T = 0 K)');
        const codegenWarnLoc = localizeMx3CodegenWarning(
            'Temp > 0 specified without FixDt: set an explicit FixDt > 0 in MuMax3.',
        );
        assert.ok(/[\u4e00-\u9fff]/.test(codegenWarnLoc.zh));
        assert.ok(codegenWarnLoc.zh.includes('SetSolver(2)'));
        const zhangLiWarnLoc = localizeMx3CodegenWarning(
            'MuMax3 cuda/zhangli2.cu hardcodes Lande g = 2 in u_mx3, whereas active g = 2.17 shifts physical u_LLG by +8.50%. Scale MuMax3 Pol to 0.48825 (Pol * g / 2) if exact u_LLG parity is required.',
        );
        assert.ok(zhangLiWarnLoc.zh.includes('MuMax3 内核 cuda/zhangli2.cu'));
        assert.ok(zhangLiWarnLoc.zh.includes('2.17') && zhangLiWarnLoc.zh.includes('+8.50%'));

        // 4. All 70 unified 3-section (i) parameter info definitions are complete and em-dash free
        const infoKeys = Object.keys(DERIVED_QUANTITY_INFO);
        assert.ok(
            infoKeys.length >= 70,
            `Expected >= 70 DERIVED_QUANTITY_INFO entries across Core + Specialized Labs, got ${infoKeys.length}`,
        );
        for (const [key, entry] of Object.entries(DERIVED_QUANTITY_INFO)) {
            assert.ok(entry.equation() !== null, `Null equation VNode on ${key}`);
            assert.ok(entry.meaning.en.length > 8, `Short EN meaning on ${key}`);
            assert.ok(/[\u4e00-\u9fff]/.test(entry.meaning.zh), `Missing ZH meaning on ${key}`);
            assert.ok(entry.convention.en.length > 8, `Short EN convention on ${key}`);
            assert.ok(
                /[\u4e00-\u9fff]/.test(entry.convention.zh),
                `Missing ZH convention on ${key}`,
            );
            assert.equal(entry.meaning.en.includes('\u2014'), false, `U+2014 in ${key} meaning.en`);
            assert.equal(entry.meaning.zh.includes('\u2014'), false, `U+2014 in ${key} meaning.zh`);
            assert.equal(
                entry.convention.en.includes('\u2014'),
                false,
                `U+2014 in ${key} convention.en`,
            );
            assert.equal(
                entry.convention.zh.includes('\u2014'),
                false,
                `U+2014 in ${key} convention.zh`,
            );
        }

        store.dispose();
    });

    it('verifies Stage 4-R2 async chunk registry race safety, 33-preset clean-load mesh hygiene, SQUID/mesh 5-sig-fig formatting, 159 (i) cards + UI views with zero raw ASCII math leaks, and slimmed sync closure', async () => {
        // 1. Race-safe, deduplicated, retryable async chunk registry (eliminates mid-load deadlock)
        const { createAsyncChunkRegistry } = await import(
            '../../../components/calculator/final/asyncViewLoader.ts'
        );

        let aCalls = 0;
        let bCalls = 0;
        let cCalls = 0;
        let dShouldFail = true;
        let dCalls = 0;

        let resolveA!: (val: string) => void;
        let resolveC!: (val: string) => void;

        const registry = createAsyncChunkRegistry<
            Record<'labA' | 'labB' | 'labC' | 'labD', string>
        >({
            labA: () => {
                aCalls += 1;
                return new Promise<string>((res) => {
                    resolveA = res;
                });
            },
            labB: async () => {
                bCalls += 1;
                return 'ComponentB';
            },
            labC: () => {
                cCalls += 1;
                return new Promise<string>((res) => {
                    resolveC = res;
                });
            },
            labD: async () => {
                dCalls += 1;
                if (dShouldFail) {
                    throw new Error('simulated chunk network timeout');
                }
                return 'ComponentD_Recovered';
            },
        });

        let notifications = 0;
        const unsub = registry.subscribe(() => {
            notifications += 1;
        });

        // Pre-load labB (simulates an already-visited lab)
        assert.equal(await registry.load('labB'), 'ComponentB');
        assert.equal(registry.getResolved('labB'), 'ComponentB');
        assert.equal(bCalls, 1);

        // Start loading labA (slow chunk in flight), warm('labA') & concurrent load('labA') must deduplicate
        const pA1 = registry.load('labA');
        registry.warm('labA');
        const pA2 = registry.load('labA');
        assert.equal(aCalls, 1, 'In-flight chunk import must be deduplicated');
        assert.equal(pA1, pA2);
        assert.equal(registry.isLoading('labA'), true);

        // Switch mid-flight to already-loaded labB -> must be immediately available (0 ms, no global tabLoading deadlock!)
        assert.equal(registry.getResolved('labB'), 'ComponentB');
        assert.equal(registry.isLoading('labB'), false);

        // Switch mid-flight to slow labC while labA is still pending
        const pC = registry.load('labC');
        assert.equal(registry.isLoading('labC'), true);

        // Resolve labC BEFORE labA (out-of-order network completion)
        resolveC('ComponentC');
        assert.equal(await pC, 'ComponentC');
        assert.equal(registry.getResolved('labC'), 'ComponentC');
        assert.equal(registry.isLoading('labC'), false);
        assert.equal(registry.isLoading('labA'), true);

        // Now labA finishes in the background -> cached cleanly for instant future return!
        resolveA('ComponentA');
        assert.equal(await pA1, 'ComponentA');
        assert.equal(registry.getResolved('labA'), 'ComponentA');
        assert.equal(registry.isLoading('labA'), false);
        assert.equal(aCalls, 1);
        assert.equal(cCalls, 1);

        // Failure & retry recovery without page refresh
        await assert.rejects(() => registry.load('labD'), /simulated chunk network timeout/);
        assert.equal(registry.isLoading('labD'), false);
        assert.match(registry.getError('labD') ?? '', /simulated chunk network timeout/);
        assert.equal(registry.getResolved('labD'), undefined);

        dShouldFail = false;
        const recovered = await registry.retry('labD');
        assert.equal(recovered, 'ComponentD_Recovered');
        assert.equal(registry.getError('labD'), null);
        assert.equal(registry.getResolved('labD'), 'ComponentD_Recovered');
        assert.equal(dCalls, 2);
        assert.ok(notifications >= 6);
        assert.ok(registry.getVersion() >= notifications);
        unsub();

        // Render-to-useEffect tear guard (Firefox/WebKit pointerenter warm() race):
        // when warm() resolves while zero listeners are attached yet, getVersion() MUST still advance.
        let resolveWarmGap!: (val: string) => void;
        const gapRegistry = createAsyncChunkRegistry<Record<'popover', string>>({
            popover: () =>
                new Promise<string>((res) => {
                    resolveWarmGap = res;
                }),
        });
        const renderSnapshotVersion = gapRegistry.getVersion();
        gapRegistry.warm('popover');
        resolveWarmGap('DerivedEquationCard');
        await Promise.resolve();
        await Promise.resolve();
        assert.equal(gapRegistry.getResolved('popover'), 'DerivedEquationCard');
        assert.ok(
            gapRegistry.getVersion() > renderSnapshotVersion,
            'getVersion() must advance even when warm() resolves before useEffect subscribes',
        );

        // 2. All 33 literature presets: clean-load mesh hygiene (zero stale coarse mesh / 3D prism bleed)
        const catalog = await loadMaterialsExplorerCatalogAsync();
        assert.equal(catalog.presetList.length, 33);

        const presetStore = createCalculatorStoreCore();
        let recommendedCount = 0;
        let partialNoMeshCount = 0;
        let mx3VerifiedCompleteCount = 0;

        for (const preset of catalog.presetList) {
            // Pollute store with a stale coarse 3D prism mesh + PBC before each clean preset load
            presetStore.demagMode.value = 'aharoni-prism';
            presetStore.fields.Nx.setSiValue(65);
            presetStore.fields.Ny.setSiValue(65);
            presetStore.fields.Nz.setSiValue(15);
            presetStore.fields.dx.setSiValue(12e-9);
            presetStore.fields.dy.setSiValue(12e-9);
            presetStore.fields.dz.setSiValue(12e-9);
            presetStore.fields.Lx.setSiValue(780e-9);
            presetStore.fields.Ly.setSiValue(780e-9);
            presetStore.fields.Lz.setSiValue(180e-9);
            presetStore.fields.PBC_x.setSiValue(4);

            const res = await presetStore.applyMaterialsPresetCleanAsync(preset.id);
            assert.equal(res.ok, true, `Clean load failed for ${preset.id}`);
            assert.equal(
                presetStore.demagOverrideMode.value,
                'auto',
                `Expected demagOverrideMode reset to 'auto' on ${preset.id}`,
            );
            assert.equal(
                presetStore.fields.PBC_x.siValue.value,
                0,
                `Expected PBC_x reset to 0 on ${preset.id}`,
            );
            assert.equal(
                presetStore.demagMode.value,
                'aharoni-prism',
                `Expected Auto (from PBC) with open PBC = 0 to resolve to aharoni-prism on ${preset.id}`,
            );

            if (preset.recommendedMesh !== null) {
                recommendedCount += 1;
                const rm = preset.recommendedMesh;
                assert.equal(presetStore.fields.Nx.siValue.value, rm.Nx);
                assert.equal(presetStore.fields.Ny.siValue.value, rm.Ny);
                assert.equal(presetStore.fields.Nz.siValue.value, rm.Nz);
                assert.ok(Math.abs((presetStore.fields.dx.siValue.value ?? 0) - rm.dx) < 1e-18);
                assert.ok(
                    Math.abs((presetStore.fields.Lx.siValue.value ?? 0) - rm.Nx * rm.dx) < 1e-18,
                    `Expected Lx synced to recommendedMesh on ${preset.id}`,
                );
                assert.ok(
                    Math.abs((presetStore.fields.Lz.siValue.value ?? 0) - rm.Nz * rm.dz) < 1e-18,
                    `Expected Lz synced to recommendedMesh on ${preset.id}`,
                );

                // Confirm zero DMI, zero alpha (1D statics), or magnitude sign if unmeasured so we can audit the preset's mesh health
                if (preset.params.D === null) {
                    presetStore.confirmAssumptions({ assumeZeroDmi: true });
                } else if (preset.params.D_sign_convention === 'magnitude-only') {
                    presetStore.confirmAssumptions({ magnitudeSign: 1 });
                }
                if (preset.params.alpha === null) {
                    presetStore.confirmAssumptions({ assumeZeroAlpha: true });
                }

                const mh = presetStore.meshHealth.value;
                assert.ok(mh !== null, `Expected valid meshHealth on ${preset.id}`);
                const expectedGrade =
                    preset.id === 'fe3gate2-300k-huang-2026-synapse-sim' ? 'warn' : 'pass';
                assert.equal(
                    mh.activeGrade,
                    expectedGrade,
                    `Expected recommendedMesh activeGrade === '${expectedGrade}' on ${preset.id}, got ${mh.activeGrade}`,
                );
                assert.equal(
                    mh.raw.cufft.allSmooth,
                    true,
                    `Expected 7-smooth cuFFT grid on ${preset.id}`,
                );

                // For the 6 presets with complete {M_s, A_ex, K_u1, D, alpha}, verify exported .mx3 passes static audit with 0 errors
                if (preset.params.D !== null && preset.params.alpha !== null) {
                    if (preset.params.g_factor === null) {
                        presetStore.confirmAssumptions({ fallbackGammaMode: 'mumax3' });
                    }
                    const mx3Out = await presetStore.exportMx3ScriptAsync();
                    assert.ok(mx3Out && mx3Out.valid, `Expected valid .mx3 export on ${preset.id}`);
                    const audit = await analyzeMx3ScriptAsync(mx3Out.script);
                    assert.equal(
                        audit.counts.error,
                        0,
                        `Expected 0 MuMax3 audit errors on complete preset ${preset.id}, got: ${JSON.stringify(audit.diagnostics)}`,
                    );
                    mx3VerifiedCompleteCount += 1;
                }
            } else {
                partialNoMeshCount += 1;
                // Partial preset without recommendedMesh must reset to clean 1 nm 2D baseline (never keep stale 12 nm!)
                assert.equal(presetStore.fields.Nz.siValue.value, 1);
                assert.ok(Math.abs((presetStore.fields.dx.siValue.value ?? 0) - 1e-9) < 1e-18);
                if (
                    preset.params.thickness_m !== null &&
                    Number.isFinite(preset.params.thickness_m) &&
                    preset.params.thickness_m > 0
                ) {
                    assert.ok(
                        Math.abs(
                            (presetStore.fields.dz.siValue.value ?? 0) - preset.params.thickness_m,
                        ) < 1e-18,
                        `Expected dz synced to thickness_m on ${preset.id}`,
                    );
                }
            }
        }
        assert.equal(recommendedCount, 12);
        assert.equal(partialNoMeshCount, 21);
        assert.equal(mx3VerifiedCompleteCount, 6);

        // Verify { applyRecommendedMesh: false } preserves custom user mesh on clean load
        presetStore.fields.dx.setSiValue(1.25e-9);
        presetStore.fields.Nx.setSiValue(128);
        await presetStore.applyMaterialsPresetCleanAsync('pt-co-300k-sampaio-2013', {
            applyRecommendedMesh: false,
        });
        assert.equal(presetStore.fields.Nx.siValue.value, 128);
        assert.ok(Math.abs((presetStore.fields.dx.siValue.value ?? 0) - 1.25e-9) < 1e-18);
        presetStore.dispose();

        // 3. SQUID-to-M_s applied display formatting: clean 5 sig figs in UI while keeping exact float64 SI in store
        const squidConv = await convertExperimentalMagnetizationAsync({
            mode: 'unit-cell',
            formula: 'Fe3GaTe2',
            n_mag: 3,
            Z_fu: 2,
            V_uc_A3: 238.5,
            mu_atom_bohr: 1.68,
        });
        assert.equal(squidConv.valid, true);
        const exactSquidMs = squidConv.M_s_A_m.value!;
        assert.ok(Number.isFinite(exactSquidMs) && exactSquidMs > 3.9e5);

        const sqStore = createCalculatorStoreCore();
        sqStore.fields.M_s.setSiValue(exactSquidMs, { displaySignificantDigits: 5 });
        assert.equal(
            sqStore.fields.M_s.siValue.value,
            exactSquidMs,
            'Exact IEEE-754 float64 SI value must remain unrounded in store',
        );
        assert.equal(
            sqStore.fields.M_s.displayText.value,
            '391.96',
            'Engineering kA/m input text must format cleanly to 5 sig figs without trailing decimal noise',
        );
        // Focus + blur without editing must NOT round away exact SI value
        sqStore.fields.M_s.onFocus();
        sqStore.fields.M_s.onBlur();
        assert.equal(sqStore.fields.M_s.siValue.value, exactSquidMs);
        assert.equal(sqStore.fields.M_s.displayText.value, '391.96');

        // Switching Eng <-> SI units preserves exact SI value and clean 5-sig-fig display
        sqStore.setUnitSystem('si');
        assert.equal(sqStore.fields.M_s.siValue.value, exactSquidMs);
        assert.equal(sqStore.fields.M_s.displayText.value, '3.9196e5');
        sqStore.setUnitSystem('engineering');
        assert.equal(sqStore.fields.M_s.siValue.value, exactSquidMs);
        assert.equal(sqStore.fields.M_s.displayText.value, '391.96');

        // Manual user input clears displaySignificantDigits cap
        sqStore.fields.M_s.onInput('412.34567');
        assert.equal(sqStore.fields.M_s.displayText.value, '412.34567');

        // Guided 7-smooth mesh auto-fit display formatting: 5 sig figs in UI, exact float64 SI in store
        const exactGuidedDx = 1536e-9 / 1176;
        sqStore.applyGuidedMeshValues(
            {
                Nx: 1176,
                Ny: 256,
                Nz: 1,
                dx: exactGuidedDx,
                dy: 1.0e-9,
                dz: 0.4e-9,
            },
            { displaySignificantDigits: 5 },
        );
        assert.equal(sqStore.fields.dx.siValue.value, exactGuidedDx);
        assert.equal(sqStore.fields.dx.displayText.value, '1.3061');
        assert.ok(Math.abs((sqStore.fields.Lx.siValue.value ?? 0) - 1536e-9) < 1e-21);
        sqStore.dispose();

        // 4. All 159 (i) cards (78 derived + 81 Core/Lab inputs) & zero raw ASCII math leaks across cards + UI views
        const { createServer: createViteServer } = await import('vite');
        const viteSsr = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false, watch: null },
            ssr: {
                noExternal: [
                    'preact',
                    'preact-render-to-string',
                    '@preact/signals',
                    '@preact/signals-core',
                ],
            },
            appType: 'custom',
        });
        try {
            const { h } = await viteSsr.ssrLoadModule('preact');
            const { render: renderToString } = await viteSsr.ssrLoadModule(
                'preact-render-to-string',
            );
            const tokensMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/MathTokens.tsx',
            );
            const semMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/MathSemantics.tsx',
            );
            const coreViewMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/CoreDesignView.tsx',
            );
            const coreAdvMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/CoreAdvancedDrawers.tsx',
            );
            const plotsMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/LabPlotsSolvers.tsx',
            );
            const topoMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/SubLabTopology2D.tsx',
            );
            const dynMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/LabDynamicsSpintronics.tsx',
            );
            const paramConvMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/LabParamConverters.tsx',
            );
            const mx3ThermMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/LabMx3Thermal.tsx',
            );
            const ovfMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/SubLabOvfPost.tsx',
            );
            const expMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/LabExportsCompare.tsx',
            );
            const storeSsrMod = await viteSsr.ssrLoadModule(
                '/src/utils/calculator/storeCore.ts',
            );

            const dict = semMod.DERIVED_QUANTITY_INFO as Record<
                string,
                {
                    equation: () => unknown;
                    meaning: { en: string; zh: string };
                    convention: { en: string; zh: string };
                }
            >;
            const fieldMap = tokensMod.FIELD_KEY_TO_INFO_ID as Record<string, string>;
            const dictKeys = Object.keys(dict);
            assert.equal(
                dictKeys.length,
                196,
                `Expected 196 unified (i) parameter & chart reading-guide cards, got ${dictKeys.length}`,
            );

            // Every CalculatorFieldKey in FIELD_KEY_TO_INFO_ID must resolve to a valid 3-section (i) entry
            for (const fk of Object.keys(CALCULATOR_FIELD_SPECS)) {
                const mappedId = fieldMap[fk];
                assert.ok(mappedId, `Missing FIELD_KEY_TO_INFO_ID mapping for input field ${fk}`);
                assert.ok(dict[mappedId], `Missing DERIVED_QUANTITY_INFO entry for ${mappedId}`);
            }

            const stripCodePreAndTags = (rawHtml: string): string =>
                rawHtml
                    .replace(/<code[^>]*>[\s\S]*?<\/code>/g, ' ')
                    .replace(/<pre[^>]*>[\s\S]*?<\/pre>/g, ' ')
                    .replace(/<textarea[^>]*>[\s\S]*?<\/textarea>/g, ' ')
                    .replace(/<[^>]+>/g, ' ');

            const rawUnderscoreTokenRe = /[A-Za-z\u0370-\u03ff]+_[A-Za-z0-9]+/g;

            for (const [key, entry] of Object.entries(dict)) {
                assert.ok(entry.equation() !== null, `Null equation VNode on ${key}`);
                assert.ok(entry.meaning.en.length > 8, `Short EN meaning on ${key}`);
                assert.ok(/[\u4e00-\u9fff]/.test(entry.meaning.zh), `Missing ZH meaning on ${key}`);
                assert.ok(entry.convention.en.length > 8, `Short EN convention on ${key}`);
                assert.ok(
                    /[\u4e00-\u9fff]/.test(entry.convention.zh),
                    `Missing ZH convention on ${key}`,
                );
                assert.equal(entry.meaning.en.includes('\u2014'), false);
                assert.equal(entry.meaning.zh.includes('\u2014'), false);
                assert.equal(entry.convention.en.includes('\u2014'), false);
                assert.equal(entry.convention.zh.includes('\u2014'), false);

                // Full SSR render check on every DerivedEquationCard: 0 raw underscore variables outside <code>!
                const cardHtml = renderToString(
                    h(semMod.DerivedEquationCard, {
                        infoId: key,
                        statusDetail: null,
                        onClose: () => {},
                    }),
                ) as string;
                const leakedInCard = stripCodePreAndTags(cardHtml).match(rawUnderscoreTokenRe) ?? [];
                assert.deepEqual(
                    leakedInCard,
                    [],
                    `Leaked raw ASCII underscore token(s) in rendered DerivedEquationCard('${key}'): ${leakedInCard.join(', ')}`,
                );
                const strippedCardText = stripCodePreAndTags(cardHtml);
                const rawLatexTokens =
                    strippedCardText.match(
                        /\\[A-Za-z]+|\b(?:equiv|cdot|leq|geq|propto|infty|approx|pm)\b/g,
                    ) ?? [];
                assert.deepEqual(
                    rawLatexTokens,
                    [],
                    `Leaked raw LaTeX/ASCII math operator(s) in rendered DerivedEquationCard('${key}'): ${rawLatexTokens.join(', ')}`,
                );
            }

            // Full SSR audit of Core & Specialized Lab views for complete input (i) triggers and 0 raw ASCII math leaks
            const ssrStore = storeSsrMod.createCalculatorStoreCore();
            await ssrStore.commitTier2TopologyAsync();

            const viewHtmlMap: Record<string, string> = {
                coreBasic: renderToString(
                    h(coreViewMod.CoreDesignView, {
                        store: ssrStore,
                        disclosureMode: 'basic',
                        onSelectTab: () => {},
                    }),
                ),
                coreAdvLeft: renderToString(
                    h(coreAdvMod.CoreAdvancedDrawers, {
                        side: 'left',
                        store: ssrStore,
                        effectiveDmiChannel: 'interfacial',
                        onSelectDmiChannel: () => {},
                        showDelta: false,
                        onSelectTab: () => {},
                        forceOpenPhysicsSeq: 1,
                    }),
                ),
                plots1dAdv: renderToString(
                    h(plotsMod.LabPlotsSolvers, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        committedAstroidPlot: null,
                        onCommitAstroidPlot: () => {},
                        activeSubTab: 'plots-1d',
                    }),
                ),
                skyrmionAdv: renderToString(
                    h(plotsMod.LabPlotsSolvers, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        committedAstroidPlot: null,
                        onCommitAstroidPlot: () => {},
                        activeSubTab: 'skyrmion-solver',
                    }),
                ),
                topology2dAdv: renderToString(
                    h(topoMod.SubLabTopology2D, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                    }),
                ),
                fmrAdv: renderToString(
                    h(dynMod.LabDynamicsSpintronics, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        activeSubTab: 'fmr-dynamics',
                    }),
                ),
                spintronicsAdv: renderToString(
                    h(dynMod.LabDynamicsSpintronics, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        activeSubTab: 'spintronics',
                    }),
                ),
                thermalAdv: renderToString(
                    h(mx3ThermMod.LabMx3Thermal, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        importedMx3State: null,
                        activeSubTab: 'thermal',
                    }),
                ),
                multiscaleAdv: renderToString(
                    h(paramConvMod.LabParamConverters, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        activeSubTab: 'multiscale',
                    }),
                ),
                mx3AuditAdv: renderToString(
                    h(mx3ThermMod.LabMx3Thermal, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        importedMx3State: null,
                        activeSubTab: 'mx3-audit',
                    }),
                ),
                ovfPostAdv: renderToString(
                    h(ovfMod.SubLabOvfPost, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                    }),
                ),
                squidAdv: renderToString(
                    h(paramConvMod.LabParamConverters, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        activeSubTab: 'squid-converter',
                    }),
                ),
                exportsAdv: renderToString(
                    h(expMod.LabExportsCompare, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        committedAstroidPlot: null,
                        activeSubTab: 'exports',
                    }),
                ),
                abCompareAdv: renderToString(
                    h(expMod.LabExportsCompare, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        committedAstroidPlot: null,
                        activeSubTab: 'ab-compare',
                    }),
                ),
            };

            // Also verify Permalloy K_eff <= 0 invalidity pills + multi-hop carried-over banner
            await ssrStore.applyMaterialsPresetCleanAsync('permalloy-300k-mumag-sp4');
            viewHtmlMap.corePermalloy = renderToString(
                h(coreViewMod.CoreDesignView, {
                    store: ssrStore,
                    disclosureMode: 'basic',
                    onSelectTab: () => {},
                }),
            );
            await ssrStore.applyMaterialsPresetAsync('pt-co-300k-belmeguenai-2015-0p6nm');
            viewHtmlMap.coreMultiHop = renderToString(
                h(coreViewMod.CoreDesignView, {
                    store: ssrStore,
                    disclosureMode: 'basic',
                    onSelectTab: () => {},
                }),
            );
            ssrStore.dispose();

            const combinedViewsHtml = Object.values(viewHtmlMap).join('\n');
            for (const expectedTrigger of [
                'in_demag_mode',
                'in_dmi_convention',
                'in_dmi_symmetry',
                'in_gamma_mode',
                'in_polarity',
                'in_helicity_mode',
                'in_winding_order',
                'in_ltem_tilt',
                'in_fmr_geom',
                'in_n_surf',
                'in_lattice_geom',
                'in_atom_conv',
                'in_D_ind',
                'in_topo_state',
                'in_torque_sot',
                'in_torque_mtj',
                'in_torque_zl',
                'in_torque_ot',
                'in_sq_source',
            ]) {
                assert.ok(
                    combinedViewsHtml.includes(`data-info-trigger="${expectedTrigger}"`),
                    `Expected input (i) trigger data-info-trigger="${expectedTrigger}" to render in UI`,
                );
            }

            for (const [viewName, htmlStr] of Object.entries(viewHtmlMap)) {
                const leakedTokens = stripCodePreAndTags(htmlStr).match(rawUnderscoreTokenRe) ?? [];
                assert.deepEqual(
                    leakedTokens,
                    [],
                    `Leaked raw ASCII underscore token(s) in rendered view '${viewName}': ${leakedTokens.join(', ')}`,
                );
            }

            // Verify renderRichPhysicsProse converts inline ASCII math tokens into MathSym VNodes
            // and literal MuMax3 tokens into <code> VNodes with zero raw l_ex string leaves!
            const collectTextAndTags = (
                node: unknown,
                plainTexts: string[],
                mathSymbols: string[],
                codeTexts: string[],
            ): void => {
                if (node === null || node === undefined || typeof node === 'boolean') return;
                if (typeof node === 'string') {
                    plainTexts.push(node);
                    return;
                }
                if (Array.isArray(node)) {
                    for (const child of node) {
                        collectTextAndTags(child, plainTexts, mathSymbols, codeTexts);
                    }
                    return;
                }
                if (typeof node === 'object') {
                    const vnode = node as {
                        type?: unknown;
                        props?: { symbol?: string; children?: unknown };
                    };
                    if (
                        vnode.type === tokensMod.MathSym &&
                        typeof vnode.props?.symbol === 'string'
                    ) {
                        mathSymbols.push(vnode.props.symbol);
                        return;
                    }
                    if (vnode.type === 'code') {
                        if (typeof vnode.props?.children === 'string') {
                            codeTexts.push(vnode.props.children);
                        }
                        return;
                    }
                    if (vnode.props && 'children' in vnode.props) {
                        collectTextAndTags(
                            vnode.props.children,
                            plainTexts,
                            mathSymbols,
                            codeTexts,
                        );
                    }
                }
            };

            const sampleNodes = semMod.renderRichPhysicsProse(
                'Keep dx <= 0.5 l_ex and check Delta_eff, K_eff, Msat, and SetSolver(2).',
            );
            const plainLeaves: string[] = [];
            const mathSyms: string[] = [];
            const codes: string[] = [];
            collectTextAndTags(sampleNodes, plainLeaves, mathSyms, codes);

            assert.ok(mathSyms.includes('dx'));
            assert.ok(mathSyms.includes('l_ex'));
            assert.ok(mathSyms.includes('Delta_eff'));
            assert.ok(mathSyms.includes('K_eff'));
            assert.ok(codes.includes('Msat'));
            assert.ok(codes.includes('SetSolver(2)'));
            for (const leaf of plainLeaves) {
                assert.equal(
                    /\bl_ex\b|\bDelta_eff\b|\bK_eff\b/.test(leaf),
                    false,
                    `Raw ASCII math variable leaked into plain text leaf: '${leaf}'`,
                );
            }
        } finally {
            await viteSsr.close();
        }

        // 5. Verify CalcFinalApp initial synchronous JS closure excludes lazy MathSemantics, chartsSvg, exporters, canvas2d, and CoreAdvancedDrawers
        const { build: viteBuild } = await import('vite');
        const finalDir = path.join(REPO_ROOT, 'src', 'components', 'calculator', 'final');
        const buildRes = await viteBuild({
            root: REPO_ROOT,
            logLevel: 'silent',
            worker: { format: 'es' },
            build: {
                write: false,
                minify: false,
                target: 'es2022',
                rollupOptions: {
                    input: path.join(finalDir, 'CalcFinalApp.tsx'),
                    preserveEntrySignatures: 'exports-only',
                },
            },
        });
        const outputs = Array.isArray(buildRes) ? buildRes : [buildRes];
        const chunkMap = new Map(
            outputs
                .flatMap((o) => ('output' in o ? o.output : []))
                .filter(
                    (item): item is Extract<typeof item, { type: 'chunk' }> =>
                        item.type === 'chunk',
                )
                .map((c) => [c.fileName, c]),
        );
        const entry = [...chunkMap.values()].find((c) => c.isEntry);
        assert.ok(entry);

        const syncVisited = new Set<string>();
        const walkSync = (fileName: string): void => {
            if (syncVisited.has(fileName)) return;
            syncVisited.add(fileName);
            const ch = chunkMap.get(fileName);
            if (!ch) return;
            for (const imp of ch.imports) {
                walkSync(imp);
            }
        };
        walkSync(entry.fileName);

        const syncRenderedModules: string[] = [];
        for (const fn of syncVisited) {
            const ch = chunkMap.get(fn);
            if (!ch) continue;
            for (const [modId, modInfo] of Object.entries(ch.modules)) {
                if (modInfo.renderedLength > 0) {
                    syncRenderedModules.push(modId.replace(/\\/g, '/'));
                }
            }
        }

        assert.equal(
            syncRenderedModules.some((m) => m.endsWith('final/MathSemantics.tsx')),
            false,
            `Synchronous CalcFinalApp closure must NOT bundle MathSemantics.tsx (${syncRenderedModules.join(', ')})`,
        );
        assert.equal(
            syncRenderedModules.some((m) => m.endsWith('calculator/exporters.ts')),
            false,
            `Synchronous CalcFinalApp closure must NOT bundle exporters.ts (${syncRenderedModules.join(', ')})`,
        );
        assert.equal(
            syncRenderedModules.some((m) => m.endsWith('calculator/chartsSvg.ts')),
            false,
            `Synchronous CalcFinalApp closure must NOT bundle chartsSvg.ts (${syncRenderedModules.join(', ')})`,
        );
        assert.equal(
            syncRenderedModules.some((m) => m.endsWith('calculator/canvas2d.ts')),
            false,
            `Synchronous CalcFinalApp closure must NOT bundle canvas2d.ts (${syncRenderedModules.join(', ')})`,
        );
        assert.equal(
            syncRenderedModules.some((m) => m.endsWith('final/CoreAdvancedDrawers.tsx')),
            false,
            `Synchronous CalcFinalApp closure must NOT bundle CoreAdvancedDrawers.tsx (${syncRenderedModules.join(', ')})`,
        );
        assert.equal(
            syncRenderedModules.some((m) => m.endsWith('calculator/ovfPost.ts')),
            false,
            `Synchronous CalcFinalApp closure must NOT bundle ovfPost.ts (${syncRenderedModules.join(', ')})`,
        );
        assert.equal(
            syncRenderedModules.some((m) => m.endsWith('final/SubLabOvfPost.tsx')),
            false,
            `Synchronous CalcFinalApp closure must NOT bundle SubLabOvfPost.tsx (${syncRenderedModules.join(', ')})`,
        );
    });

    it('verifies Stage 4-R3 uniform SI scientific notation, Safari deferred-blit per-canvas scratch isolation, reserved HPC hooks, and 5-tab UI hygiene', async () => {
        // 1. Uniform SI scientific notation across formatSiScientificNumber, SI previews, SI inputs, and SI readouts
        assert.equal(formatSiScientificNumber(0, 5), '0');
        assert.equal(formatSiScientificNumber(-0, 5), '0');
        assert.equal(formatSiScientificNumber(211366.353734, 5), '2.1137e5');
        assert.equal(formatSiScientificNumber(5.04804349433e-9, 5), '5.048e-9');
        assert.equal(formatSiScientificNumber(0.728820263418, 5), '7.2882e-1');
        assert.equal(formatSiScientificNumber(3.784912, 5), '3.7849');
        assert.equal(formatSiScientificNumber(1.05734, 5), '1.0573');
        assert.equal(formatSiScientificNumber(2.02981, 5), '2.0298');
        assert.equal(formatSiScientificNumber(580000, 12), '5.8e5');
        assert.equal(formatSiScientificNumber(-0.003, 12), '-3e-3');

        // Small-exponent SI previews (`0.25 T`) use scientific notation while exponent-0 (`1.5 T`) renders cleanly without `e0` / `10^0`
        const pDeci = buildStructuredSiPreview(0.25, 'T');
        assert.ok(pDeci !== null);
        assert.equal(pDeci.useScientific, true);
        assert.equal(pDeci.copyText, '2.5e-1');
        assert.equal(pDeci.plainText, '= 2.5 x 10^-1 T');

        const pUnitExp = buildStructuredSiPreview(1.5, 'T');
        assert.ok(pUnitExp !== null);
        assert.equal(pUnitExp.useScientific, false);
        assert.equal(pUnitExp.copyText, '1.5');
        assert.equal(pUnitExp.plainText, '= 1.5 T');

        const pZero = buildStructuredSiPreview(0, 'T');
        assert.ok(pZero !== null);
        assert.equal(pZero.useScientific, false);
        assert.equal(pZero.copyText, '0');
        assert.equal(pZero.plainText, '= 0 T');

        // Store SI mode formats non-zero non-integer inputs in scientific notation while keeping integers & 0 clean
        // and preserving exact IEEE-754 float64 values across round-trips
        const siStore = createCalculatorStoreCore();
        const exactMs = siStore.fields.M_s.siValue.value!;
        const exactKu = siStore.fields.K_u1.siValue.value!;
        const exactD = siStore.fields.D_ind.siValue.value!;
        siStore.setUnitSystem('si');
        assert.equal(siStore.fields.M_s.displayText.value, '5.8e5');
        assert.equal(siStore.fields.A_ex.displayText.value, '1.5e-11');
        assert.equal(siStore.fields.K_u1.displayText.value, '8e5');
        assert.equal(siStore.fields.D_ind.displayText.value, '4e-3');
        assert.equal(siStore.fields.Nx.displayText.value, '256');
        assert.equal(siStore.fields.PBC_x.displayText.value, '0');
        assert.equal(siStore.fields.B_z.displayText.value, '0');
        assert.equal(siStore.fields.M_s.siValue.value, exactMs);
        assert.equal(siStore.fields.K_u1.siValue.value, exactKu);
        assert.equal(siStore.fields.D_ind.siValue.value, exactD);

        const { FINAL_TABS, formatQuantityForDisplay, recommendLabsForMx3Report } = await import(
            '../../../components/calculator/final/finalTypes.ts'
        );
        const st = siStore.coreStatics.value!;
        for (const q of [st.K_d, st.K_eff, st.Q, st.l_ex, st.Delta_eff, st.kappa, st.B_s, st.B_Keff]) {
            const disp = formatQuantityForDisplay(q, { siUnit: 'J/m^3', unitSystem: 'si' });
            if (disp.status === 'ok' && q.value !== 0) {
                assert.equal(
                    /e[+-]?0$/i.test(disp.valueText),
                    false,
                    `SI readout '${disp.valueText}' must NOT contain e0 suffix`,
                );
                assert.match(
                    disp.valueText,
                    /^-?\d+(?:\.\d+)?(?:e[+-]?[1-9]\d*)?$/,
                    `Expected SI readout '${disp.valueText}' to use clean e0-free SI formatting`,
                );
                assert.equal(
                    /e[+-]?0$/i.test(disp.siPreviewText ?? ''),
                    false,
                    `siPreviewText '${String(disp.siPreviewText)}' must NOT contain e0 suffix`,
                );
                assert.equal(
                    /e[+-]?0$/i.test(disp.siCopyText ?? ''),
                    false,
                    `siCopyText '${String(disp.siCopyText)}' must NOT contain e0 suffix`,
                );
            }
        }
        siStore.dispose();

        // 2. Safari / WebKit deferred-DisplayList regression test:
        //    Simulate WebKit's GPUProcess deferred `ctx.drawImage(scratchSurface, ...)` which reads
        //    `scratchSurface`'s pixel buffer AFTER both `paintSpinTextureCanvas(spinCanvas)` and
        //    `paintFresnelLtemCanvas(ltemCanvas)` return synchronously.
        const neel32 = await analyzeInteractiveTopologyAsync({
            ansatz: {
                polarity: -1,
                vorticity: 1,
                helicityRad: 0,
                characteristicRadius: 16e-9,
            },
            grid: { Nx: 32, Ny: 32, Lx: 100e-9, Ly: 100e-9 },
        });
        assert.ok(neel32.sampledGrid !== null);

        interface MockDomScratch extends OffscreenBlitSurfaceLike {
            latestPixels: Uint8ClampedArray | null;
        }
        const mockWebKitDoc = {
            createElement(tag: string): MockDomScratch | null {
                if (tag !== 'canvas') return null;
                const surf: MockDomScratch = {
                    width: 0,
                    height: 0,
                    latestPixels: null,
                    getContext(_id: '2d') {
                        return {
                            createImageData: (w: number, h: number): ImageDataLike => ({
                                width: w,
                                height: h,
                                data: new Uint8ClampedArray(4 * w * h),
                            }),
                            putImageData(img: ImageDataLike) {
                                // Mutates this surface's backing store in place
                                surf.latestPixels = new Uint8ClampedArray(img.data);
                            },
                        };
                    },
                };
                return surf;
            },
        };

        const deferredReplayQueue: Array<{
            target: 'spin' | 'ltem';
            source: MockDomScratch;
        }> = [];
        const makeDeferredCanvas = (target: 'spin' | 'ltem'): CanvasElementLike => {
            const ctx: Canvas2DContextLike = {
                fillStyle: '',
                strokeStyle: '',
                lineWidth: 1,
                lineCap: 'butt',
                lineJoin: 'miter',
                imageSmoothingEnabled: true,
                setTransform() {},
                clearRect() {},
                fillRect() {},
                drawImage(img) {
                    deferredReplayQueue.push({
                        target,
                        source: img as unknown as MockDomScratch,
                    });
                },
                beginPath() {},
                moveTo() {},
                lineTo() {},
                stroke() {},
            };
            return {
                width: 0,
                height: 0,
                style: {},
                getContext: () => ctx,
            };
        };

        const spinTarget = makeDeferredCanvas('spin');
        const ltemTarget = makeDeferredCanvas('ltem');
        const gObj = globalThis as Record<string, unknown>;
        const prevDoc = gObj.document;
        gObj.document = mockWebKitDoc;
        try {
            paintSpinTextureCanvas(spinTarget, neel32.sampledGrid, {
                cssWidth: 256,
                cssHeight: 256,
                devicePixelRatio: 2,
                showQuiver: true,
            });
            paintFresnelLtemCanvas(ltemTarget, neel32.sampledGrid, {
                cssWidth: 256,
                cssHeight: 256,
                devicePixelRatio: 2,
                tiltDeg: 0,
            });

            assert.equal(deferredReplayQueue.length, 2);
            const spinQueued = deferredReplayQueue[0]!;
            const ltemQueued = deferredReplayQueue[1]!;
            assert.notStrictEqual(
                spinQueued.source,
                ltemQueued.source,
                'Spin and L-TEM canvases must NEVER share a mutable scratch surface',
            );

            // Replay WebKit DisplayList AFTER both calls finished:
            // spinPixels must be genuinely chromatic HSV, while 0-deg Neel ltemPixels are uniform grayscale
            const spinPixels = spinQueued.source.latestPixels!;
            const ltemPixels = ltemQueued.source.latestPixels!;
            let maxSpinChroma = 0;
            let maxLtemChroma = 0;
            for (let p = 0; p < spinPixels.length; p += 4) {
                const sr = spinPixels[p]!;
                const sg = spinPixels[p + 1]!;
                const sb = spinPixels[p + 2]!;
                maxSpinChroma = Math.max(
                    maxSpinChroma,
                    Math.abs(sr - sg),
                    Math.abs(sg - sb),
                    Math.abs(sr - sb),
                );
                const lr = ltemPixels[p]!;
                const lg = ltemPixels[p + 1]!;
                const lb = ltemPixels[p + 2]!;
                maxLtemChroma = Math.max(
                    maxLtemChroma,
                    Math.abs(lr - lg),
                    Math.abs(lg - lb),
                    Math.abs(lr - lb),
                );
            }
            assert.ok(
                maxSpinChroma >= 180,
                `Expected chromatic HSV spin pixels after deferred replay (>= 180), got ${maxSpinChroma}`,
            );
            assert.equal(maxLtemChroma, 0, 'Expected grayscale Fresnel L-TEM pixels');
        } finally {
            if (prevDoc === undefined) delete gObj.document;
            else gObj.document = prevDoc;
        }

        // 3. Reserved Section 3.1 HPC/VRAM extension contract (`SMALL_N = 5` Z-padding & provider hook)
        assert.equal(getRegisteredHpcEstimatorProvider(), null);
        const pad2d = computeMuMax3DemagFftPadding([256, 256, 1], [0, 0, 0]);
        assert.deepEqual(pad2d?.paddedFftGrid, [512, 512, 1]);
        assert.equal(pad2d?.worstRadixTier, 'power-of-two');

        const padSmallZ = computeMuMax3DemagFftPadding([128, 128, 4], [0, 0, 0]);
        assert.deepEqual(padSmallZ?.paddedFftGrid, [256, 256, 7]); // 2*4 - 1 = 7 (`SMALL_N = 5`)
        assert.equal(padSmallZ?.worstRadixTier, 'radix-2-3-5-7');

        const padLargeZ = computeMuMax3DemagFftPadding([128, 128, 8], [2, 2, 0]);
        assert.deepEqual(padLargeZ?.paddedFftGrid, [128, 128, 16]); // PBC on X,Y unpadded; Nz=8 > 5 -> 2*8 = 16
        assert.equal(padLargeZ?.worstRadixTier, 'power-of-two');

        const padBluestein = computeMuMax3DemagFftPadding([137, 64, 1], [0, 0, 0]);
        assert.equal(padBluestein?.worstRadixTier, 'bluestein-prime-gt-7');
        assert.equal(computeMuMax3DemagFftPadding([0, 64, 1]), null);

        const dummyProvider = {
            providerId: 'test-null-calibrated',
            providerVersion: '1.0.0',
            listSupportedProfiles: () => [],
            estimateWorkload: () => null,
        };
        registerHpcEstimatorProvider(dummyProvider);
        assert.strictEqual(getRegisteredHpcEstimatorProvider(), dummyProvider);
        registerHpcEstimatorProvider(null);
        assert.equal(getRegisteredHpcEstimatorProvider(), null);

        // 4. Reorganized 5-tab workspace ordering (`param-converters` FIRST), `.mx3` deep-link targets,
        //    SSR check on new LabParamConverters + LabMx3Thermal + FinalToolbarHeader, and directional/jargon sweep
        assert.deepEqual(
            FINAL_TABS.map((t) => t.id),
            [
                'core-design',
                'param-converters',
                'plots-solvers',
                'dynamics-spintronics',
                'mx3-thermal',
                'exports-compare',
            ],
        );

        const thermalAuditRep = await analyzeMx3ScriptAsync(
            'SetGridsize(137, 128, 1)\nSetCellsize(2e-9, 2e-9, 1e-9)\nMsat = 800e3\nAex = 13e-12\nTemp = 300',
        );
        const recs = recommendLabsForMx3Report(thermalAuditRep);
        assert.equal(
            recs.find((r) => r.id === 'rec-thermal')?.tabId,
            'mx3-thermal',
        );
        assert.equal(
            recs.find((r) => r.id === 'rec-mx3-audit')?.tabId,
            'mx3-thermal',
        );

        const { createServer: createViteServer } = await import('vite');
        const viteSsr = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false, watch: null },
            ssr: {
                noExternal: [
                    'preact',
                    'preact-render-to-string',
                    '@preact/signals',
                    '@preact/signals-core',
                ],
            },
            appType: 'custom',
        });
        try {
            const { h } = await viteSsr.ssrLoadModule('preact');
            const { render: renderToString } = await viteSsr.ssrLoadModule(
                'preact-render-to-string',
            );
            const toolbarMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/FinalToolbarHeader.tsx',
            );
            const coreMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/CoreDesignView.tsx',
            );
            const paramConvMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/LabParamConverters.tsx',
            );
            const mx3ThermMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/LabMx3Thermal.tsx',
            );
            const plotsMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/LabPlotsSolvers.tsx',
            );
            const storeMod = await viteSsr.ssrLoadModule('/src/utils/calculator/storeCore.ts');

            const ssrStore = storeMod.createCalculatorStoreCore();
            const toolbarHtml = renderToString(
                h(toolbarMod.FinalToolbarHeader, {
                    store: ssrStore,
                    activeTab: 'core-design',
                    onSelectTab: () => {},
                    disclosureMode: 'basic',
                    onChangeDisclosureMode: () => {},
                    onOpenMaterialsModal: () => {},
                    onImportMx3File: () => {},
                    mx3ImportState: null,
                    onDismissMx3Import: () => {},
                    onJumpToMx3AuditLab: () => {},
                }),
            ) as string;
            assert.ok(toolbarHtml.includes('Click or Drop .mx3'));
            assert.ok(toolbarHtml.includes('单击或拖入导入 .mx3'));
            assert.ok(toolbarHtml.includes('Basic Mode'));
            assert.ok(toolbarHtml.includes('Advanced Mode'));
            assert.ok(toolbarHtml.includes('常用模式'));
            assert.ok(toolbarHtml.includes('高级模式'));

            const coreHtml = renderToString(
                h(coreMod.CoreDesignView, {
                    store: ssrStore,
                    disclosureMode: 'basic',
                    onSelectTab: () => {},
                }),
            ) as string;
            for (const sc of ['M_s', 'A_ex', 'K_u1', 'D']) {
                assert.ok(
                    coreHtml.includes(`data-convert-shortcut="${sc}"`),
                    `Missing Core Convert shortcut for ${sc}`,
                );
            }

            const squidHtml = renderToString(
                h(paramConvMod.LabParamConverters, {
                    store: ssrStore,
                    disclosureMode: 'basic',
                    activeSubTab: 'squid-converter',
                    onReturnToCore: () => {},
                }),
            ) as string;
            assert.ok(squidHtml.includes('data-ms-crosslink="to-lattice"'));

            const latticeHtml = renderToString(
                h(paramConvMod.LabParamConverters, {
                    store: ssrStore,
                    disclosureMode: 'basic',
                    activeSubTab: 'multiscale',
                    onReturnToCore: () => {},
                }),
            ) as string;
            assert.ok(latticeHtml.includes('data-ms-crosslink="to-squid"'));

            const mx3AuditHtml = renderToString(
                h(mx3ThermMod.LabMx3Thermal, {
                    store: ssrStore,
                    disclosureMode: 'advanced',
                    importedMx3State: null,
                    activeSubTab: 'mx3-audit',
                }),
            ) as string;
            const thermalHtml = renderToString(
                h(mx3ThermMod.LabMx3Thermal, {
                    store: ssrStore,
                    disclosureMode: 'advanced',
                    importedMx3State: null,
                    activeSubTab: 'thermal',
                }),
            ) as string;
            const skyrmionHtml = renderToString(
                h(plotsMod.LabPlotsSolvers, {
                    store: ssrStore,
                    disclosureMode: 'advanced',
                    committedAstroidPlot: null,
                    onCommitAstroidPlot: () => {},
                    activeSubTab: 'skyrmion-solver',
                }),
            ) as string;
            assert.equal(/Web\s*Worker/i.test(skyrmionHtml), false, 'Leaked Web Worker jargon');

            // Verify SI-mode SSR rendering across Core l_min, Multiscale D_ind/D_bulk target toggle, and Thermal k_BT [J]
            ssrStore.setUnitSystem('si');
            const coreSiHtml = renderToString(
                h(coreMod.CoreDesignView, {
                    store: ssrStore,
                    disclosureMode: 'advanced',
                    onSelectTab: () => {},
                }),
            ) as string;
            assert.equal(
                /\(l_min\s*=\s*[\d.]+\s*nm\)/.test(coreSiHtml),
                false,
                'Core SI mode must not leak nm in l_min summary',
            );
            const latticeBulkHtml = renderToString(
                h(paramConvMod.LabParamConverters, {
                    store: ssrStore,
                    disclosureMode: 'basic',
                    activeSubTab: 'multiscale',
                    onReturnToCore: () => {},
                    focusRequest: { target: 'lattice-dbulk', seq: 1 },
                }),
            ) as string;
            assert.ok(latticeBulkHtml.includes('data-multiscale-dmi-target="D_bulk"'));

            const stripCodePreAndTags = (rawHtml: string): string =>
                rawHtml
                    .replace(/<code[^>]*>[\s\S]*?<\/code>/g, ' ')
                    .replace(/<pre[^>]*>[\s\S]*?<\/pre>/g, ' ')
                    .replace(/<textarea[^>]*>[\s\S]*?<\/textarea>/g, ' ')
                    .replace(/<[^>]+>/g, ' ');
            const rawUnderscoreTokenRe = /[A-Za-z\u0370-\u03ff]+_[A-Za-z0-9]+/g;

            for (const [name, htmlStr] of Object.entries({
                toolbarHtml,
                coreHtml,
                coreSiHtml,
                squidHtml,
                latticeHtml,
                latticeBulkHtml,
                mx3AuditHtml,
                thermalHtml,
                skyrmionHtml,
            })) {
                const leaked = stripCodePreAndTags(htmlStr).match(rawUnderscoreTokenRe) ?? [];
                assert.deepEqual(
                    leaked,
                    [],
                    `Leaked raw ASCII underscore token(s) in '${name}': ${leaked.join(', ')}`,
                );
                assert.equal(
                    /(按需代码块|递归下降|独立\s*Web\s*Worker|recursive-descent\s+AST|chunk\s+import)/i.test(
                        htmlStr,
                    ),
                    false,
                    `Leaked implementation jargon in '${name}'`,
                );
            }

            ssrStore.dispose();
        } finally {
            await viteSsr.close();
        }
    });

    it('verifies Stage 5 OVF 1.0/2.0/VTK/VTI round-trips, dual thesis_burd vs HSL colormaps, 3D phi_B azimuth permalink, Orbital Torque async bridge, and Apple-style A/B baseline deltas', async () => {
        // 1. Single-frame OVF size estimator
        const est = estimateSingleFrameOvfSizes(256, 256, 4);
        assert.equal(est.valid, true);
        assert.equal(est.totalCells, 262_144);
        assert.equal(est.ovf2BinaryBytes, 644 + 262_144 * 12);
        assert.ok(est.ovf2TextBytes > est.ovf2BinaryBytes * 2);
        assert.equal(formatByteCount(1024), '1.00 KB');
        assert.equal(estimateSingleFrameOvfSizes(0, 64, 1).valid, false);

        // 2. Client-side OVF 2.0 Binary 4 (<f4) <-> OVF 1.0 Binary 4 (>f4) <-> OVF 2.0 Text <-> VTK / VTI round-trips
        const ovfMod = await loadOvfPostModule();
        const demoBytes = ovfMod.generateSyntheticSkyrmionOvf2Binary({
            Nx: 48,
            Ny: 48,
            Nz: 2,
            helicityDeg: 0,
            polarity: -1,
        });
        const buf0 = demoBytes.buffer.slice(
            demoBytes.byteOffset,
            demoBytes.byteOffset + demoBytes.byteLength,
        ) as ArrayBuffer;
        const parsed0 = ovfMod.parseOvfBuffer(buf0, { fileName: 'demo.ovf' });
        assert.equal(parsed0.ok, true);
        if (!parsed0.ok) throw new Error('Failed to parse synthetic OVF2');
        assert.equal(parsed0.header.version, 2);
        assert.equal(parsed0.header.representation, 'ovf2-binary4');
        assert.equal(parsed0.header.endianness, 'little');
        assert.equal(parsed0.nonFiniteCount, 0);

        // Round-trip through OVF 1.0 Binary 4 (big-endian >f4)
        const ovf1Bytes = ovfMod.serializeOvf1Binary4(parsed0);
        const parsed1 = ovfMod.parseOvfBuffer(
            ovf1Bytes.buffer.slice(
                ovf1Bytes.byteOffset,
                ovf1Bytes.byteOffset + ovf1Bytes.byteLength,
            ) as ArrayBuffer,
            { fileName: 'demo_v1.ovf' },
        );
        assert.equal(parsed1.ok, true);
        if (!parsed1.ok) throw new Error('Failed to parse serialized OVF1');
        assert.equal(parsed1.header.version, 1);
        assert.equal(parsed1.header.endianness, 'big');
        assert.equal(parsed1.data.length, parsed0.data.length);
        for (let i = 0; i < parsed0.data.length; i += 37) {
            assert.ok(Math.abs(parsed1.data[i]! - parsed0.data[i]!) < 1e-6);
        }

        // Round-trip through OVF 2.0 Text (ASCII)
        const ovf2Text = ovfMod.serializeOvf2Text(parsed0);
        const enc = new TextEncoder();
        const textBytes = enc.encode(ovf2Text);
        const parsedText = ovfMod.parseOvfBuffer(
            textBytes.buffer.slice(
                textBytes.byteOffset,
                textBytes.byteOffset + textBytes.byteLength,
            ) as ArrayBuffer,
            { fileName: 'demo_text.ovf' },
        );
        assert.equal(parsedText.ok, true);
        if (!parsedText.ok) throw new Error('Failed to parse serialized OVF2 Text');
        assert.equal(parsedText.header.representation, 'ovf2-text');
        for (let i = 0; i < parsed0.data.length; i += 41) {
            assert.ok(Math.abs(parsedText.data[i]! - parsed0.data[i]!) < 1e-5);
        }

        // VTK & VTI structured exports
        const vtkStr = ovfMod.serializeVtkStructuredPoints(parsed0);
        assert.ok(vtkStr.includes('DATASET STRUCTURED_POINTS'));
        assert.ok(vtkStr.includes('DIMENSIONS 49 49 3'));
        assert.ok(vtkStr.includes('CELL_DATA 4608'));
        const vtiStr = ovfMod.serializeVtiImageDataXml(parsed0);
        assert.ok(vtiStr.includes('<VTKFile type="ImageData"'));
        assert.ok(vtiStr.includes('WholeExtent="0 48 0 48 0 2"'));

        // Statistics, 2D slice extraction, and Berg-Luscher Q_BL + outward Neel helicity
        const ovfStats = ovfMod.computeOvfStatistics(parsed0);
        assert.equal(ovfStats.activeCells, 48 * 48 * 2);
        assert.ok(Math.abs(ovfStats.meanNorm - 1) < 1e-5);
        const midSlice = ovfMod.extractOvf2DSlice(parsed0, 'middle');
        assert.equal(midSlice.valid, true);
        const topoDiag = ovfMod.computeOvfTopologyDiagnostics(parsed0, midSlice);
        assert.ok(topoDiag.Q_zAverage !== null && Math.abs(topoDiag.Q_zAverage + 1) < 0.08);
        assert.equal(topoDiag.helicityClass, 'outward-neel');

        // 3. Dual Real-Space Spin Colormap (`mz-burd` vs `mumax3-hsl`)
        assert.equal(THESIS_BURD_STOPS.length, 5);
        assert.deepEqual(mzToBurdRgb(-1), { r: 5, g: 48, b: 97 }); // #053061
        assert.deepEqual(mzToBurdRgb(0), { r: 247, g: 247, b: 247 }); // #F7F7F7
        assert.deepEqual(mzToBurdRgb(1), { r: 103, g: 0, b: 31 }); // #67001F

        const burdBuf = computeSpinTextureRgbaBuffer(midSlice, { colormap: 'mz-burd' });
        const hslBuf = computeSpinTextureRgbaBuffer(midSlice, { colormap: 'mumax3-hsl' });
        // Core center of p = -1 skyrmion has m_z ≈ -1:
        // `mz-burd` paints deep blue (B > R), whereas `mumax3-hsl` paints near-black (R,G,B < 15)!
        const centerIdx = 4 * (Math.floor(midSlice.Ny / 2) * midSlice.Nx + Math.floor(midSlice.Nx / 2));
        assert.ok(
            burdBuf.data[centerIdx + 2]! > 80 &&
                burdBuf.data[centerIdx + 2]! > burdBuf.data[centerIdx]!,
            'Expected deep blue core in mz-burd colormap',
        );
        assert.ok(
            hslBuf.data[centerIdx]! < 20 &&
                hslBuf.data[centerIdx + 1]! < 20 &&
                hslBuf.data[centerIdx + 2]! < 20,
            'Expected near-black core in mumax3-hsl colormap',
        );

        const fillColorsBurd: string[] = [];
        const fillColorsHsl: string[] = [];
        const makeFillCanvas = (sink: string[]): CanvasElementLike & { dataset: Record<string, string> } => ({
            width: 0,
            height: 0,
            style: {},
            dataset: {},
            getContext: () => ({
                fillStyle: '',
                strokeStyle: '',
                lineWidth: 1,
                lineCap: 'butt',
                lineJoin: 'miter',
                setTransform() {},
                clearRect() {},
                fillRect() {
                    sink.push(this.fillStyle);
                },
                beginPath() {},
                moveTo() {},
                lineTo() {},
                stroke() {},
            }),
        });
        const burdCanvas = makeFillCanvas(fillColorsBurd);
        const hslCanvas = makeFillCanvas(fillColorsHsl);
        paintSpinTextureCanvas(burdCanvas, midSlice, {
            cssWidth: 96,
            cssHeight: 96,
            showQuiver: false,
            colormap: 'mz-burd',
        });
        paintSpinTextureCanvas(hslCanvas, midSlice, {
            cssWidth: 96,
            cssHeight: 96,
            showQuiver: false,
            colormap: 'mumax3-hsl',
        });
        assert.equal(burdCanvas.dataset.paintedColormap, 'mz-burd');
        assert.equal(hslCanvas.dataset.paintedColormap, 'mumax3-hsl');
        assert.ok(fillColorsBurd.includes('rgb(103,0,31)'), 'Expected #67001F crimson cell in mz-burd canvas paint');
        assert.ok(fillColorsHsl.includes('rgb(255,255,255)'), 'Expected #FFFFFF white cell in mumax3-hsl canvas paint');

        // 4. 3D External Field azimuth `phi_B_deg` + permalink `pb` round-trip + Orbital Torque async bridge
        const bStore = createCalculatorStoreCore();
        bStore.fields.B_ext.setSiValue(0.2);
        bStore.fields.theta_B_deg.setSiValue(90);
        bStore.fields.phi_B_deg.setSiValue(30);
        const bVec = bStore.resolvedBextVector.value;
        assert.ok(Math.abs(bVec[0] - 0.2 * Math.cos(Math.PI / 6)) < 1e-12);
        assert.ok(Math.abs(bVec[1] - 0.2 * Math.sin(Math.PI / 6)) < 1e-12);
        assert.ok(Math.abs(bVec[2]) < 1e-12);
        const query = bStore.encodePermalink();
        assert.ok(query.includes('pb=30'));
        const bStore2 = createCalculatorStoreCore();
        await bStore2.hydratePermalinkAsync(query);
        assert.equal(bStore2.fields.phi_B_deg.siValue.value, 30);
        bStore.dispose();
        bStore2.dispose();

        const otAsync = await runOrbitalTorqueAsync({
            M_s: 5.8e5,
            t_FM: 1.0e-9,
            J: 1.0e11,
            theta_OH: 0.35,
            T_int: 0.5,
            eta_LS: 0.45,
        });
        assert.equal(otAsync.valid, true);
        assert.ok(Math.abs((otAsync.xi_OT.value ?? 0) - 0.35 * 0.5 * 0.45) < 1e-15);

        // 5. Apple-style side-by-side A/B baseline comparison (None vs Baseline A vs Baseline B)
        const colA = {
            label: 'Scheme A',
            M_s: 5.0e5,
            A_ex: 1.0e-11,
            K_u1: 8.0e5,
            D_ind: 2.0e-3,
            D_bulk: 0,
            t: 1.0e-9,
            alpha: 0.05,
        };
        const colB = {
            label: 'Scheme B',
            M_s: 6.0e5, // +20% vs A, whereas A is -16.6667% vs B
            A_ex: 1.0e-11, // 0% unchanged
            K_u1: 6.0e5, // -25% vs A, whereas A is +33.3333% vs B
            D_ind: 2.0e-3,
            D_bulk: 0,
            t: 1.0e-9,
            alpha: 0.05,
        };
        const stA = evaluateAbColumnStatics(colA);
        const stB = evaluateAbColumnStatics(colB);
        assert.ok(stA?.valid && stB?.valid);

        // Default = No Baseline Active -> returns null
        assert.equal(computeAbPairComparison(colA, stA, colB, stB, null), null);

        // Set A as Baseline -> deltas target Column B relative to A
        const vsA = computeAbPairComparison(colA, stA, colB, stB, 'A')!;
        assert.equal(vsA.baselineSlot, 'A');
        assert.equal(vsA.targetSlot, 'B');
        assert.equal(vsA.inputDeltas.M_s.direction, 'up');
        assert.ok(Math.abs((vsA.inputDeltas.M_s.percentDelta ?? 0) - 20) < 1e-12);
        assert.equal(vsA.inputDeltas.A_ex.direction, 'unchanged');
        assert.equal(vsA.inputDeltas.K_u1.direction, 'down');
        assert.ok(Math.abs((vsA.inputDeltas.K_u1.percentDelta ?? 0) - -25) < 1e-12);

        // Set B as Baseline -> deltas target Column A relative to B!
        const vsB = computeAbPairComparison(colA, stA, colB, stB, 'B')!;
        assert.equal(vsB.baselineSlot, 'B');
        assert.equal(vsB.targetSlot, 'A');
        assert.equal(vsB.inputDeltas.M_s.direction, 'down');
        assert.ok(Math.abs((vsB.inputDeltas.M_s.percentDelta ?? 0) - (-100 / 6)) < 1e-12);
        assert.equal(vsB.inputDeltas.K_u1.direction, 'up');
        assert.ok(Math.abs((vsB.inputDeltas.K_u1.percentDelta ?? 0) - (100 / 3)) < 1e-12);
    });

    it('verifies HSL color-wheel cardinal chirality, OVF Binary 8 (<f8/>f8) & scalar (valuedim=1) guards/normalization, and A/B Compare BLS/partial-preset/Unicode-minus invariants', async () => {
        // 1. Chirality-locked 36-sector HSL Color Wheel & RGBA buffer (+x Red, +y Yellow-Green, -x Cyan, -y Violet)
        const sectors = computeHslColorWheelSectors(36);
        assert.equal(sectors.length, 36);
        const wheel = computeHslColorWheelRgbaBuffer(65, 0.34);
        assert.equal(wheel.width, 65);
        assert.equal(wheel.height, 65);
        const pxAt = (row: number, col: number): readonly [number, number, number, number] => {
            const off = 4 * (row * 65 + col);
            return [
                wheel.data[off]!,
                wheel.data[off + 1]!,
                wheel.data[off + 2]!,
                wheel.data[off + 3]!,
            ];
        };
        assert.deepEqual(pxAt(32, 32), [0, 0, 0, 0], 'Inner hole must be transparent');
        assert.deepEqual(pxAt(0, 0), [0, 0, 0, 0], 'Exterior corners must be transparent');
        assert.deepEqual(pxAt(32, 60), [255, 0, 0, 255], '+x (right) must be pure Red');
        assert.deepEqual(pxAt(4, 32), [128, 255, 0, 255], '+y (top) must be Yellow-Green');
        assert.deepEqual(pxAt(32, 4), [0, 255, 255, 255], '-x (left) must be Cyan');
        assert.deepEqual(pxAt(60, 32), [128, 0, 255, 255], '-y (bottom) must be Violet');

        // 2. OVF 2.0 Binary 8 (<f8), OVF 1.0 Binary 8 (>f8), and Scalar (valuedim = 1) OVF handling
        const ovfMod = await loadOvfPostModule();
        const enc = new TextEncoder();

        // Build synthetic 2x2x1 OVF 2.0 Binary 8 (<f8, little-endian float64)
        const ovf2Bin8Head = enc.encode(
            [
                '# OOMMF OVF 2.0',
                '# Segment count: 1',
                '# Begin: Segment',
                '# Begin: Header',
                '# Title: m_f64',
                '# meshtype: rectangular',
                '# meshunit: m',
                '# valuedim: 3',
                '# xnodes: 2',
                '# ynodes: 2',
                '# znodes: 1',
                '# xstepsize: 1e-9',
                '# ystepsize: 1e-9',
                '# zstepsize: 1e-9',
                '# End: Header',
                '# Begin: Data Binary 8',
                '',
            ].join('\n'),
        );
        const ovf2Bin8Tail = enc.encode('\n# End: Data Binary 8\n# End: Segment\n');
        const bin8PayloadBytes = 8 + 2 * 2 * 1 * 3 * 8;
        const bin8Buf = new Uint8Array(
            ovf2Bin8Head.length + bin8PayloadBytes + ovf2Bin8Tail.length,
        );
        bin8Buf.set(ovf2Bin8Head, 0);
        const dvLe8 = new DataView(
            bin8Buf.buffer,
            bin8Buf.byteOffset + ovf2Bin8Head.length,
            bin8PayloadBytes,
        );
        dvLe8.setFloat64(0, ovfMod.OVF_BINARY8_MAGIC, true);
        for (let cell = 0; cell < 4; cell++) {
            const base = 8 + cell * 24;
            dvLe8.setFloat64(base, 0, true);
            dvLe8.setFloat64(base + 8, 0, true);
            dvLe8.setFloat64(base + 16, cell % 2 === 0 ? 1.0 : -1.0, true);
        }
        bin8Buf.set(ovf2Bin8Tail, ovf2Bin8Head.length + bin8PayloadBytes);
        const parsedBin8 = ovfMod.parseOvfBuffer(bin8Buf.buffer, { fileName: 'test_le8.ovf' });
        assert.equal(parsedBin8.ok, true);
        if (!parsedBin8.ok) throw new Error('Expected OVF2 Binary 8 parse to succeed');
        assert.equal(parsedBin8.header.representation, 'ovf2-binary8');
        assert.equal(parsedBin8.header.endianness, 'little');
        assert.equal(parsedBin8.data[2], 1);
        assert.equal(parsedBin8.data[5], -1);

        // Scalar (valuedim = 1) OVF 2.0 Text with large energy density magnitudes (-5e4, 0, +5e4 J/m^3) and XML-sensitive Title
        const scalarText = [
            '# OOMMF OVF 2.0',
            '# Segment count: 1',
            '# Begin: Segment',
            '# Begin: Header',
            '# Title: Edens <total> & "demag"',
            '# meshtype: rectangular',
            '# meshunit: m',
            '# valuedim: 1',
            '# valuelabels: Edens_total',
            '# valueunits: J/m3',
            '# xnodes: 3',
            '# ynodes: 1',
            '# znodes: 1',
            '# xstepsize: 2e-9',
            '# ystepsize: 2e-9',
            '# zstepsize: 1e-9',
            '# End: Header',
            '# Begin: Data Text',
            '-50000',
            '0',
            '50000',
            '# End: Data Text',
            '# End: Segment',
            '',
        ].join('\n');
        const scalarBytes = enc.encode(scalarText);
        const parsedScalar = ovfMod.parseOvfBuffer(
            scalarBytes.buffer.slice(
                scalarBytes.byteOffset,
                scalarBytes.byteOffset + scalarBytes.byteLength,
            ) as ArrayBuffer,
            { fileName: 'edens.ovf' },
        );
        assert.equal(parsedScalar.ok, true);
        if (!parsedScalar.ok) throw new Error('Expected scalar OVF2 parse to succeed');
        assert.equal(parsedScalar.header.valuedim, 1);

        // OVF 1.0 Binary 4 strictly rejects scalar valuedim = 1 (matching upstream oommf/ovf1.go:15-17)
        assert.throws(() => ovfMod.serializeOvf1Binary4(parsedScalar), /valuedim = 3/);

        // OVF 2.0 Binary 4 round-trips scalar valuedim = 1 cleanly
        const scalarBin2 = ovfMod.serializeOvf2Binary4(parsedScalar);
        const reparsedScalar = ovfMod.parseOvfBuffer(
            scalarBin2.buffer.slice(
                scalarBin2.byteOffset,
                scalarBin2.byteOffset + scalarBin2.byteLength,
            ) as ArrayBuffer,
            { fileName: 'edens_bin.ovf' },
        );
        assert.equal(reparsedScalar.ok, true);
        if (!reparsedScalar.ok) throw new Error('Expected scalar OVF2 Binary 4 round-trip');
        assert.equal(reparsedScalar.data[0], -50000);
        assert.equal(reparsedScalar.data[1], 0);
        assert.equal(reparsedScalar.data[2], 50000);

        // VTI XML export escapes special XML characters in Title
        const scalarVti = ovfMod.serializeVtiImageDataXml(parsedScalar);
        assert.equal(scalarVti.includes('&lt;total&gt; &amp; &quot;demag&quot;'), true);

        // Scalar 2D slice normalizes [-50000, 0, +50000] -> [-1, 0, +1] and treatZeroAsActive paints 0 as #F7F7F7 (not vacuum gray!)
        const scalarSlice = ovfMod.extractOvf2DSlice(parsedScalar, 'middle');
        assert.equal(scalarSlice.flatSpins[2], -1);
        assert.equal(scalarSlice.flatSpins[5], 0);
        assert.equal(scalarSlice.flatSpins[8], 1);
        const scalarRgba = computeSpinTextureRgbaBuffer(scalarSlice, {
            colormap: 'mz-burd',
            treatZeroAsActive: true,
        });
        assert.deepEqual(
            [scalarRgba.data[0], scalarRgba.data[1], scalarRgba.data[2]],
            [5, 48, 97],
        );
        assert.deepEqual(
            [scalarRgba.data[4], scalarRgba.data[5], scalarRgba.data[6]],
            [247, 247, 247],
        );
        assert.deepEqual(
            [scalarRgba.data[8], scalarRgba.data[9], scalarRgba.data[10]],
            [103, 0, 31],
        );

        // 3. A/B Compare BLS DMI sign invariance, partial-preset null preservation, and Unicode-minus/unit-paste parsing
        const { createServer } = await import('vite');
        const viteAb = await createServer({
            server: { middlewareMode: true },
            appType: 'custom',
            logLevel: 'silent',
        });
        try {
            const exportsMod = (await viteAb.ssrLoadModule(
                '/src/components/calculator/final/LabExportsCompare.tsx',
            )) as {
                extractParamsFromStore: (
                    s: ReturnType<typeof createCalculatorStoreCore>,
                    lbl: string,
                ) => { D_ind: number | null; K_u1: number | null };
                extractParamsFromSnapshot: (
                    sn: ReturnType<ReturnType<typeof createCalculatorStoreCore>['pinCurrentSnapshot']>,
                ) => { D_ind: number | null; K_u1: number | null };
                extractParamsFromPreset: (p: unknown) => {
                    A_ex: number | null;
                    K_u1: number | null;
                    D_ind: number | null;
                    D_bulk: number | null;
                    t: number | null;
                };
                parseAbInlineDraft: (
                    raw: string,
                    key: 'A_ex' | 'D_ind' | 'M_s',
                    mode: 'engineering' | 'si',
                ) => { siValue: number | null; isInvalid: boolean };
            };

            const blsStore = createCalculatorStoreCore();
            await blsStore.applyMaterialsPresetCleanAsync('pt-co-300k-belmeguenai-2015-0p6nm');
            blsStore.setDmiSignConvention('bls-cycloid');
            assert.equal(blsStore.fields.D_ind.siValue.value, -2.71e-3);
            assert.equal(blsStore.chiralityPreview.value.effectiveMuMax3Dind, 2.71e-3);

            const fromLiveCore = exportsMod.extractParamsFromStore(blsStore, 'Live');
            const pinnedA = blsStore.pinCurrentSnapshot('A', 'PinnedBLS');
            const fromPinnedSnap = exportsMod.extractParamsFromSnapshot(pinnedA);
            assert.equal(fromLiveCore.D_ind, 2.71e-3);
            assert.equal(fromPinnedSnap.D_ind, 2.71e-3);
            assert.equal(blsStore.activeSnapshotComparison.value?.inputDeltas.D_ind?.percentDelta, 0);

            // Loading pinned snapshot back while still in BLS mode preserves -2.71e-3 display input & +2.71e-3 effective MuMax3 Dind
            blsStore.fields.D_ind.setSiValue(-1.0e-3);
            blsStore.loadSnapshotIntoForm(pinnedA);
            assert.equal(blsStore.fields.D_ind.siValue.value, -2.71e-3);
            assert.equal(blsStore.chiralityPreview.value.effectiveMuMax3Dind, 2.71e-3);
            blsStore.dispose();

            // Partial presets Chang 2014 YIG & Lee 2025 bulk Fe3GaTe2 preserve null on unmeasured fields (zero fabricated zeros)
            const cat = await loadMaterialsExplorerCatalogAsync();
            const changYig = cat.presets['yig-300k-chang-2014-sputtered'];
            const changAb = exportsMod.extractParamsFromPreset(changYig);
            assert.equal(changAb.A_ex, null);
            assert.equal(changAb.K_u1, null);
            assert.equal(changAb.D_ind, null);
            assert.equal(changAb.D_bulk, null);

            const leeBulk = cat.presets['fe3gate2-300k-lee-2025-bulk-exp'];
            const leeAb = exportsMod.extractParamsFromPreset(leeBulk);
            assert.equal(leeAb.A_ex, null);
            assert.equal(leeAb.D_ind, null);
            assert.equal(leeAb.D_bulk, null);
            assert.equal(leeAb.t, null);

            // Partial preset Metaxas 2007 (M_s, A_ex, K_u1 measured; D === null) refuses to fabricate D = 0 in evaluateAbColumnStatics
            const metaxas = cat.presets['pt-co-300k-metaxas-2007-0p5nm'];
            const metaxasAb = exportsMod.extractParamsFromPreset(metaxas);
            assert.equal(metaxasAb.D_ind, null);
            assert.equal(metaxasAb.D_bulk, null);
            assert.equal(
                evaluateAbColumnStatics({
                    label: 'Metaxas',
                    M_s: metaxas.params.M_s,
                    A_ex: metaxas.params.A_ex,
                    K_u1: metaxas.params.K_u1,
                    D_ind: metaxasAb.D_ind,
                    D_bulk: metaxasAb.D_bulk,
                    t: metaxas.params.thickness_m,
                    alpha: metaxas.params.alpha,
                }),
                null,
            );

            // Inline What-If parser handles Unicode minus U+2212, pasted units without 1-ULP drift, and flags invalid text
            const uniMinus = exportsMod.parseAbInlineDraft('\u22122.5', 'D_ind', 'engineering');
            assert.equal(uniMinus.isInvalid, false);
            assert.equal(uniMinus.siValue, -2.5e-3);

            const pastedAex = exportsMod.parseAbInlineDraft('15 pJ/m', 'A_ex', 'engineering');
            assert.equal(pastedAex.isInvalid, false);
            assert.equal(pastedAex.siValue, 1.5e-11);

            const badMs = exportsMod.parseAbInlineDraft('abc', 'M_s', 'engineering');
            assert.equal(badMs.siValue, null);
            assert.equal(badMs.isInvalid, true);
        } finally {
            await viteAb.close();
        }
    });

    it('verifies Stage 5-R2 A/B Load-into-Core provenance integrity, HCP vs 2D t_z isolation, bilingual PAGES_ZH metadata, and toolbar .ovf picker parity', async () => {
        const { createServer } = await import('vite');
        const viteR2 = await createServer({
            root: REPO_ROOT,
            server: { middlewareMode: true, hmr: false, watch: null },
            ssr: {
                noExternal: [
                    'preact',
                    'preact-render-to-string',
                    '@preact/signals',
                    '@preact/signals-core',
                ],
            },
            appType: 'custom',
            logLevel: 'silent',
        });
        try {
            const exportsMod = (await viteR2.ssrLoadModule(
                '/src/components/calculator/final/LabExportsCompare.tsx',
            )) as {
                buildAbUiModel: (
                    params: {
                        label: string;
                        M_s: number | null;
                        A_ex: number | null;
                        K_u1: number | null;
                        D_ind: number | null;
                        D_bulk: number | null;
                        t: number | null;
                        alpha: number | null;
                    },
                    unitSystem: 'engineering' | 'si',
                    sourcePresetId?: string | null,
                ) => {
                    params: {
                        label: string;
                        M_s: number | null;
                        A_ex: number | null;
                        K_u1: number | null;
                        D_ind: number | null;
                        D_bulk: number | null;
                        t: number | null;
                        alpha: number | null;
                    };
                    drafts: Record<string, string>;
                    sourcePresetId?: string | null;
                };
                extractParamsFromPreset: (preset: unknown) => {
                    label: string;
                    M_s: number | null;
                    A_ex: number | null;
                    K_u1: number | null;
                    D_ind: number | null;
                    D_bulk: number | null;
                    t: number | null;
                    alpha: number | null;
                };
                extractParamsFromStore: (
                    store: ReturnType<typeof createCalculatorStoreCore>,
                    label: string,
                ) => {
                    label: string;
                    M_s: number | null;
                    A_ex: number | null;
                    K_u1: number | null;
                    D_ind: number | null;
                    D_bulk: number | null;
                    t: number | null;
                    alpha: number | null;
                };
                applyAbSlotModelToCoreAsync: (
                    store: ReturnType<typeof createCalculatorStoreCore>,
                    model: unknown,
                ) => Promise<void>;
            };

            const multiscaleMod = (await viteR2.ssrLoadModule(
                '/src/components/calculator/final/SubLabMultiscale.tsx',
            )) as {
                resolveActiveMultiscaleTzDraft: (
                    lattice: 'honeycomb' | 'triangular' | 'square' | 'cubic' | 'bcc' | 'fcc' | 'hexagonal',
                    tz2dAngDraft: string,
                    hcpHalfCAngDraft: string,
                ) => {
                    activeDraft: string;
                    requiresExplicitTz: boolean;
                    explicitTzMeters: number | undefined;
                    tzValid: boolean;
                };
            };

            const pagesMod = (await viteR2.ssrLoadModule('/src/config/pages.ts')) as {
                PAGES: Record<string, { title: string; subtitle: string; description?: string }>;
                PAGES_ZH: Record<string, { title: string; subtitle: string; description?: string }>;
            };

            // 1. A/B Compare Load-into-Core clears stale provenance, carried-over notices, and magnitude-only gates
            const store = createCalculatorStoreCore();
            const cat = await loadMaterialsExplorerCatalogAsync();

            // Step 1a: Load a magnitude-only |D| preset (Zhang et al. 2024 L-TEM) then overlay a partial preset
            // so Core has carriedOverFields, mixedStateNotice, provenance tags, lastLoadedPreset, and |D| state
            await store.applyMaterialsPresetCleanAsync('fe3gate2-300k-zhang-2024-ltem');
            assert.equal(store.dmiSignState.value, 'magnitude-only');
            assert.equal(
                store.promotionReadiness.skyrmionSolver.value.requiresMagnitudeSignConfirmation,
                true,
            );
            await store.applyMaterialsPresetAsync('fe3gate2-2k-mei-2026-bulk-exp');
            assert.ok(store.lastLoadedPreset.value !== null);
            assert.ok(store.carriedOverFields.value.length > 0);
            assert.ok(Object.keys(store.parameterProvenance.value).length > 0);
            assert.ok(store.mixedStateNotice.value !== null);

            // Step 1b: Load a custom / inline-edited What-If Slot B (`sourcePresetId: null`, even with identical D_ind!) into Core
            const customWhatIfSlot = exportsMod.buildAbUiModel(
                {
                    label: 'Custom What-If',
                    M_s: 4.5e5,
                    A_ex: 1.2e-11,
                    K_u1: 6.5e5,
                    D_ind: store.fields.D_ind.siValue.value, // identical D_ind tests no-op setSiValue edge case!
                    D_bulk: 0,
                    t: 2.0e-9,
                    alpha: 0.05,
                },
                'si',
                null,
            );
            await exportsMod.applyAbSlotModelToCoreAsync(store, customWhatIfSlot);

            assert.equal(store.singleSourcePresetId.value, null);
            assert.equal(store.lastLoadedPreset.value, null);
            assert.deepEqual(store.carriedOverFields.value, []);
            assert.deepEqual(store.parameterProvenance.value, {});
            assert.equal(store.mixedStateNotice.value, null);
            assert.equal(store.dmiSignState.value, 'signed-chirality');
            assert.equal(store.magnitudeSignConfirmed.value, true);
            assert.equal(
                store.promotionReadiness.skyrmionSolver.value.requiresMagnitudeSignConfirmation,
                false,
            );
            assert.equal(store.fields.M_s.siValue.value, 4.5e5);
            assert.equal(store.fields.t.siValue.value, 2.0e-9);

            // Step 1c: Load an unmodified Literature Preset Slot A (`sourcePresetId: 'fe3gate2-300k-zhang-2024-ltem'`)
            // -> restores authentic single-source preset citation, provenance, and magnitude-only |D| gate
            const zhangPreset = cat.presets['fe3gate2-300k-zhang-2024-ltem'];
            const untouchedPresetSlot = exportsMod.buildAbUiModel(
                exportsMod.extractParamsFromPreset(zhangPreset),
                'engineering',
                'fe3gate2-300k-zhang-2024-ltem',
            );
            await exportsMod.applyAbSlotModelToCoreAsync(store, untouchedPresetSlot);
            const readLastPreset = () => store.lastLoadedPreset.value;
            assert.equal(store.singleSourcePresetId.value, 'fe3gate2-300k-zhang-2024-ltem');
            assert.equal(readLastPreset()?.id, 'fe3gate2-300k-zhang-2024-ltem');
            assert.equal(store.dmiSignState.value, 'magnitude-only');
            assert.equal(
                store.promotionReadiness.skyrmionSolver.value.requiresMagnitudeSignConfirmation,
                true,
            );

            // Step 1d: Loading a snapshot with D = null over a magnitude-only preset resets dmiSignState = null,
            // and extractParamsFromStore preserves D_ind = null / D_bulk = null until zero-DMI is explicitly confirmed
            const nullDStore = createCalculatorStoreCore();
            await nullDStore.applyMaterialsPresetCleanAsync('pt-co-300k-metaxas-2007-0p5nm');
            const extractedUnconfirmed = exportsMod.extractParamsFromStore(
                nullDStore,
                'MetaxasUnconfirmed',
            );
            assert.equal(extractedUnconfirmed.D_ind, null);
            assert.equal(extractedUnconfirmed.D_bulk, null);
            const nullDSnap = nullDStore.pinCurrentSnapshot('B', 'MetaxasNoD');
            assert.equal(nullDSnap.inputs.D_ind, null);
            assert.equal(nullDSnap.inputs.D_bulk, null);

            nullDStore.confirmAssumptions({ assumeZeroDmi: true });
            const extractedConfirmedZero = exportsMod.extractParamsFromStore(
                nullDStore,
                'MetaxasZeroConfirmed',
            );
            assert.equal(extractedConfirmedZero.D_ind, 0);
            assert.equal(extractedConfirmedZero.D_bulk, 0);

            store.loadSnapshotIntoForm(nullDSnap);
            assert.equal(store.lastLoadedPreset.value, null);
            assert.equal(store.dmiSignState.value, null);
            assert.equal(store.magnitudeSignConfirmed.value, false);
            assert.equal(store.unmeasuredFields.value.includes('D'), true);

            // Step 1e: Manual field edit evicts that field's stale paper provenance tag
            await store.applyMaterialsPresetCleanAsync('pt-co-300k-sampaio-2013');
            assert.ok(store.parameterProvenance.value.M_s !== undefined);
            store.fields.M_s.onInput('600');
            assert.equal(store.parameterProvenance.value.M_s, undefined);
            assert.ok(store.parameterProvenance.value.A_ex !== undefined);

            // Step 1f: isDefaultBaseline + FinalToolbarHeader preset badge honesty + applyExtractedMx3ToStore preset/default cleanup
            const { h } = await viteR2.ssrLoadModule('preact');
            const { render: renderToString } = await viteR2.ssrLoadModule(
                'preact-render-to-string',
            );
            const toolbarMod = await viteR2.ssrLoadModule(
                '/src/components/calculator/final/FinalToolbarHeader.tsx',
            );
            const finalTypesMod = (await viteR2.ssrLoadModule(
                '/src/components/calculator/final/finalTypes.ts',
            )) as {
                applyExtractedMx3ToStore: (
                    s: ReturnType<typeof createCalculatorStoreCore>,
                    rep: Awaited<ReturnType<typeof analyzeMx3ScriptAsync>>,
                ) => readonly string[];
            };

            store.resetToDefaultBaseline();
            assert.equal(store.isDefaultBaseline.value, true);
            const renderToolbar = () =>
                renderToString(
                    h(toolbarMod.FinalToolbarHeader, {
                        store,
                        activeTab: 'core-design',
                        onSelectTab: () => {},
                        disclosureMode: 'basic',
                        onChangeDisclosureMode: () => {},
                        onOpenMaterialsModal: () => {},
                        onImportMx3File: () => {},
                        mx3ImportState: null,
                        onDismissMx3Import: () => {},
                        onJumpToMx3AuditLab: () => {},
                    }),
                ) as string;
            assert.equal(renderToolbar().includes('Pt/Co Default'), true);

            // Loading a custom What-If A/B slot must NOT label toolbar as "Pt/Co Default"
            await exportsMod.applyAbSlotModelToCoreAsync(store, customWhatIfSlot);
            assert.equal(store.isDefaultBaseline.value, false);
            const customToolbarHtml = renderToolbar();
            assert.equal(customToolbarHtml.includes('Custom Parameters'), true);
            assert.equal(customToolbarHtml.includes('自定义参数'), true);
            assert.equal(customToolbarHtml.includes('Pt/Co Default'), false);

            // Importing a Permalloy .mx3 (omitting Ku1, Dind, Dbulk) over a magnitude-only + partial preset
            // clears stale preset state, resets omitted Ku1/Dind/Dbulk to 0, and displays "Custom Parameters"
            await store.applyMaterialsPresetCleanAsync('fe3gate2-300k-zhang-2024-ltem');
            await store.applyMaterialsPresetAsync('fe3gate2-2k-mei-2026-bulk-exp');
            const pyMx3Rep = await analyzeMx3ScriptAsync(
                'SetGridsize(128, 128, 1)\nSetCellsize(2e-9, 2e-9, 1e-9)\nMsat = 800e3\nAex = 13e-12\nalpha = 0.01',
            );
            const pyApplied = finalTypesMod.applyExtractedMx3ToStore(store, pyMx3Rep);
            assert.ok(pyApplied.length >= 4);
            assert.equal(store.singleSourcePresetId.value, null);
            assert.equal(store.lastLoadedPreset.value, null);
            assert.deepEqual(store.carriedOverFields.value, []);
            assert.deepEqual(store.parameterProvenance.value, {});
            assert.equal(store.mixedStateNotice.value, null);
            assert.equal(store.fields.K_u1.siValue.value, 0);
            assert.equal(store.fields.D_ind.siValue.value, 0);
            assert.equal(store.fields.D_bulk.siValue.value, 0);
            assert.equal(store.dmiSignState.value, 'signed-chirality');
            assert.equal(store.promotionReadiness.coreStatics.value.ready, true);
            assert.equal(store.promotionReadiness.mx3Codegen.value.ready, true);
            assert.equal(renderToolbar().includes('Custom Parameters'), true);

            nullDStore.dispose();
            store.dispose();

            // 2. Multiscale Hexagonal (HCP) vs 2D Honeycomb t_z state isolation & ideal HCP evaluation
            const MEV_J = 1.602176634e-22;
            const a0Meters = 4.02e-10;

            const honeyState = multiscaleMod.resolveActiveMultiscaleTzDraft('honeycomb', '8.15', '');
            assert.equal(honeyState.activeDraft, '8.15');
            assert.equal(honeyState.requiresExplicitTz, true);
            assert.equal(honeyState.tzValid, true);
            assert.ok(
                honeyState.explicitTzMeters !== undefined &&
                    Math.abs(honeyState.explicitTzMeters - 8.15e-10) < 1e-22,
            );

            // Switching to Hexagonal / HCP with untouched hcpHalfCAngDraft = '' omits t_z -> ideal close-packed HCP!
            const idealHcpState = multiscaleMod.resolveActiveMultiscaleTzDraft(
                'hexagonal',
                '8.15',
                '',
            );
            assert.equal(idealHcpState.activeDraft, '');
            assert.equal(idealHcpState.requiresExplicitTz, false);
            assert.equal(idealHcpState.tzValid, true);
            assert.equal(idealHcpState.explicitTzMeters, undefined);

            const idealHcpOut = await runAtomisticToContinuumAsync({
                lattice: 'hexagonal',
                convention: 'half-sum',
                lengthMode: 'lattice',
                J_J: 15 * MEV_J,
                d_J: 0.8 * MEV_J,
                k_u_J: 0.35 * MEV_J,
                mu_s_bohr: 2.0,
                a: a0Meters,
                ...(idealHcpState.explicitTzMeters !== undefined
                    ? { t_z: idealHcpState.explicitTzMeters }
                    : {}),
            });
            assert.equal(idealHcpOut.valid, true);
            // Ideal HCP (c/a = sqrt(8/3), t_z = sqrt(2/3) * a_0): A_ex = sqrt(2) * J / a_0
            const expectedIdealHcpAex = (Math.SQRT2 * (15 * MEV_J)) / a0Meters;
            assert.ok(
                idealHcpOut.A_ex.value !== null &&
                    Math.abs(idealHcpOut.A_ex.value - expectedIdealHcpAex) / expectedIdealHcpAex <
                        1e-12,
            );

            // Custom HCP c/2 override ('3.10' Å) does NOT overwrite 2D tz2dAngDraft ('8.15' Å)
            const customHcpState = multiscaleMod.resolveActiveMultiscaleTzDraft(
                'hexagonal',
                '8.15',
                '3.10',
            );
            assert.equal(customHcpState.tzValid, true);
            assert.ok(
                customHcpState.explicitTzMeters !== undefined &&
                    Math.abs(customHcpState.explicitTzMeters - 3.1e-10) < 1e-22,
            );
            const backToTriangular = multiscaleMod.resolveActiveMultiscaleTzDraft(
                'triangular',
                '8.15',
                '',
            );
            assert.equal(backToTriangular.tzValid, true);
            assert.equal(backToTriangular.activeDraft, '8.15');

            // 3. Bilingual /calculator PAGES & PAGES_ZH metadata + toolbar .ovf file picker accept parity
            assert.ok(
                typeof pagesMod.PAGES.calculator?.description === 'string' &&
                    pagesMod.PAGES.calculator.description.length > 40,
            );
            assert.ok(
                typeof pagesMod.PAGES_ZH.calculator?.description === 'string' &&
                    /[\u4e00-\u9fff]/.test(pagesMod.PAGES_ZH.calculator.description) &&
                    !pagesMod.PAGES_ZH.calculator.description.includes('\u2014'),
            );

            const toolbarSrc = fs.readFileSync(
                path.join(
                    REPO_ROOT,
                    'src',
                    'components',
                    'calculator',
                    'final',
                    'FinalToolbarHeader.tsx',
                ),
                'utf8',
            );
            assert.equal(
                toolbarSrc.includes('accept=".mx3,.txt,.ovf,.omf,.ohf,.oef"'),
                true,
                'Top-toolbar file picker must accept .ovf/.omf/.ohf/.oef alongside .mx3/.txt',
            );
        } finally {
            await viteR2.close();
        }
    });
});

describe('Stage 5-R1 Callen-Callen Monotonicity, Chart Zero-Overlap, Store Exclusivity & Uniform SI Gates', () => {
    it('plots Callen-Callen scaling monotonically decreasing vs increasing T / T_C from 0 to 1 and avoids all label-over-curve collisions on both Skyrmion m(r) and Callen-Callen', async () => {
        const refInput = {
            M_s: 376e3,
            A_ex: 7.5e-12,
            K_u1: 200e3,
            D_ind: 1.07e-3,
            D_bulk: 0,
            alpha: 0.05,
            demagMode: 'thin-film' as const,
            t: 60e-9,
        };
        const ccDoc = buildCallenCallenPlot({
            reference: refInput,
            activeM: 0.85,
        });
        assert.equal(ccDoc.valid, true);
        assert.equal(ccDoc.xDomain[0], 0);
        assert.equal(ccDoc.xDomain[1], 1);
        assert.equal(ccDoc.yDomain[0], 0);
        assert.ok(
            ccDoc.yDomain[1] <= 1.05,
            `Expected uncompressed [0, 1.05] Callen-Callen yDomain, got [${ccDoc.yDomain[0]}, ${ccDoc.yDomain[1]}]`,
        );
        assert.ok(ccDoc.xAxisLabel.includes('T / T_C'));
        assert.equal(ccDoc.series.length, 3);

        const msSeries = ccDoc.series.find((s) => s.id === 'cc-ms');
        const aexSeries = ccDoc.series.find((s) => s.id === 'cc-aex');
        const kuSeries = ccDoc.series.find((s) => s.id === 'cc-ku');
        const kappaSeries = ccDoc.series.find((s) => s.id === 'cc-kappa');
        assert.ok(msSeries && aexSeries && kuSeries);
        assert.equal(kappaSeries, undefined, 'Divergent kappa(T) must not compress normalized [0, 1] Callen-Callen plot');
        for (const s of [msSeries, aexSeries, kuSeries]) {
            assert.equal(s.points[0]?.yData, 1);
            assert.equal(s.points[s.points.length - 1]?.yData, 0);
        }

        // Strict monotonic decrease across all interior points as T / T_C increases 0 -> 1
        for (let i = 1; i < msSeries.points.length; i++) {
            assert.ok(
                msSeries.points[i]!.xData > msSeries.points[i - 1]!.xData,
                'T / T_C must strictly increase along x',
            );
            assert.ok(
                msSeries.points[i]!.yData < msSeries.points[i - 1]!.yData,
                `M_s(T)/M_s(0) must decrease monotonically at step ${i}`,
            );
            assert.ok(
                aexSeries.points[i]!.yData < aexSeries.points[i - 1]!.yData,
                `A_ex(T)/A_ex(0) must decrease monotonically at step ${i}`,
            );
            assert.ok(
                kuSeries.points[i]!.yData < kuSeries.points[i - 1]!.yData,
                `K_u1(T)/K_u1(0) must decrease monotonically at step ${i}`,
            );
            // Callen-Callen hierarchy: m^3 <= m^2 <= m^1 on [0, 1]
            assert.ok(kuSeries.points[i]!.yData <= aexSeries.points[i]!.yData + 1e-12);
            assert.ok(aexSeries.points[i]!.yData <= msSeries.points[i]!.yData + 1e-12);
        }

        // Exact user test case Skyrmion radial profile m(r): M_s=376 kA/m, A_ex=7.5 pJ/m, K_u1=200 kJ/m^3, D_ind=1.07 mJ/m^2, t=60 nm, B_z=50 mT, p=-1
        const skMod = await import('../../micromag/skyrmionVariational.ts');
        const skOut = skMod.solveSkyrmionVariational({
            M_s: 376e3,
            A: 7.5e-12,
            K_u: 200e3,
            D_ind: 1.07e-3,
            D_bulk: 0,
            t: 60e-9,
            B_z: 0.05,
            polarity: -1,
            helicityMode: 'neel',
        });
        assert.ok(skOut.minima.length >= 1);
        const branch = skOut.minima[0]!;
        const radialDoc = buildSkyrmionRadialProfilePlot({
            profile: skOut.radialProfile,
            R_Sk_m: branch.R_Sk,
            branchLabel: branch.branchKind,
        });
        assert.equal(radialDoc.valid, true);

        const segIntersectsBox = (
            x1: number,
            y1: number,
            x2: number,
            y2: number,
            b: { left: number; top: number; right: number; bottom: number },
        ): boolean => {
            if (
                (x1 >= b.left && x1 <= b.right && y1 >= b.top && y1 <= b.bottom) ||
                (x2 >= b.left && x2 <= b.right && y2 >= b.top && y2 <= b.bottom)
            ) {
                return true;
            }
            const orient = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
                (qx - px) * (ry - py) - (qy - py) * (rx - px);
            const inter = (
                ax: number,
                ay: number,
                bx: number,
                by: number,
                cx: number,
                cy: number,
                dx: number,
                dy: number,
            ) => {
                const o1 = orient(ax, ay, bx, by, cx, cy);
                const o2 = orient(ax, ay, bx, by, dx, dy);
                const o3 = orient(cx, cy, dx, dy, ax, ay);
                const o4 = orient(cx, cy, dx, dy, bx, by);
                return (
                    ((o1 <= 0 && o2 >= 0) || (o1 >= 0 && o2 <= 0)) &&
                    ((o3 <= 0 && o4 >= 0) || (o3 >= 0 && o4 <= 0))
                );
            };
            return (
                inter(x1, y1, x2, y2, b.left, b.top, b.right, b.top) ||
                inter(x1, y1, x2, y2, b.right, b.top, b.right, b.bottom) ||
                inter(x1, y1, x2, y2, b.right, b.bottom, b.left, b.bottom) ||
                inter(x1, y1, x2, y2, b.left, b.bottom, b.left, b.top)
            );
        };

        for (const [docName, doc] of [
            ['Callen-Callen', ccDoc],
            ['Skyrmion m(r)', radialDoc],
        ] as const) {
            const layout = computePlotAnnotationPlacements(doc);
            const allBoxes = [
                ...Object.values(layout.referenceLabels).map((l) => l.bbox),
                ...Object.values(layout.markerLabels).map((l) => l.bbox),
            ];
            assert.ok(allBoxes.length >= 1, `Expected annotations on ${docName}`);

            // 1. Every label box stays strictly inside plotBox
            for (const box of allBoxes) {
                assert.ok(box.left >= doc.plotBox.left, `${docName} label clipped left`);
                assert.ok(box.right <= doc.plotBox.right, `${docName} label clipped right`);
                assert.ok(box.top >= doc.plotBox.top, `${docName} label clipped top`);
                assert.ok(box.bottom <= doc.plotBox.bottom, `${docName} label clipped bottom`);
            }

            // 2. Zero pairwise label-over-label overlaps
            for (let i = 0; i < allBoxes.length; i++) {
                for (let j = i + 1; j < allBoxes.length; j++) {
                    const a = allBoxes[i]!;
                    const b = allBoxes[j]!;
                    const overlaps = !(
                        a.right < b.left ||
                        a.left > b.right ||
                        a.bottom < b.top ||
                        a.top > b.bottom
                    );
                    assert.equal(overlaps, false, `${docName} annotation boxes ${i} and ${j} overlap`);
                }
            }

            // 3. Zero curve-segment intersections through any annotation text box
            for (const s of doc.series) {
                for (let k = 0; k < s.points.length - 1; k++) {
                    const p0 = s.points[k]!;
                    const p1 = s.points[k + 1]!;
                    for (const box of allBoxes) {
                        assert.equal(
                            segIntersectsBox(p0.xPx, p0.yPx, p1.xPx, p1.yPx, box),
                            false,
                            `${docName} series ${s.id} intersects annotation bbox ${JSON.stringify(box)}`,
                        );
                    }
                }
            }

            // 4. Standalone SVG export string parses cleanly with header + legend
            const svgStr = renderSvgPlotToString(doc, { includeHeaderAndLegend: true });
            assert.ok(svgStr.includes('<svg ') && svgStr.includes('</svg>'));
        }
    });

    it('enforces D_ind/D_bulk mutual exclusion, PBC-driven auto-demag, MuMax3 gamma_LL default, uniform SI e-notation (zero e0, plain Kelvin T), and pruned unit lists', () => {
        const store = createCalculatorStore();
        assert.equal(store.gammaMode.value, 'mumax3');
        assert.equal(store.demagOverrideMode.value, 'auto');
        assert.equal(store.demagMode.value, 'aharoni-prism'); // PBC_x = PBC_y = 0 -> 3D Prism

        // Promoting lateral PBC_x > 0 && PBC_y > 0 auto-selects Thin-Film (dN = 1)
        store.fields.PBC_x.onInput('4');
        store.fields.PBC_y.onInput('4');
        assert.equal(store.demagMode.value, 'thin-film');

        // Returning to open lateral PBC_x = PBC_y = 0 auto-selects 3D Prism Aharoni
        store.fields.PBC_x.onInput('0');
        store.fields.PBC_y.onInput('0');
        assert.equal(store.demagMode.value, 'aharoni-prism');

        // Manual override in Advanced Mode locks Thin-Film regardless of PBC
        store.setDemagOverrideMode('thin-film');
        assert.equal(store.demagMode.value, 'thin-film');
        store.setDemagOverrideMode('auto');
        assert.equal(store.demagMode.value, 'aharoni-prism');

        // Strict D_ind vs D_bulk mutual exclusion (both toggle and direct user onInput, plus legacy permalink/A-B loads)
        store.fields.D_ind.onInput('1.8');
        assert.ok(store.fields.D_ind.siValue.value! > 0);
        store.fields.D_bulk.onInput('0.9');
        assert.equal(store.activeDmiSymmetry.value, 'bulk');
        assert.equal(store.fields.D_ind.siValue.value, 0);
        store.fields.D_ind.onInput('1.4');
        assert.equal(store.activeDmiSymmetry.value, 'interfacial');
        assert.equal(store.fields.D_bulk.siValue.value, 0);
        store.setActiveDmiSymmetry('bulk');
        assert.equal(store.activeDmiSymmetry.value, 'bulk');
        assert.equal(store.fields.D_ind.siValue.value, 0);
        store.fields.D_bulk.onInput('0.9');
        assert.ok(store.fields.D_bulk.siValue.value! > 0);
        store.setActiveDmiSymmetry('interfacial');
        assert.equal(store.activeDmiSymmetry.value, 'interfacial');
        assert.equal(store.fields.D_bulk.siValue.value, 0);

        // Legacy permalink with both di != 0 and db != 0 sanitizes to a single active DMI channel
        store.applyPermalinkSearch('?v=1&di=0.002&db=0.001');
        assert.equal(
            store.fields.D_ind.siValue.value !== 0 && store.fields.D_bulk.siValue.value !== 0,
            false,
            'applyPermalinkSearch must never leave both D_ind and D_bulk non-zero',
        );

        // Uniform SI e-notation without e0 or '× 10^', and plain Kelvin T
        assert.equal(formatSiScientificNumber(3.76e5), '3.76e5');
        assert.equal(formatSiScientificNumber(9.18867418807e-9, 5), '9.1887e-9');
        assert.equal(formatSiScientificNumber(3.7849, 5), '3.7849');
        assert.equal(formatSiScientificNumber(2.0298, 5), '2.0298');
        assert.equal(formatSiScientificNumber(0), '0');
        assert.equal(formatSiScientificNumber(3.7849).includes('e0'), false);
        assert.equal(buildStructuredSiPreview(3.76e5, 'A/m')?.scientificText, '3.76e5');
        assert.equal(buildStructuredSiPreview(3.7849, 'T')?.scientificText, '3.7849');
        assert.equal(buildStructuredSiPreview(300, 'K')?.scientificText, '300');
        assert.equal(buildStructuredSiPreview(300, 'K')?.plainText, '= 300 K');
        assert.equal(buildStructuredSiPreview(4.2, 'K')?.plainText, '= 4.2 K');

        store.setUnitSystem('si');
        store.fields.T.setSiValue(300);
        assert.equal(store.fields.T.displayText.value, '300');
        store.fields.T.setSiValue(4.2);
        assert.equal(store.fields.T.displayText.value, '4.2');

        // Pruned unit lists
        assert.equal(CALCULATOR_FIELD_SPECS.t.label.zh, '薄膜厚度');
        assert.equal(CALCULATOR_FIELD_SPECS.t.supportedUnits.includes('mm'), false);
        assert.equal(CALCULATOR_FIELD_SPECS.dx.supportedUnits.includes('um'), false);
        assert.equal(CALCULATOR_FIELD_SPECS.dy.supportedUnits.includes('um'), false);
        assert.equal(CALCULATOR_FIELD_SPECS.dz.supportedUnits.includes('um'), false);
        assert.equal(CALCULATOR_FIELD_SPECS.B_z.supportedUnits.includes('uT'), false);
        assert.deepEqual(CALCULATOR_FIELD_SPECS.t_FM.supportedUnits, ['nm', 'angstrom', 'm']);
        assert.deepEqual(CALCULATOR_FIELD_SPECS.dt.supportedUnits, ['fs', 'ps', 's']);
        assert.equal(CALCULATOR_FIELD_SPECS.J.engineeringUnit, 'A/m^2');
        assert.deepEqual(CALCULATOR_FIELD_SPECS.J.supportedUnits, ['A/cm^2', 'MA/cm^2', 'A/m^2']);

        store.dispose();
    });

    it('round-trips perpendicular asymmetric MTJ Slonczewski .mx3 export and import without corrupting SOT theta_SH', async () => {
        const { applyExtractedMx3ToStore } = await import(
            '../../../components/calculator/final/finalTypes.ts'
        );
        const sender = createCalculatorStore();
        sender.enableSot.value = false;
        sender.enableMtj.value = true;
        sender.mtjLambda.value = 1.85;
        sender.mtjEpsilonPrime.value = 0.04;
        sender.mtjFixedLayerPos.value = 'BOTTOM';
        sender.mtjFixedLayerVec.value = [0, 0, 1];
        sender.fields.Pol.setSiValue(0.62);
        sender.fields.t_FM.setSiValue(1.2e-9);
        sender.fields.J.setSiValue(2.4e10);
        sender.fields.theta_SH.setSiValue(0.15);

        const exported = await sender.exportMx3ScriptAsync();
        assert.ok(exported !== null && exported.valid);
        assert.ok(exported.script.includes('Lambda = 1.85'));
        assert.ok(exported.script.includes('FixedLayerPosition = FIXEDLAYER_BOTTOM'));

        const rep = await analyzeMx3ScriptAsync(exported.script);
        const recipient = createCalculatorStore();
        recipient.fields.theta_SH.setSiValue(0.15);
        applyExtractedMx3ToStore(recipient, rep);

        assert.equal(recipient.enableMtj.value, true);
        assert.equal(recipient.enableSot.value, false);
        assert.ok(Math.abs(recipient.mtjLambda.value - 1.85) < 1e-12);
        assert.ok(Math.abs(recipient.mtjEpsilonPrime.value - 0.04) < 1e-12);
        assert.equal(recipient.mtjFixedLayerPos.value, 'BOTTOM');
        assert.deepEqual(recipient.mtjFixedLayerVec.value, [0, 0, 1]);
        assert.ok(Math.abs((recipient.fields.Pol.siValue.value ?? 0) - 0.62) < 1e-12);
        assert.ok(
            Math.abs((recipient.fields.theta_SH.siValue.value ?? 0) - 0.15) < 1e-12,
            'MTJ Pol must not overwrite interfacial SOT theta_SH',
        );

        sender.dispose();
        recipient.dispose();
    });

    it('formats overflow-scale log10 lifetimes in uniform e-notation without e0 or 10^ superscripts and syncs PBC auto-demag across snapshots, guided mesh, and permalinks', async () => {
        const { applyExtractedMx3ToStore, localizeMx3CodegenWarning } = await import(
            '../../../components/calculator/final/finalTypes.ts'
        );

        // 1. Uniform log10 -> e-notation formatter (Delta > 709 Arrhenius lifetimes)
        assert.equal(formatLog10AsSiScientific(0, 4), '1');
        assert.equal(formatLog10AsSiScientific(Math.log10(3.7849), 5), '3.7849');
        assert.equal(formatLog10AsSiScientific(Math.log10(3.7849), 5).includes('e0'), false);
        assert.equal(formatLog10AsSiScientific(5.9999999, 4), '1e6');
        assert.equal(formatLog10AsSiScientific(-8.5, 4), '3.162e-9');
        assert.equal(formatLog10AsSiScientific(1609.35, 4), '2.239e1609');
        assert.equal(formatLog10AsSiScientific(Number.NaN, 4), '');

        // 2. PBC-driven Auto-Demag sync across snapshot load, guided mesh, programmatic Nx..dz, and partial permalinks
        const store = createCalculatorStore();
        assert.equal(store.demagOverrideMode.value, 'auto');
        assert.equal(store.demagMode.value, 'aharoni-prism');

        store.fields.PBC_x.setSiValue(4);
        store.fields.PBC_y.setSiValue(4);
        assert.equal(store.demagMode.value, 'thin-film');
        const snapThin = store.pinCurrentSnapshot('A', 'Periodic Film');

        store.fields.PBC_x.setSiValue(0);
        store.fields.PBC_y.setSiValue(0);
        assert.equal(store.demagMode.value, 'aharoni-prism');

        store.loadSnapshotIntoForm(snapThin);
        assert.equal(store.demagOverrideMode.value, 'auto');
        assert.equal(
            store.demagMode.value,
            'thin-film',
            'Snapshot restore under Auto (from PBC) must synchronize demagMode with restored PBC',
        );

        // 1D periodic wire: PBC = (4, 0, 0) -> spanX = 9 * Nx * dx preserved across applyGuidedMeshValues & programmatic Nx
        store.fields.PBC_x.setSiValue(4);
        store.fields.PBC_y.setSiValue(0);
        store.fields.PBC_z.setSiValue(0);
        assert.equal(store.demagMode.value, 'aharoni-prism');
        store.applyGuidedMeshValues({
            Nx: 100,
            Ny: 50,
            Nz: 1,
            dx: 2e-9,
            dy: 2e-9,
            dz: 1e-9,
        });
        assert.ok(
            Math.abs((store.fields.Lx.siValue.value ?? 0) - 9 * 100 * 2e-9) < 1e-16,
            'applyGuidedMeshValues under Auto (from PBC) must preserve (2*PBC_x + 1) periodic span',
        );
        store.fields.Nx.onInput('200');
        assert.ok(
            Math.abs((store.fields.Lx.siValue.value ?? 0) - 9 * 200 * 2e-9) < 1e-16,
            'UI onInput Nx mutation under Auto (from PBC) must re-sync Lx',
        );

        // Partial permalink omitting explicit dm must sync auto-demag from hydrated PBC
        const storeFromLink = createCalculatorStore();
        assert.equal(storeFromLink.demagMode.value, 'aharoni-prism');
        const dec = storeFromLink.applyPermalinkSearch('?v=1&px=4&py=4&pz=0');
        assert.equal(dec.ok, true);
        assert.equal(storeFromLink.demagOverrideMode.value, 'auto');
        assert.equal(storeFromLink.demagMode.value, 'thin-film');
        storeFromLink.dispose();

        // Single-channel Dind = 0 import switches activeDmiSymmetry back to interfacial
        store.setActiveDmiSymmetry('bulk');
        store.fields.D_bulk.setSiValue(0.8e-3);
        const zeroDindRep = await analyzeMx3ScriptAsync('Msat = 580e3\nAex = 15e-12\nDind = 0');
        applyExtractedMx3ToStore(store, zeroDindRep);
        assert.equal(store.activeDmiSymmetry.value, 'interfacial');
        assert.equal(store.fields.D_ind.siValue.value, 0);
        assert.equal(store.fields.D_bulk.siValue.value, 0);

        const zhPolWarn = localizeMx3CodegenWarning(
            'MuMax3 engine/torque.go panics if J != 0 while Pol == 0 ("spin polarization should not be 0")',
        );
        assert.ok(zhPolWarn.zh.includes('Pol == 0'));

        store.dispose();
    });
});

describe('Stage 5-R2 Final Production Polish, SQUID Density Cross-Check, OVF Defaults & Bilingual Purity Gates', () => {
    it('enforces MuMax3 canonical gamma_LL on fresh/reset/preset load and export bundles, explicit integer PBC defaults, L_D in Advanced, and External field labels', async () => {
        const { resolveEffectiveGFactor, GAMMA_LL_MUMAX3 } = await import(
            '../../micromag/constants.ts'
        );
        const { buildExportBundleFromStore } = await import(
            '../../../components/calculator/final/finalTypes.ts'
        );

        const store = createCalculatorStore();
        // 1. Fresh load defaults to MuMax3 canonical gamma_LL = 1.7595e11 rad/(s*T)
        assert.equal(store.gammaMode.value, 'mumax3');
        assert.equal(GAMMA_LL_MUMAX3, 1.7595e11);
        const effGRes = resolveEffectiveGFactor({ mode: 'mumax3' });
        assert.equal(effGRes.status, 'ok');
        const expectedEffectiveG = effGRes.value!;
        assert.ok(Math.abs(expectedEffectiveG - 2.0008378) < 1e-4);

        const bundleDefault = buildExportBundleFromStore(store);
        assert.ok(
            Math.abs((bundleDefault.fields.g_factor ?? 0) - expectedEffectiveG) < 1e-12,
            'Export bundle must use effective MuMax3 g_factor rather than raw g=2.0 when gammaMode is mumax3',
        );

        // 2. Explicit PBC integer defaults ('0', '0', '0') on fresh load, reset, clean preset load, and empty-string snapshot
        assert.equal(store.fields.PBC_x.siValue.value, 0);
        assert.equal(store.fields.PBC_y.siValue.value, 0);
        assert.equal(store.fields.PBC_z.siValue.value, 0);
        assert.equal(store.fields.PBC_x.displayText.value, '0');
        assert.equal(store.fields.PBC_y.displayText.value, '0');
        assert.equal(store.fields.PBC_z.displayText.value, '0');

        store.resetFormToEmpty();
        assert.equal(store.gammaMode.value, 'mumax3');
        assert.equal(store.fields.PBC_x.siValue.value, 0);
        assert.equal(store.fields.PBC_y.siValue.value, 0);
        assert.equal(store.fields.PBC_z.siValue.value, 0);
        assert.equal(store.fields.PBC_x.displayText.value, '0');

        // Clean load of preset with g_factor === null preserves MuMax3 gammaMode and explicit 0, 0, 0 PBC
        await store.applyMaterialsPresetCleanAsync('pt-co-300k-sampaio-2013');
        assert.equal(store.gammaMode.value, 'mumax3');
        assert.equal(store.fields.PBC_x.siValue.value, 0);
        assert.equal(store.fields.PBC_y.siValue.value, 0);
        assert.equal(store.fields.PBC_z.siValue.value, 0);
        assert.equal(store.fields.PBC_x.displayText.value, '0');

        // Legacy/corrupt snapshot with null PBC_x normalizes back to integer 0
        const snap = store.pinCurrentSnapshot('A', 'Corrupt PBC Probe');
        store.loadSnapshotIntoForm({
            ...snap,
            inputs: {
                ...snap.inputs,
                PBC_x: null,
            },
        });
        assert.equal(store.fields.PBC_x.siValue.value, 0);
        assert.equal(store.fields.PBC_x.displayText.value, '0');

        // 3. External field angle English naming explicitly includes "External"
        assert.equal(CALCULATOR_FIELD_SPECS.theta_B_deg.label.en, 'External Field Polar Angle');
        assert.equal(CALCULATOR_FIELD_SPECS.phi_B_deg.label.en, 'External Field Azimuth Angle');

        // 4. .mx3 template includes pick-ONE guidance on relax() vs minimize()
        const mx3Res = await store.exportMx3ScriptAsync();
        assert.ok(mx3Res !== null && mx3Res.valid);
        assert.ok(
            mx3Res.script.includes('uncomment ONE solver below') &&
                mx3Res.script.includes('// relax() // Pick ONE:') &&
                mx3Res.script.includes('// minimize() // Pick ONE:'),
            'Generated .mx3 template must include explicit pick-ONE guidance on relax() vs minimize()',
        );

        store.dispose();
    });

    it('verifies SSR parity for L_D move to Advanced, SQUID measured density cross-check, OVF Thickness Avg default & format layering, single J_ij (i), and zero Chinese leaks in .lang-en across all views', async () => {
        const { createServer: createViteServer } = await import('vite');
        const viteS5 = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false, watch: null },
            ssr: {
                noExternal: [
                    'preact',
                    'preact-render-to-string',
                    '@preact/signals',
                    '@preact/signals-core',
                ],
            },
            appType: 'custom',
        });

        try {
            const { h } = await viteS5.ssrLoadModule('preact');
            const { render: renderToString } = await viteS5.ssrLoadModule(
                'preact-render-to-string',
            );
            const storeMod = await viteS5.ssrLoadModule('/src/utils/calculator/storeCore.ts');
            const coreViewMod = await viteS5.ssrLoadModule(
                '/src/components/calculator/final/CoreDesignView.tsx',
            );
            const coreAdvMod = await viteS5.ssrLoadModule(
                '/src/components/calculator/final/CoreAdvancedDrawers.tsx',
            );
            const primMod = await viteS5.ssrLoadModule(
                '/src/components/calculator/final/FinalPrimitives.tsx',
            );
            const paramConvMod = await viteS5.ssrLoadModule(
                '/src/components/calculator/final/LabParamConverters.tsx',
            );
            const ovfMod = await viteS5.ssrLoadModule(
                '/src/components/calculator/final/SubLabOvfPost.tsx',
            );
            const expMod = await viteS5.ssrLoadModule(
                '/src/components/calculator/final/LabExportsCompare.tsx',
            );
            const semMod = await viteS5.ssrLoadModule(
                '/src/components/calculator/final/MathSemantics.tsx',
            );
            const expPhysMod = await viteS5.ssrLoadModule(
                '/src/utils/micromag/experiment.ts',
            );

            const store = storeMod.createCalculatorStoreCore();

            // 1. FinalPbcCell renders explicit value="0" even if passed cleared displayText=""
            store.fields.PBC_x.onInput('');
            const pbcEmptyHtml = renderToString(
                h(primMod.FinalPbcCell, {
                    store,
                    pbcKey: 'PBC_x',
                    axisLabel: { en: 'X-Axis', zh: 'X 轴' },
                }),
            ) as string;
            assert.ok(
                pbcEmptyHtml.includes('value="0"'),
                `FinalPbcCell must fall back to explicit value="0", got: ${pbcEmptyHtml}`,
            );
            store.fields.PBC_x.setSiValue(0);

            // 2. L_D moved from Basic CoreDesignView to CoreAdvancedDrawers (28 items), plus 3D Dipolar Advisory & active MuMax3 gamma_LL readout
            const coreBasicHtml = renderToString(
                h(coreViewMod.CoreDesignView, {
                    store,
                    disclosureMode: 'basic',
                    onSelectTab: () => {},
                }),
            ) as string;
            assert.equal(
                coreBasicHtml.includes('data-info-trigger="L_D"'),
                false,
                'Zero-field helical period L_D must be moved out of Basic Core outputs',
            );

            // Trigger dipolar advisory regime (t >= l_ex) to check semantic parity: 3D Dipolar Advisory <-> 三维偶极区提示
            store.fields.t.setSiValue(20e-9);
            const coreBasicThickHtml = renderToString(
                h(coreViewMod.CoreDesignView, {
                    store,
                    disclosureMode: 'basic',
                    onSelectTab: () => {},
                }),
            ) as string;
            assert.ok(coreBasicThickHtml.includes('3D Dipolar Advisory'));
            assert.ok(coreBasicThickHtml.includes('三维偶极区提示'));
            store.fields.t.setSiValue(0.6e-9);

            const coreAdvLeftHtml = renderToString(
                h(coreAdvMod.CoreAdvancedDrawers, {
                    side: 'left',
                    store,
                    effectiveDmiChannel: 'interfacial',
                    onSelectDmiChannel: () => {},
                    showDelta: false,
                    onSelectTab: () => {},
                    forceOpenPhysicsSeq: 1,
                }),
            ) as string;
            assert.ok(
                coreAdvLeftHtml.includes('data-active-gamma-ll="1.7595e11"'),
                'CoreAdvancedDrawers must expose live canonical MuMax3 gamma_LL = 1.7595e11 readout',
            );

            const coreAdvRightHtml = renderToString(
                h(coreAdvMod.CoreAdvancedDrawers, {
                    side: 'right',
                    store,
                    effectiveDmiChannel: 'interfacial',
                    onSelectDmiChannel: () => {},
                    showDelta: false,
                    onSelectTab: () => {},
                }),
            ) as string;
            assert.ok(coreAdvRightHtml.includes('Full Derived Quantities Table (28)'));
            assert.ok(coreAdvRightHtml.includes('data-info-trigger="L_D"'));
            assert.ok(coreAdvRightHtml.includes('Effective Aniso. Field'));
            assert.ok(coreAdvRightHtml.includes('Crystalline Aniso. Field'));
            assert.ok(coreAdvRightHtml.includes('Single-Domain Radius'));

            // 3. Multiscale Lattice Mapping: single (i) on J_ij convention (no duplicate data-sum-info-pair) + D_ind (i)
            const multiscaleHtml = renderToString(
                h(paramConvMod.LabParamConverters, {
                    store,
                    disclosureMode: 'advanced',
                    activeSubTab: 'multiscale',
                }),
            ) as string;
            assert.equal(multiscaleHtml.includes('data-sum-info-pair'), false);
            const atomConvCount =
                multiscaleHtml.match(/data-info-trigger="in_atom_conv"/g)?.length ?? 0;
            assert.equal(
                atomConvCount,
                1,
                `Expected exactly 1 unified in_atom_conv (i) button in Lattice Mapping, got ${atomConvCount}`,
            );
            assert.ok(multiscaleHtml.includes('data-info-trigger="in_lattice_geom"'));
            assert.ok(multiscaleHtml.includes('data-info-trigger="in_dmi_symmetry"'));
            assert.equal(multiscaleHtml.includes('data-info-trigger="in_D_ind"'), false);
            assert.equal(multiscaleHtml.includes('data-info-trigger="in_D_bulk"'), false);

            // 4. Updated technical caveats in theta_SkH_SOT, dt_CFL, and chart_callen_callen (i) cards
            const dict = semMod.DERIVED_QUANTITY_INFO as Record<
                string,
                { meaning: { en: string; zh: string }; convention: { en: string; zh: string } }
            >;
            assert.ok(
                dict.theta_SkH_SOT.convention.en.includes('F_SOT') &&
                    dict.theta_SkH_SOT.convention.en.includes('\u03b3_h'),
            );
            assert.ok(
                dict.dt_CFL.convention.en.includes('alpha \u2264 0.01') &&
                    dict.dt_CFL.convention.en.includes('FixDt'),
            );
            assert.ok(dict.chart_callen_callen.convention.en.includes('\u03ba(T)'));

            // 5. SQUID Optional Exp. Density cross-check physics & UI wiring
            // For Fe3GaTe2 (M ~ 492.76 g/mol, Z_fu = 2, V_uc = 171.8 A^3), rho_XRD ~ 9.525 g/cm^3
            const sqMatch = expPhysMod.convertExperimentalMagnetization({
                mode: 'unit-cell',
                formula: 'Fe3GaTe2',
                n_mag: 3,
                Z_fu: 2,
                V_uc_A3: 171.8,
                rho_g_cm3: 9.5, // ~0.27% discrepancy vs rho_XRD ~ 9.525 g/cm^3 (<= 2%)
                mu_fu_bohr: 3.54,
            });
            assert.equal(sqMatch.valid, true);
            assert.ok(
                sqMatch.densityDiscrepancyRelative.status === 'ok' &&
                    sqMatch.densityDiscrepancyRelative.value !== null &&
                    sqMatch.densityDiscrepancyRelative.value < 0.02,
            );
            assert.equal(sqMatch.densityDiscrepancyWarning, false);

            const sqMismatch = expPhysMod.convertExperimentalMagnetization({
                mode: 'unit-cell',
                formula: 'Fe3GaTe2',
                n_mag: 3,
                Z_fu: 2,
                V_uc_A3: 171.8,
                rho_g_cm3: 6.82, // ~28.4% discrepancy (> 2%)
                mu_fu_bohr: 3.54,
            });
            assert.equal(sqMismatch.valid, true);
            assert.ok(
                sqMismatch.densityDiscrepancyRelative.status === 'ok' &&
                    sqMismatch.densityDiscrepancyRelative.value !== null &&
                    sqMismatch.densityDiscrepancyRelative.value > 0.02,
            );
            assert.equal(sqMismatch.densityDiscrepancyWarning, true);

            const squidHtml = renderToString(
                h(paramConvMod.LabParamConverters, {
                    store,
                    disclosureMode: 'advanced',
                    activeSubTab: 'squid-converter',
                }),
            ) as string;
            assert.ok(squidHtml.includes('id="cf-sq-rho"'));

            // 6. OVF Converter Basic (3 formats) vs Advanced (5 formats) + Thickness Avg ('z-average') first & default
            const ovfEngineMod = await viteS5.ssrLoadModule('/src/utils/calculator/ovfPost.ts');
            const demoBytes = ovfEngineMod.generateSyntheticSkyrmionOvf2Binary({
                Nx: 16,
                Ny: 16,
                Nz: 2,
                helicityDeg: 0,
                polarity: -1,
            });
            const demoBuf = demoBytes.buffer.slice(
                demoBytes.byteOffset,
                demoBytes.byteOffset + demoBytes.byteLength,
            ) as ArrayBuffer;
            const parsedDemo = ovfEngineMod.parseOvfBuffer(demoBuf, { fileName: 'demo_16x16x2.ovf' });
            assert.equal(parsedDemo.ok, true);

            const ovfBasicHtml = renderToString(
                h(ovfMod.SubLabOvfPost, {
                    store,
                    disclosureMode: 'basic',
                    initialFrame: parsedDemo,
                    initialSliceRendered: true,
                }),
            ) as string;
            const ovfAdvHtml = renderToString(
                h(ovfMod.SubLabOvfPost, {
                    store,
                    disclosureMode: 'advanced',
                    initialFrame: parsedDemo,
                    initialSliceRendered: true,
                }),
            ) as string;
            assert.ok(ovfBasicHtml.includes('data-ovf-export="ovf2-binary4"'));
            assert.ok(ovfBasicHtml.includes('data-ovf-export="ovf2-text"'));
            assert.ok(ovfBasicHtml.includes('data-ovf-export="vti-xml"'));
            assert.equal(ovfBasicHtml.includes('data-ovf-export="ovf1-binary4"'), false);
            assert.equal(ovfBasicHtml.includes('data-ovf-export="vtk-legacy"'), false);
            assert.ok(ovfAdvHtml.includes('data-ovf-export="ovf1-binary4"'));
            assert.ok(ovfAdvHtml.includes('data-ovf-export="vtk-legacy"'));

            const sliceBtnOrder = [...ovfBasicHtml.matchAll(/data-ovf-slice="([^"]+)"/g)].map(
                (m) => m[1],
            );
            assert.deepEqual(sliceBtnOrder, ['z-average', 'bottom', 'middle', 'top']);
            assert.ok(
                /data-ovf-slice="z-average"[^>]*aria-pressed="true"/.test(ovfBasicHtml),
                'Thickness Avg (z-average) must be selected by default in OVF 2D Slice Inspector',
            );

            // 7. A/B Compare & Core views have ZERO Chinese character leaks inside .lang-en spans
            const abHtml = renderToString(
                h(expMod.LabExportsCompare, {
                    store,
                    disclosureMode: 'advanced',
                    committedAstroidPlot: null,
                    activeSubTab: 'ab-compare',
                }),
            ) as string;
            for (const [label, htmlChunk] of [
                ['coreBasic', coreBasicHtml],
                ['coreAdvLeft', coreAdvLeftHtml],
                ['coreAdvRight', coreAdvRightHtml],
                ['multiscale', multiscaleHtml],
                ['squid', squidHtml],
                ['ovfAdv', ovfAdvHtml],
                ['abCompare', abHtml],
            ] as const) {
                const langEnMatches =
                    htmlChunk.match(
                        /<span[^>]*\bclass="lang-en\b[^"]*"[^>]*>([\s\S]*?)<\/span>/g,
                    ) ?? [];
                assert.ok(langEnMatches.length > 0, `Expected .lang-en spans in ${label}`);
                for (const spanHtml of langEnMatches) {
                    const plain = spanHtml.replace(/<[^>]+>/g, '');
                    assert.equal(
                        /[\u4e00-\u9fff]/.test(plain),
                        false,
                        `Chinese character leaked inside .lang-en span in ${label}: '${plain}'`,
                    );
                }
            }

            store.dispose();
        } finally {
            await viteS5.close();
        }
    });

    it('verifies snapshot gammaMode round-trip, Callen-Callen yAxisLabel & vertical crossover line, and zh-CN SVG chart localization', async () => {
        const store = createCalculatorStore();

        // 1. Fresh load snapshot preserves gammaMode = 'mumax3' even after visiting a custom-g preset
        assert.equal(store.gammaMode.value, 'mumax3');
        const snapFresh = store.pinCurrentSnapshot('A', 'Fresh Baseline');
        assert.equal(snapFresh.gammaMode, 'mumax3');

        const pyRes = await store.applyMaterialsPresetCleanAsync('permalloy-300k-mumag-sp4');
        assert.equal(pyRes.ok, true);
        assert.equal(store.gammaMode.value, 'g-factor');

        store.loadSnapshotIntoForm(snapFresh);
        assert.equal(
            store.gammaMode.value,
            'mumax3',
            'Restoring fresh baseline snapshot must restore gammaMode = mumax3 rather than keeping g-factor',
        );

        // Clean preset with g_factor = null (Pt/Co Sampaio 2013) round-trips ready for .mx3 export
        const ptCoRes = await store.applyMaterialsPresetCleanAsync('pt-co-300k-sampaio-2013');
        assert.equal(ptCoRes.ok, true);
        assert.equal(store.gammaMode.value, 'mumax3');
        assert.equal(store.fields.g_factor.siValue.value, null);
        const snapPtCo = store.pinCurrentSnapshot('B', 'Pt/Co Sampaio');
        assert.equal(snapPtCo.gammaMode, 'mumax3');

        await store.applyMaterialsPresetCleanAsync('permalloy-300k-mumag-sp4');
        assert.equal(store.gammaMode.value, 'g-factor');

        store.loadSnapshotIntoForm(snapPtCo);
        assert.equal(store.gammaMode.value, 'mumax3');
        assert.equal(store.promotionReadiness.mx3Codegen.value.ready, true);

        // Legacy v1 snapshot without gammaMode and with g_factor = null falls back to mumax3
        await store.applyMaterialsPresetCleanAsync('permalloy-300k-mumag-sp4');
        assert.equal(store.gammaMode.value, 'g-factor');
        const legacySnapNoGamma = { ...snapPtCo };
        delete (legacySnapNoGamma as { gammaMode?: unknown }).gammaMode;
        store.loadSnapshotIntoForm(legacySnapNoGamma);
        assert.equal(store.gammaMode.value, 'mumax3');
        assert.equal(store.promotionReadiness.mx3Codegen.value.ready, true);

        // 2. Callen-Callen plot yAxisLabel has no '/ kappa(T)' leak and draws vertical kappa-one-tr reference line
        const ccPlot = buildCallenCallenPlot({
            reference: {
                M_s: 376e3,
                A_ex: 7.5e-12,
                K_u1: 2.6e5,
                D_ind: 1.2e-3,
                t: 5e-9,
                demagMode: 'thin-film',
            },
            activeM: 0.85,
        });
        assert.equal(ccPlot.valid, true);
        assert.equal(ccPlot.yAxisLabel, 'Normalized Scaling Ratio');
        assert.equal(ccPlot.yAxisLabel.includes('kappa'), false);
        assert.equal(ccPlot.ariaLabel.includes('kappa'), false);
        assert.equal(ccPlot.series.length, 3);
        assert.ok(ccPlot.yDomain[1] <= 1.05);
        assert.ok(
            ccPlot.referenceLines.some(
                (r) => r.id === 'kappa-one-tr' && r.orientation === 'vertical',
            ),
            'Expected vertical kappa-one-tr reference line when thermal kappa(T) = 1 crossover occurs',
        );

        // 3. SVG plot zh-CN localization & buildActiveParameterSubtitle locale parity
        const { createServer: createViteServer } = await import('vite');
        const viteChart = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false, watch: null },
            ssr: {
                noExternal: [
                    'preact',
                    'preact-render-to-string',
                    '@preact/signals',
                    '@preact/signals-core',
                ],
            },
            appType: 'custom',
        });

        try {
            const chartMod = await viteChart.ssrLoadModule(
                '/src/components/calculator/final/ChartExportLightbox.tsx',
            );
            const finalTypesMod = await viteChart.ssrLoadModule(
                '/src/components/calculator/final/finalTypes.ts',
            );
            const runtimeMod = await viteChart.ssrLoadModule(
                '/src/utils/calculator/runtime.ts',
            );

            const samplePlots = [
                buildDomainWallPlot({ Delta_m: 5e-9, dx_m: 1e-9 }),
                buildDomainWallPlot({ Delta_m: null }),
                buildKittelFmrPlot({ B_Keff_T: 0.45, activeB_ext_T: 0.2 }),
                buildKittelFmrPlot({ B_Keff_T: Number.NaN }),
                buildStonerWohlfarthPlot({ B_Keff_T: 0.45, activeThetaDeg: 30 }),
                buildStonerWohlfarthPlot({ B_Keff_T: 0 }),
                buildStonerWohlfarthAstroidPlot({ B_Keff_T: 0.45 }),
                buildStonerWohlfarthAstroidPlot({ B_Keff_T: 0 }),
                ccPlot,
                buildSkyrmionEnergyPlot({ solverResult: null }),
                buildSkyrmionRadialProfilePlot({ profile: [] }),
            ];

            for (const p of samplePlots) {
                assert.equal(chartMod.localizeSvgPlotForLocale(p, 'en'), p);
                const zhPlot = chartMod.localizeSvgPlotForLocale(p, 'zh-CN');
                assert.ok(
                    /[\u4e00-\u9fff]/.test(zhPlot.title),
                    `Expected Chinese title for ${p.kind}, got '${zhPlot.title}'`,
                );
                assert.ok(
                    /[\u4e00-\u9fff]/.test(zhPlot.xAxisLabel),
                    `Expected Chinese xAxisLabel for ${p.kind}, got '${zhPlot.xAxisLabel}'`,
                );
                assert.ok(
                    /[\u4e00-\u9fff]/.test(zhPlot.yAxisLabel),
                    `Expected Chinese yAxisLabel for ${p.kind}, got '${zhPlot.yAxisLabel}'`,
                );
                if (!p.valid && zhPlot.emptyReason) {
                    assert.ok(
                        /[\u4e00-\u9fff]/.test(zhPlot.emptyReason),
                        `Expected Chinese emptyReason for ${p.kind}, got '${zhPlot.emptyReason}'`,
                    );
                    assert.equal(
                        /[A-Za-z]{4,}\s+[A-Za-z]{4,}/.test(zhPlot.emptyReason),
                        false,
                        `Untranslated English prose leaked in emptyReason for ${p.kind}: '${zhPlot.emptyReason}'`,
                    );
                }
                for (const s of zhPlot.series) {
                    assert.equal(
                        /[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(s.label),
                        false,
                        `Untranslated English prose leaked in series label for ${p.kind}: '${s.label}'`,
                    );
                }
            }

            try {
                runtimeMod.localeSignal.value = 'zh-CN';
                const zhSub = finalTypesMod.buildActiveParameterSubtitle(store) as string;
                assert.ok(
                    zhSub.includes('无限大薄膜') || zhSub.includes('三维棱柱'),
                    `Expected localized demag tag in zh-CN subtitle, got '${zhSub}'`,
                );
                assert.equal(zhSub.includes('Thin-Film'), false);
                assert.equal(zhSub.includes('3D Prism'), false);
            } finally {
                runtimeMod.localeSignal.value = 'en';
            }
            const enSub = finalTypesMod.buildActiveParameterSubtitle(store) as string;
            assert.ok(enSub.includes('Thin-Film') || enSub.includes('3D Prism'));
        } finally {
            await viteChart.close();
            store.dispose();
        }
    });
});

describe('Stage 5-R3 Final Release Polish: Single-Language Meta, SQUID Specific Diagnostics, Module 02 Order & Degree Unity, Dynamics Copy/Sync, .mx3 Gutter & A/B DMI Exclusivity', () => {
    it('emits clean single-language default English meta/OG/JSON-LD descriptions without EN+ZH concatenation while preserving dynamic locale hooks', async () => {
        const fs = await import('node:fs/promises');
        const path = await import('node:path');
        const { PAGES, PAGES_ZH } = await import('../../../config/pages.ts');

        const baseLayoutSrc = await fs.readFile(
            path.join(REPO_ROOT, 'src', 'layouts', 'BaseLayout.astro'),
            'utf8',
        );
        const calcPageSrc = await fs.readFile(
            path.join(REPO_ROOT, 'src', 'pages', 'calculator.astro'),
            'utf8',
        );

        // 1. BaseLayout must NOT concatenate `${description} ${descriptionZh}` into static metaDescription
        assert.equal(
            baseLayoutSrc.includes('`${description} ${descriptionZh}`'),
            false,
            'BaseLayout.astro must not concatenate EN and ZH descriptions into static meta tags',
        );
        assert.ok(
            baseLayoutSrc.includes('const metaDescription = description;'),
            'BaseLayout.astro must default static metaDescription cleanly to single-language English description',
        );
        assert.ok(
            baseLayoutSrc.includes('data-desc-en=') && baseLayoutSrc.includes('data-desc-zh='),
            'BaseLayout.astro must preserve data-desc-en / data-desc-zh attributes for dynamic client locale switching',
        );

        // 2. calculator.astro JSON-LD must use clean single-language pageMeta.description
        assert.equal(
            calcPageSrc.includes('bilingualJsonLdDescription'),
            false,
            'calculator.astro must not concatenate bilingualJsonLdDescription into static JSON-LD',
        );
        assert.ok(calcPageSrc.includes('description: pageMeta.description'));

        // 3. PAGES.calculator.description contains 0 Chinese characters and PAGES_ZH.calculator.description contains Chinese
        assert.equal(/[\u4e00-\u9fff]/.test(PAGES.calculator.description ?? ''), false);
        assert.equal(/[\u4e00-\u9fff]/.test(PAGES_ZH.calculator.description ?? ''), true);
    });

    it('diagnoses exact missing, non-positive, and mode-incompatible SQUID fields (including Huang 2026 Thin-Film A x t mode)', async () => {
        const { createServer: createViteServer } = await import('vite');
        const viteSq = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false, watch: null },
            ssr: {
                noExternal: [
                    'preact',
                    'preact-render-to-string',
                    '@preact/signals',
                    '@preact/signals-core',
                ],
            },
            appType: 'custom',
        });

        try {
            const squidMod = await viteSq.ssrLoadModule(
                '/src/components/calculator/final/SubLabSquidConverter.tsx',
            );
            const describeIssue = squidMod.describeSquidConversionIssue as (
                p: Record<string, unknown>,
            ) => {
                kind: string;
                missingFieldsEn: readonly string[];
                missingFieldsZh: readonly string[];
                message: { en: string; zh: string };
            };

            const baseParams = {
                convMode: 'thin-film',
                magSource: 'mu_atom_bohr',
                magValueDraft: '1.68',
                formulaDraft: 'Fe3GaTe2',
                formulaValid: true,
                formulaReason: null,
                nMagDraft: '3',
                zFuDraft: '2',
                vUcA3Draft: '238.5',
                rhoDraft: '6.82',
                areaMm2Draft: '4.0',
                thickNmDraft: '60',
                useVdwLayers: false,
                isAdvanced: false,
                layerCountDraft: '10',
                monoNmDraft: '0.815',
            };

            // 1. Huang 2026 preset + switching to Thin-Film A x t while magSource is microscopic mu_atom_bohr
            const huangThinFilm = describeIssue(baseParams);
            assert.equal(huangThinFilm.kind, 'thin-film-incompatible-source');
            assert.ok(huangThinFilm.missingFieldsEn.includes('Total dipole moment m [emu]'));
            assert.ok(huangThinFilm.message.en.includes('M_s = m / (A \u00b7 t)'));
            assert.ok(huangThinFilm.message.zh.includes('薄膜样品总磁矩 m [emu]'));
            assert.equal(huangThinFilm.message.en.includes('\u2014'), false);
            assert.equal(huangThinFilm.message.zh.includes('\u2014'), false);

            // 2. Thin-Film A x t with m_total_emu but missing/non-positive Area A and Thickness t
            const missingAreaThick = describeIssue({
                ...baseParams,
                magSource: 'm_total_emu',
                areaMm2Draft: '0',
                thickNmDraft: '-5',
            });
            assert.equal(missingAreaThick.kind, 'missing-required-fields');
            assert.ok(
                missingAreaThick.missingFieldsEn.some((f) => f.includes('Sample Area A')),
            );
            assert.ok(
                missingAreaThick.missingFieldsEn.some((f) => f.includes('Film Thickness t')),
            );
            assert.ok(missingAreaThick.message.zh.includes('薄膜面积 A'));
            assert.ok(missingAreaThick.message.zh.includes('薄膜厚度 t'));

            // 3. Thin-Film vdW layer mode missing layerCount & monolayer thickness
            const missingVdw = describeIssue({
                ...baseParams,
                magSource: 'm_total_emu',
                isAdvanced: true,
                useVdwLayers: true,
                layerCountDraft: '',
                monoNmDraft: '0',
            });
            assert.equal(missingVdw.kind, 'missing-required-fields');
            assert.ok(
                missingVdw.missingFieldsEn.some((f) => f.includes('vdW Layer Count')),
            );
            assert.ok(
                missingVdw.missingFieldsEn.some((f) => f.includes('Monolayer Thickness')),
            );

            // 4. XRD Unit-Cell mode missing Z_fu and V_uc
            const missingUnitCell = describeIssue({
                ...baseParams,
                convMode: 'unit-cell',
                zFuDraft: '',
                vUcA3Draft: '0',
            });
            assert.equal(missingUnitCell.kind, 'missing-required-fields');
            assert.ok(missingUnitCell.missingFieldsEn.some((f) => f.includes('Z_fu')));
            assert.ok(missingUnitCell.missingFieldsEn.some((f) => f.includes('V_uc')));

            // 5. Mass-Density mode missing rho and formula
            const missingRho = describeIssue({
                ...baseParams,
                convMode: 'mass-density',
                rhoDraft: '-1',
                formulaDraft: '',
            });
            assert.equal(missingRho.kind, 'missing-required-fields');
            assert.ok(missingRho.missingFieldsEn.some((f) => f.includes('Mass Density')));
            assert.ok(missingRho.missingFieldsEn.some((f) => f.includes('Chemical Formula')));

            // 6. Direct volume sources (mu0_Ms_T, fourPiMs_G) in unit-cell / mass-density modes still name exact missing Z_fu, V_uc, or rho
            const directVolMissingCell = describeIssue({
                ...baseParams,
                convMode: 'unit-cell',
                magSource: 'mu0_Ms_T',
                zFuDraft: '',
                vUcA3Draft: '0',
            });
            assert.equal(directVolMissingCell.kind, 'missing-required-fields');
            assert.ok(directVolMissingCell.missingFieldsEn.some((f) => f.includes('Z_fu')));
            assert.ok(directVolMissingCell.missingFieldsEn.some((f) => f.includes('V_uc')));

            const directVolMissingRho = describeIssue({
                ...baseParams,
                convMode: 'mass-density',
                magSource: 'fourPiMs_G',
                rhoDraft: '',
            });
            assert.equal(directVolMissingRho.kind, 'missing-required-fields');
            assert.ok(directVolMissingRho.missingFieldsEn.some((f) => f.includes('Mass Density')));

            // 7. Multilayer stack string (e.g. 'Pt/Fe3GaTe2') does not block Thin-Film A x t diagnostics or hide 1-click m_total_emu action
            const stackNameThinFilmIncompatible = describeIssue({
                ...baseParams,
                convMode: 'thin-film',
                magSource: 'mu_atom_bohr',
                formulaDraft: 'Pt/Fe3GaTe2',
                formulaValid: false,
            });
            assert.equal(stackNameThinFilmIncompatible.kind, 'thin-film-incompatible-source');

            const stackNameThinFilmMissingArea = describeIssue({
                ...baseParams,
                convMode: 'thin-film',
                magSource: 'm_total_emu',
                formulaDraft: 'Pt/Fe3GaTe2',
                formulaValid: false,
                areaMm2Draft: '0',
            });
            assert.equal(stackNameThinFilmMissingArea.kind, 'missing-required-fields');
            assert.ok(
                stackNameThinFilmMissingArea.missingFieldsEn.some((f) =>
                    f.includes('Sample Area A'),
                ),
            );
        } finally {
            await viteSq.close();
        }
    });

    it('enforces single-channel DMI exclusivity & mismatch warnings in A/B Compare, Module 02 order & degree unity, Dynamics copy/sync, Lattice external (i), .mx3 line gutter, and MaterialsModal bilingual purity', async () => {
        const { createServer: createViteServer } = await import('vite');
        const viteR3 = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false, watch: null },
            ssr: {
                noExternal: [
                    'preact',
                    'preact-render-to-string',
                    '@preact/signals',
                    '@preact/signals-core',
                ],
            },
            appType: 'custom',
        });

        try {
            const { h } = await viteR3.ssrLoadModule('preact');
            const { render: renderToString } = await viteR3.ssrLoadModule(
                'preact-render-to-string',
            );
            const storeMod = await viteR3.ssrLoadModule('/src/utils/calculator/storeCore.ts');
            const expMod = await viteR3.ssrLoadModule(
                '/src/components/calculator/final/LabExportsCompare.tsx',
            );
            const plotsMod = await viteR3.ssrLoadModule(
                '/src/components/calculator/final/LabPlotsSolvers.tsx',
            );
            const topoMod = await viteR3.ssrLoadModule(
                '/src/components/calculator/final/SubLabTopology2D.tsx',
            );
            const dynMod = await viteR3.ssrLoadModule(
                '/src/components/calculator/final/LabDynamicsSpintronics.tsx',
            );
            const multiMod = await viteR3.ssrLoadModule(
                '/src/components/calculator/final/SubLabMultiscale.tsx',
            );
            const mx3AuditMod = await viteR3.ssrLoadModule(
                '/src/components/calculator/final/SubLabMx3Audit.tsx',
            );
            const modalMod = await viteR3.ssrLoadModule(
                '/src/components/calculator/final/FinalMaterialsModal.tsx',
            );

            // 1. Single-channel DMI exclusivity & cross-column DMI symmetry mismatch in A/B Compare
            const dualSanitized = expMod.enforceSingleChannelAbParams({
                label: 'Dual DMI Script',
                M_s: 580e3,
                A_ex: 15e-12,
                K_u1: 800e3,
                D_ind: 1.5e-3,
                D_bulk: 0.9e-3,
                t: 1e-9,
                alpha: 0.02,
            });
            assert.equal(dualSanitized.activeDmiChannel, 'D_ind');
            assert.equal(dualSanitized.params.D_ind, 1.5e-3);
            assert.equal(dualSanitized.params.D_bulk, 0);
            assert.equal(dualSanitized.dualDmiZeroedChannel, 'D_bulk');

            const bulkModel = expMod.buildAbUiModel(
                {
                    label: 'FeGe B20',
                    M_s: 384e3,
                    A_ex: 8.78e-12,
                    K_u1: 0,
                    D_ind: 0,
                    D_bulk: 1.58e-3,
                    t: 20e-9,
                    alpha: 0.05,
                },
                'engineering',
            );
            const neelModel = expMod.buildAbUiModel(dualSanitized.params, 'engineering');
            assert.equal(bulkModel.activeDmiChannel, 'D_bulk');
            assert.equal(neelModel.activeDmiChannel, 'D_ind');
            assert.equal(expMod.detectAbDmiSymmetryMismatch(neelModel, bulkModel), true);
            assert.equal(expMod.detectAbDmiSymmetryMismatch(neelModel, neelModel), false);

            const store = storeMod.createCalculatorStoreCore();
            await store.commitTier2TopologyAsync();

            // Pin Slot A as interfacial D_ind and Slot B as bulk D_bulk to verify SSR mismatch banner & exclusive inputs
            store.setActiveDmiSymmetry('interfacial');
            store.fields.D_ind.setSiValue(1.5e-3);
            store.pinCurrentSnapshot('A', 'Interfacial Slot A');
            store.setActiveDmiSymmetry('bulk');
            store.fields.D_bulk.setSiValue(1.58e-3);
            store.pinCurrentSnapshot('B', 'Bulk Slot B');

            const abMismatchHtml = renderToString(
                h(expMod.LabExportsCompare, {
                    store,
                    disclosureMode: 'advanced',
                    committedAstroidPlot: null,
                    activeSubTab: 'ab-compare',
                }),
            ) as string;
            assert.ok(
                abMismatchHtml.includes('data-ab-dmi-mismatch="true"'),
                'Expected cross-column DMI symmetry mismatch warning banner when Slot A is D_ind and Slot B is D_bulk',
            );
            assert.equal(abMismatchHtml.includes('data-ab-input="A-D_ind"'), true);
            assert.equal(abMismatchHtml.includes('data-ab-input="A-D_bulk"'), false);
            assert.equal(abMismatchHtml.includes('data-ab-input="B-D_bulk"'), true);
            assert.equal(abMismatchHtml.includes('data-ab-input="B-D_ind"'), false);
            // Disambiguated directional A/B button labels
            assert.ok(abMismatchHtml.includes('Pull Core \u2192 Slot A'));
            assert.ok(abMismatchHtml.includes('从主计算器读入方案 A'));
            assert.ok(abMismatchHtml.includes('Revert to Saved A'));
            assert.ok(abMismatchHtml.includes('还原已存快照 A'));
            assert.ok(abMismatchHtml.includes('Apply Slot A \u2192 Core'));
            assert.ok(abMismatchHtml.includes('将方案 A 写入主计算器 \u2192'));

            // 2. Module 02 sub-tab ordering: 01 plots-1d (default), 02 skyrmion-solver, 03 topology-2d
            const plotsDefaultHtml = renderToString(
                h(plotsMod.LabPlotsSolvers, {
                    store,
                    disclosureMode: 'basic',
                    committedAstroidPlot: null,
                    onCommitAstroidPlot: () => {},
                }),
            ) as string;
            const subTabIds = [
                ...plotsDefaultHtml.matchAll(/id="cf-subtab-([^"]+)"/g),
            ].map((m) => m[1]);
            assert.deepEqual(subTabIds, ['plots-1d', 'skyrmion-solver', 'topology-2d']);
            assert.ok(
                plotsDefaultHtml.includes('id="cf-subpanel-plots-1d"'),
                'Module 02 must open 01 1D Analytical Curves by default',
            );

            // 3. Unified degree labels (°) & explicit units on Helicity Offset (°) and Characteristic Radius (nm)
            const topoAdvHtml = renderToString(
                h(topoMod.SubLabTopology2D, {
                    store,
                    disclosureMode: 'advanced',
                }),
            ) as string;
            assert.ok(topoAdvHtml.includes('Skyrmionium (360\u00b0)'));
            assert.ok(topoAdvHtml.includes('斯格明子偶 (360\u00b0)'));
            assert.ok(topoAdvHtml.includes('Target Skyrmion (540\u00b0)'));
            assert.ok(topoAdvHtml.includes('靶状斯格明子 (540\u00b0)'));
            assert.ok(topoAdvHtml.includes('k\u00b7180\u00b0'));
            assert.ok(topoAdvHtml.includes('90\u00b0 (Meron)'));
            assert.ok(topoAdvHtml.includes('Helicity Offset Angle (\u00b0)'));
            assert.ok(topoAdvHtml.includes('螺旋度偏移角 (\u00b0)'));
            assert.ok(topoAdvHtml.includes('Characteristic Texture Radius (nm)'));
            assert.ok(topoAdvHtml.includes('自旋织构特征半径 (nm)'));
            for (const forbiddenRadianLabel of ['(2\u03c0)', '(3\u03c0)', '(k\u03c0)', '(\u03c0/2)', 'k\u00b7\u03c0']) {
                assert.equal(
                    topoAdvHtml.includes(forbiddenRadianLabel),
                    false,
                    `Unexpected mixed radian label ${forbiddenRadianLabel} in SubLabTopology2D`,
                );
            }

            // 4. Dynamics & Spintronics copy symmetry, OT toggle cleanup, and MTJ Fixed-Layer Position translation
            store.enableMtj.value = true;
            const dynAdvHtml = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store,
                    disclosureMode: 'advanced',
                    activeSubTab: 'spintronics',
                }),
            ) as string;
            assert.ok(
                dynAdvHtml.includes(
                    '界面自旋轨道力矩 (SOT)、垂直 MTJ Slonczewski 自旋转移力矩 (STT) 与高级通道',
                ),
            );
            assert.equal(dynAdvHtml.includes('默认折叠'), false);
            assert.equal(dynAdvHtml.includes('OT: Off (Collapsed)'), false);
            assert.ok(dynAdvHtml.includes('OT: Off'));
            assert.ok(dynAdvHtml.includes('OT: 关'));
            assert.equal(dynAdvHtml.includes('>Stack:<'), false);
            assert.ok(dynAdvHtml.includes('Fixed-Layer Position (vs Free Layer):'));
            assert.ok(dynAdvHtml.includes('固定参考层叠层位置（相对自由层）:'));
            assert.ok(dynAdvHtml.includes('顶层 (自由层上方)'));
            assert.ok(dynAdvHtml.includes('底层 (自由层下方)'));

            // 5. Multiscale Lattice Mapping: (i) triggers sit strictly OUTSIDE <button data-multiscale-dmi-target="...">
            const multiscaleHtml = renderToString(
                h(multiMod.SubLabMultiscale, {
                    store,
                    disclosureMode: 'advanced',
                }),
            ) as string;
            const dmiTargetButtons =
                multiscaleHtml.match(
                    /<button[^>]*data-multiscale-dmi-target="[^"]+"[^>]*>[\s\S]*?<\/button>/g,
                ) ?? [];
            assert.equal(dmiTargetButtons.length, 2);
            for (const btnHtml of dmiTargetButtons) {
                assert.equal(
                    btnHtml.includes('data-info-trigger'),
                    false,
                    `(i) trigger must sit strictly outside Target D_ind / D_bulk <button>, got: ${btnHtml}`,
                );
            }

            // 6. .mx3 Static Audit: 1-based physical line-number gutter + soft-wrap default + edit-mode toggle
            const mx3AuditHtml = renderToString(
                h(mx3AuditMod.SubLabMx3Audit, {
                    store,
                    disclosureMode: 'basic',
                    importedMx3State: null,
                }),
            ) as string;
            assert.ok(mx3AuditHtml.includes('data-mx3-line-gutter'));
            assert.ok(mx3AuditHtml.includes('data-mx3-editor-mode="softwrap-numbered"'));
            assert.equal(mx3AuditHtml.includes('wrap="off"'), false);
            assert.ok(mx3AuditHtml.includes('data-action="toggle-mx3-soft-wrap"'));

            // 7. Pushing a D_bulk-selected A/B slot (even with D_bulk === 0 or null) to Core preserves bulk symmetry in Core
            const zeroBulkSlot = expMod.buildAbUiModel(
                {
                    label: 'Bulk Zero Test',
                    M_s: 384e3,
                    A_ex: 8.78e-12,
                    K_u1: 0,
                    D_ind: 0,
                    D_bulk: 0,
                    t: 20e-9,
                    alpha: 0.05,
                },
                'engineering',
                null,
                'D_bulk',
            );
            assert.equal(zeroBulkSlot.activeDmiChannel, 'D_bulk');
            store.setActiveDmiSymmetry('interfacial');
            await expMod.applyAbSlotModelToCoreAsync(store, zeroBulkSlot);
            assert.equal(store.activeDmiSymmetry.value, 'bulk');

            // 8. FinalMaterialsModal bilingual purity check across rendered Featured Preset cards (.lang-en & .lang-zh)
            const modalHtml = renderToString(
                h(modalMod.FinalMaterialsModal, {
                    open: true,
                    onClose: () => {},
                    store,
                }),
            ) as string;
            const modalLangEnSpans =
                modalHtml.match(
                    /<span[^>]*\bclass="lang-en\b[^"]*"[^>]*>([\s\S]*?)<\/span>/g,
                ) ?? [];
            const modalLangZhSpans =
                modalHtml.match(
                    /<span[^>]*\bclass="lang-zh\b[^"]*"[^>]*>([\s\S]*?)<\/span>/g,
                ) ?? [];
            assert.ok(modalLangEnSpans.length > 0);
            assert.ok(modalLangZhSpans.length > 0);
            for (const spanHtml of modalLangEnSpans) {
                const plain = spanHtml.replace(/<[^>]+>/g, '');
                assert.equal(
                    /[\u4e00-\u9fff]/.test(plain),
                    false,
                    `Chinese character leaked inside .lang-en span in FinalMaterialsModal: '${plain}'`,
                );
                assert.equal(plain.includes('\u2014'), false);
            }
            for (const spanHtml of modalLangZhSpans) {
                const plain = spanHtml.replace(/<[^>]+>/g, '');
                assert.equal(plain.includes('\u2014'), false);
            }

            store.dispose();
        } finally {
            await viteR3.close();
        }
    });
});

describe('Stage 6 Final Calculator Polish & Whole-Site Release Regressions', () => {
    it('keeps 0 as 0 across all +/- sign-flip states (blurred, focused, +0, -0, Unicode minus/en-dash, 0.0, 0 with unit) while preserving empty-field pre-sign', () => {
        for (const zeroText of [
            '0',
            '+0',
            '-0',
            '\u22120',
            '\u20130',
            '\uff0b0',
            '0.0',
            '-0.00',
            '\u22120.00',
            '+0e0',
            '0e-3',
            '\u22120e\u22123',
        ]) {
            assert.equal(
                flipDraftStringSign(zeroText),
                '0',
                `Expected flipDraftStringSign('${zeroText}') === '0'`,
            );
        }
        assert.equal(flipDraftStringSign('\u2212'), '');
        assert.equal(flipDraftStringSign('\u2013'), '');
        assert.equal(flipDraftStringSign('\uff0b'), '');
        assert.equal(flipDraftStringSign('0 mT'), '0 mT');
        assert.equal(flipDraftStringSign('-0 mT'), '0 mT');
        assert.equal(flipDraftStringSign('\u22120 mT'), '0 mT');
        assert.equal(flipDraftStringSign('12.5'), '-12.5');
        assert.equal(flipDraftStringSign('-12.5'), '12.5');
        assert.equal(flipDraftStringSign('\u221212.5'), '12.5');
        assert.equal(flipDraftStringSign('\u20131.57 mJ/m\u00b2'), '1.57 mJ/m\u00b2');
        assert.equal(flipDraftStringSign('+12.5'), '-12.5');

        const unitMode = signal<'engineering' | 'si'>('engineering');
        for (const fk of PRIMARY_SIGNED_CALCULATOR_FIELDS) {
            const ctrl = createNumericFieldController({
                fieldKey: fk,
                initialSiValue: 0,
                unitSystem: unitMode,
            });
            // Blurred zero sign-flip
            ctrl.flipSign();
            assert.equal(ctrl.displayText.value, '0', `${fk} blurred 0 flip must remain '0'`);
            assert.equal(ctrl.siValue.value, 0);
            assert.equal(Object.is(ctrl.siValue.value, -0), false);
            assert.equal(ctrl.validationError.value, null);

            // Focused zero sign-flip (including '0.00' and Unicode minus '−0')
            ctrl.onFocus();
            ctrl.onInput(fk === 'm' ? '\u22120' : '\u22120.00');
            ctrl.flipSign();
            assert.equal(ctrl.displayText.value, '0', `${fk} focused 0 flip must normalize to '0'`);
            assert.equal(ctrl.siValue.value, 0);
            assert.equal(ctrl.validationError.value, null);

            // Pasted Unicode minus non-zero value flips cleanly without '-−' syntax error
            ctrl.onInput(fk === 'm' ? '\u22122' : '\u22123.5');
            assert.equal(ctrl.validationError.value, null);
            ctrl.flipSign();
            assert.equal(ctrl.validationError.value, null);
            assert.ok((ctrl.siValue.value ?? 0) > 0, `${fk} Unicode negative must flip positive`);
            ctrl.onBlur();
        }
    });

    it('verifies Thiele relocation to Module 03 Advanced Mode, (R_Sk, w) <-> (c, w) double-soliton parity, and Galilean compensation', async () => {
        const { createServer: createViteServer } = await import('vite');
        const viteS6 = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false, watch: null },
            ssr: {
                noExternal: [
                    'preact',
                    'preact-render-to-string',
                    '@preact/signals',
                    '@preact/signals-core',
                ],
            },
            appType: 'custom',
        });

        try {
            const { h } = await viteS6.ssrLoadModule('preact');
            const { render: renderToString } = await viteS6.ssrLoadModule(
                'preact-render-to-string',
            );
            const storeMod = await viteS6.ssrLoadModule('/src/utils/calculator/storeCore.ts');
            const plotsMod = await viteS6.ssrLoadModule(
                '/src/components/calculator/final/LabPlotsSolvers.tsx',
            );
            const dynMod = await viteS6.ssrLoadModule(
                '/src/components/calculator/final/LabDynamicsSpintronics.tsx',
            );

            // 1. Exact analytical (R_Sk, w) -> (c, w) bijection & domain boundary checks
            const resolveProfile = dynMod.resolveThieleProfileFromRadiusAndWidth as (
                rSkM: number,
                wM: number,
            ) => {
                valid: boolean;
                domainViolated: boolean;
                cMeters: number;
                wMeters: number;
                minRadiusForWidthMeters: number;
                maxWidthForRadiusMeters: number;
            };

            for (const [cTrue, wTrue] of [
                [0, 6e-9],
                [4.2e-9, 5.5e-9],
                [18.5e-9, 4.8e-9],
                [250e-9, 6.0e-9],
            ] as const) {
                const hw = 0.5 * wTrue;
                const x = cTrue / hw;
                const rSk = x > 20 ? cTrue : hw * Math.asinh(Math.cosh(x));
                const inv = resolveProfile(rSk, wTrue);
                assert.equal(inv.valid, true);
                assert.equal(inv.domainViolated, false);
                assert.ok(
                    Math.abs(inv.cMeters - cTrue) <= 1e-12 * Math.max(1e-9, cTrue),
                    `Expected c=${cTrue}, got ${inv.cMeters}`,
                );
            }

            // Violating w > 2 * R_Sk / asinh(1) (~2.269 * R_Sk) flags domainViolated = true
            const tooWide = resolveProfile(5e-9, 15e-9);
            assert.equal(tooWide.valid, false);
            assert.equal(tooWide.domainViolated, true);
            assert.equal(resolveProfile(0, 5e-9).valid, false);
            assert.equal(resolveProfile(-5e-9, 5e-9).valid, false);
            assert.equal(resolveProfile(Number.NaN, 5e-9).valid, false);

            // 2. Numerical parity of Thiele Hall angles & velocities between direct (c, w) and inverted (R_Sk, w)
            const cSolved = 14.35e-9;
            const wSolved = 5.12e-9;
            const rSolved = 0.5 * wSolved * Math.asinh(Math.cosh((2 * cSolved) / wSolved));
            const invSolved = resolveProfile(rSolved, wSolved);
            assert.equal(invSolved.valid, true);

            const sotRes = await runSotAsync({
                M_s: 5.8e5,
                t_FM: 0.4e-9,
                J: 1.0e11,
                theta_SH: 0.08,
            });
            const zlRes = await runZhangLiAsync({
                M_s: 5.8e5,
                J: 1.0e11,
                Pol: 0.5,
                xi: 0.05,
                gamma: { mode: 'mumax3' },
            });
            assert.ok(sotRes.valid && zlRes.valid);

            const thieleDirect = await runSkyrmionThieleAsync({
                c: cSolved,
                w: wSolved,
                polarity: -1,
                gamma_h: 0,
                alpha: 0.3,
                gamma: { mode: 'mumax3' },
                B_DL_sot: sotRes.B_DL.value!,
                u_LLG_stt: zlRes.u_LLG.value!,
                xi_stt: 0.05,
            });
            const thieleFromRW = await runSkyrmionThieleAsync({
                c: invSolved.cMeters,
                w: invSolved.wMeters,
                polarity: -1,
                gamma_h: 0,
                alpha: 0.3,
                gamma: { mode: 'mumax3' },
                B_DL_sot: sotRes.B_DL.value!,
                u_LLG_stt: zlRes.u_LLG.value!,
                xi_stt: 0.05,
            });
            assert.ok(thieleDirect.valid && thieleFromRW.valid);
            assert.ok(
                Math.abs((thieleDirect.D_xx.value ?? 0) - (thieleFromRW.D_xx.value ?? 0)) < 1e-11,
            );
            assert.ok(
                Math.abs(
                    (thieleDirect.theta_SkH_SOT_deg.value ?? 0) -
                        (thieleFromRW.theta_SkH_SOT_deg.value ?? 0),
                ) < 1e-11,
            );
            assert.ok(
                Math.abs(
                    (thieleDirect.v_SOT_mag.value ?? 0) - (thieleFromRW.v_SOT_mag.value ?? 0),
                ) < 1e-11,
            );

            // Galilean compensation xi === alpha -> theta_SkH_STT === 0 deg identically
            const thieleGalilean = await runSkyrmionThieleAsync({
                c: cSolved,
                w: wSolved,
                polarity: -1,
                gamma_h: 0,
                alpha: 0.12,
                gamma: { mode: 'mumax3' },
                u_LLG_stt: 45,
                xi_stt: 0.12,
            });
            assert.equal(thieleGalilean.theta_SkH_STT_deg.value, 0);
            assert.ok(Math.abs((thieleGalilean.v_STT_mag.value ?? 0) - 45) < 1e-12);

            // 3. SSR verification: Thiele removed from Module 02 Skyrmion Solver, present in Module 03 Spin Torques Advanced
            const store = storeMod.createCalculatorStoreCore();
            const plotsAdvSkHtml = renderToString(
                h(plotsMod.LabPlotsSolvers, {
                    store,
                    disclosureMode: 'advanced',
                    committedAstroidPlot: null,
                    onCommitAstroidPlot: () => {},
                    activeSubTab: 'skyrmion-solver',
                }),
            ) as string;
            assert.equal(
                plotsAdvSkHtml.includes('data-skyrmion-thiele"'),
                false,
                'Thiele panel must be removed from Module 02 Skyrmion Variational Solver',
            );

            const dynBasicHtml = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store,
                    disclosureMode: 'basic',
                    activeSubTab: 'spintronics',
                    onJumpToSkyrmionSolver: () => {},
                }),
            ) as string;
            assert.equal(
                dynBasicHtml.includes('data-skyrmion-thiele'),
                false,
                'Thiele panel must stay hidden in Module 03 Basic Mode',
            );

            const dynAdvAllOffHtml = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store,
                    disclosureMode: 'advanced',
                    activeSubTab: 'spintronics',
                    onJumpToSkyrmionSolver: () => {},
                }),
            ) as string;
            assert.equal(
                dynAdvAllOffHtml.includes('data-skyrmion-thiele'),
                false,
                'Thiele panel must remain hidden in Module 03 Advanced Mode when no Thiele-driving torque is enabled',
            );

            store.enableSot.value = true;
            const dynAdvHtml = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store,
                    disclosureMode: 'advanced',
                    activeSubTab: 'spintronics',
                    onJumpToSkyrmionSolver: () => {},
                }),
            ) as string;
            assert.ok(
                dynAdvHtml.includes('data-skyrmion-thiele'),
                'Thiele panel must render in Module 03 (01 Spin Torques) Advanced Mode when SOT is enabled',
            );
            assert.ok(dynAdvHtml.includes('data-thiele-channels="sot"'));
            assert.ok(dynAdvHtml.includes('data-thiele-input="R_Sk"'));
            assert.ok(dynAdvHtml.includes('data-thiele-input="w"'));
            assert.ok(dynAdvHtml.includes('data-action="jump-thiele-to-skyrmion-solver"'));

            // 4. Stale-solve guard: mutating polarity or material parameters after Module 02 solve
            // must downgrade data-thiele-profile-source from "solved" to "editable" (never lie that stale branch is synced)
            const storeWithSolved = storeMod.createCalculatorStoreCore({
                workerOptions: {
                    workerFactory: () => {
                        const port = {
                            onmessage: null as ((ev: { data: unknown }) => void) | null,
                            onerror: null,
                            terminate(): void {},
                            postMessage(msg: { requestId: number; type: string }): void {
                                if (msg.type !== 'solve') return;
                                const branch = {
                                    branchKind: 'dmi-small',
                                    R_Sk: 7.48e-9,
                                    c: 7.1e-9,
                                    w: 8.443e-9,
                                    gamma_h: 0,
                                    helicityLabel: 'outward-neel',
                                    energy: {
                                        exchange: 12.6,
                                        dmi: -18.2,
                                        anisotropy: 5.1,
                                        zeeman: 0,
                                        magnetostatic: -1.5,
                                        totalDimless: -2.0,
                                        totalJ: -1.2e-20,
                                        totalKBT300: -2.9,
                                    },
                                };
                                port.onmessage?.({
                                    data: {
                                        type: 'result',
                                        requestId: msg.requestId,
                                        primaryBranchIndex: 0,
                                        result: {
                                            status: 'single',
                                            minima: [branch],
                                            barriers: [],
                                            energyLandscape: [],
                                            warnings: [],
                                        },
                                        branchProfiles: [[]],
                                        elapsedMs: 1.2,
                                    },
                                });
                            },
                        };
                        return port;
                    },
                },
            });
            storeWithSolved.fields.D_ind.setSiValue(3.0e-3);
            storeWithSolved.enableSot.value = true;
            await storeWithSolved.commitTier2SkyrmionAsync();
            assert.equal(storeWithSolved.skyrmionStaleGuard.isStale.value, false);

            const freshSolvedHtml = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store: storeWithSolved,
                    disclosureMode: 'advanced',
                    activeSubTab: 'spintronics',
                    onJumpToSkyrmionSolver: () => {},
                }),
            ) as string;
            assert.ok(
                freshSolvedHtml.includes('data-thiele-profile-source="solved"'),
                'Freshly solved Module 02 branch must bind as solved in Module 03 Thiele panel',
            );

            // Flipping core polarity p (-1 -> +1) marks skyrmionStaleGuard stale -> Thiele must immediately drop "solved"
            storeWithSolved.skyrmionPolarity.value = 1;
            assert.equal(storeWithSolved.skyrmionStaleGuard.isStale.value, true);
            const staleAfterFlipHtml = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store: storeWithSolved,
                    disclosureMode: 'advanced',
                    activeSubTab: 'spintronics',
                    onJumpToSkyrmionSolver: () => {},
                }),
            ) as string;
            assert.ok(
                staleAfterFlipHtml.includes('data-thiele-profile-source="editable"'),
                'Stale Module 02 branch after polarity/material change must revert to editable source',
            );
            assert.ok(staleAfterFlipHtml.includes('Stale Solve'));

            storeWithSolved.dispose();
            store.dispose();
        } finally {
            await viteS6.close();
        }
    });

    it('verifies Core sigma_DW single-line Chinese label, zero duplicate Advanced DMI selector, Lattice shared D_ind/D_bulk (i), and formula-first J_ij prompt', async () => {
        const { createServer: createViteServer } = await import('vite');
        const viteUi = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false, watch: null },
            ssr: {
                noExternal: [
                    'preact',
                    'preact-render-to-string',
                    '@preact/signals',
                    '@preact/signals-core',
                ],
            },
            appType: 'custom',
        });

        try {
            const { h } = await viteUi.ssrLoadModule('preact');
            const { render: renderToString } = await viteUi.ssrLoadModule(
                'preact-render-to-string',
            );
            const storeMod = await viteUi.ssrLoadModule('/src/utils/calculator/storeCore.ts');
            const coreViewMod = await viteUi.ssrLoadModule(
                '/src/components/calculator/final/CoreDesignView.tsx',
            );
            const coreAdvMod = await viteUi.ssrLoadModule(
                '/src/components/calculator/final/CoreAdvancedDrawers.tsx',
            );
            const multiMod = await viteUi.ssrLoadModule(
                '/src/components/calculator/final/SubLabMultiscale.tsx',
            );

            const store = storeMod.createCalculatorStoreCore();
            const coreHtml = renderToString(
                h(coreViewMod.CoreDesignView, {
                    store,
                    disclosureMode: 'basic',
                    onSelectTab: () => {},
                }),
            ) as string;
            assert.ok(coreHtml.includes('手性畴壁能'));
            assert.equal(coreHtml.includes('计入 DMI 的手性畴壁能'), false);

            const advLeftHtml = renderToString(
                h(coreAdvMod.CoreAdvancedDrawers, {
                    side: 'left',
                    store,
                    showDelta: false,
                    onSelectTab: () => {},
                }),
            ) as string;
            assert.equal(
                advLeftHtml.includes('data-dmi-channel'),
                false,
                'Duplicate DMI symmetry selector must be removed from CoreAdvancedDrawers',
            );
            assert.equal(advLeftHtml.includes('有效 DMI 对称性 (互斥单通道)'), false);

            const multiHtml = renderToString(
                h(multiMod.SubLabMultiscale, {
                    store,
                    disclosureMode: 'advanced',
                }),
            ) as string;
            // Single shared (i) trigger placed strictly outside the segmented Target D_ind / Target D_bulk buttons
            const sharedDmiTargetTriggers =
                multiHtml.match(/data-info-trigger="in_dmi_symmetry"/g) ?? [];
            assert.equal(sharedDmiTargetTriggers.length, 1);
            assert.equal(multiHtml.includes('data-info-trigger="in_D_ind"'), false);
            assert.equal(multiHtml.includes('data-info-trigger="in_D_bulk"'), false);
            const dmiTargetButtons =
                multiHtml.match(
                    /<button[^>]*data-multiscale-dmi-target="[^"]+"[^>]*>[\s\S]*?<\/button>/g,
                ) ?? [];
            assert.equal(dmiTargetButtons.length, 2);
            for (const btnHtml of dmiTargetButtons) {
                assert.equal(btnHtml.includes('data-info-trigger'), false);
            }

            // Concise formula-first J_ij prompt verified against multiscale.ts (J_ij > 0 ferromagnetic)
            assert.ok(multiHtml.includes('data-jij-convention-hint="half-sum"'));
            assert.ok(multiHtml.includes('ferromagnetic, single-counted bond'));
            assert.ok(multiHtml.includes('为铁磁，单计键'));
            assert.equal(multiHtml.includes('Active Coupling Input Rule'), false);

            // Zero Chinese leaks inside .lang-en spans
            const langEnSpans =
                multiHtml.match(
                    /<span[^>]*\bclass="lang-en\b[^"]*"[^>]*>([\s\S]*?)<\/span>/g,
                ) ?? [];
            for (const spanHtml of langEnSpans) {
                const plain = spanHtml.replace(/<[^>]+>/g, '');
                assert.equal(
                    /[\u4e00-\u9fff]/.test(plain),
                    false,
                    `Chinese character leaked inside .lang-en span in SubLabMultiscale: '${plain}'`,
                );
            }

            store.dispose();
        } finally {
            await viteUi.close();
        }
    });

    it('verifies .mx3 logical-line soft-wrap parity across Module 04 & Module 05 and Unicode kappa(T) = 1 in English Callen-Callen SVG', async () => {
        // 1. English Callen-Callen SVG uses Unicode 'κ(T) = 1' and 'κ = 1 (...)' (zero ASCII 'kappa(T) = 1')
        const ccPlot = buildCallenCallenPlot({
            reference: {
                M_s: 376e3,
                A_ex: 7.5e-12,
                K_u1: 2.6e5,
                D_ind: 1.2e-3,
                t: 5e-9,
                demagMode: 'thin-film',
            },
            activeM: 0.85,
        });
        assert.equal(ccPlot.valid, true);
        const kappaRefLine = ccPlot.referenceLines.find((r) => r.id === 'kappa-one-tr');
        assert.ok(kappaRefLine, 'Expected kappa-one-tr vertical crossover line');
        assert.equal(kappaRefLine.label, '\u03ba(T) = 1');
        const kappaMarker = ccPlot.markers.find((m) => m.id === 'kappa-crossover');
        assert.ok(kappaMarker?.label?.startsWith('\u03ba = 1 '));
        const enSvg = renderSvgPlotToString(ccPlot, { includeHeaderAndLegend: true });
        assert.ok(enSvg.includes('\u03ba(T) = 1'));
        assert.equal(enSvg.includes('kappa(T) = 1'), false);

        // 2. SoftWrapLogicalCodeView & splitLogicalCodeLines parity across Module 04 Audit & Module 05 Exports
        const { createServer: createViteServer } = await import('vite');
        const viteMx3 = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false, watch: null },
            ssr: {
                noExternal: [
                    'preact',
                    'preact-render-to-string',
                    '@preact/signals',
                    '@preact/signals-core',
                ],
            },
            appType: 'custom',
        });

        try {
            const { h } = await viteMx3.ssrLoadModule('preact');
            const { render: renderToString } = await viteMx3.ssrLoadModule(
                'preact-render-to-string',
            );
            const primMod = await viteMx3.ssrLoadModule(
                '/src/components/calculator/final/FinalPrimitives.tsx',
            );
            const storeMod = await viteMx3.ssrLoadModule('/src/utils/calculator/storeCore.ts');
            const auditMod = await viteMx3.ssrLoadModule(
                '/src/components/calculator/final/SubLabMx3Audit.tsx',
            );
            const expMod = await viteMx3.ssrLoadModule(
                '/src/components/calculator/final/LabExportsCompare.tsx',
            );
            const dynMod = await viteMx3.ssrLoadModule(
                '/src/components/calculator/final/LabDynamicsSpintronics.tsx',
            );
            const lazyMod = await viteMx3.ssrLoadModule(
                '/src/utils/calculator/lazyEngines.ts',
            );

            const splitLines = primMod.splitLogicalCodeLines as (raw: string) => readonly string[];
            assert.deepEqual(splitLines(''), ['']);
            assert.deepEqual(splitLines('a\nb\nc'), ['a', 'b', 'c']);
            assert.deepEqual(splitLines('a\r\nb\r\nc\r\n'), ['a', 'b', 'c', '']);

            const demo19Lines = [
                '// line 1 with very long inline comment '.repeat(4),
                ...Array.from({ length: 17 }, (_, i) => `param_${i + 2} = ${i + 2}`),
                '',
            ].join('\n');
            assert.equal(splitLines(demo19Lines).length, 19);

            const store = storeMod.createCalculatorStoreCore();
            const auditHtml = renderToString(
                h(auditMod.SubLabMx3Audit, {
                    store,
                    disclosureMode: 'basic',
                    importedMx3State: {
                        ok: true,
                        fileName: 'demo19.mx3',
                        script: demo19Lines,
                        report: null,
                        appliedSummary: ['Msat'],
                        recommendations: [],
                        message: { en: 'Imported', zh: '已导入' },
                    },
                }),
            ) as string;
            assert.ok(auditHtml.includes('data-mx3-softwrap-shell'));
            assert.ok(auditHtml.includes('data-mx3-stretch-desktop="true"'));
            assert.ok(auditHtml.includes('cf-mx3-audit-left-col'));
            assert.ok(auditHtml.includes('cf-mx3-audit-editor-slot'));
            assert.ok(auditHtml.includes('cf-mx3-stretch-xl'));
            assert.ok(auditHtml.includes('cf-mx3-stretch-viewport'));
            assert.ok(auditHtml.includes('data-logical-line-count="19"'));
            const physicalRows = auditHtml.match(/data-mx3-physical-line="\d+"/g) ?? [];
            assert.equal(physicalRows.length, 19);

            const calcCssText = fs.readFileSync(
                path.join(REPO_ROOT, 'src', 'components', 'calculator', 'final', 'calc-final.css'),
                'utf8',
            );
            assert.ok(calcCssText.includes('.cf-root .cf-mx3-audit-left-col'));
            assert.ok(calcCssText.includes('@media (min-width: 80rem)'));
            assert.ok(
                calcCssText.includes('.cf-root .cf-mx3-stretch-xl > .cf-mx3-stretch-viewport::before'),
            );
            assert.ok(
                calcCssText.includes('.cf-root .cf-mx3-stretch-xl > textarea.cf-mx3-softwrap-textarea'),
            );

            // Module 03 MTJ Slonczewski native .mx3 snippet renders via SoftWrapLogicalCodeView
            const mtjSample = await lazyMod.runMtjSlonczewskiAsync({
                M_s: 5.8e5,
                t_FM: 1.0e-9,
                J_z: 1.0e11,
                Pol: 0.6,
                Lambda: 1.5,
                EpsilonPrime: 0.05,
                p_vec: [0, 0, 1],
                fixedLayerPosition: 'TOP',
                alpha: 0.02,
                B_eff_z: 0.25,
            });
            assert.equal(mtjSample.valid, true);
            const expectedMtjLines = splitLines(mtjSample.mx3Snippet).length;
            assert.equal(expectedMtjLines, 9);

            store.enableMtj.value = true;
            const mtjHtml = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store,
                    disclosureMode: 'basic',
                    activeSubTab: 'spintronics',
                    initialMtjOut: mtjSample,
                }),
            ) as string;
            assert.ok(mtjHtml.includes('data-mtj-mx3-snippet'));
            assert.ok(mtjHtml.includes('data-mx3-softwrap-shell'));
            assert.ok(mtjHtml.includes(`data-logical-line-count="${expectedMtjLines}"`));
            const mtjRows = mtjHtml.match(/data-mx3-physical-line="\d+"/g) ?? [];
            assert.equal(mtjRows.length, expectedMtjLines);
            assert.equal(mtjHtml.includes('overflow-x-auto'), false);
            assert.equal(mtjHtml.includes('\u2014'), false);
            store.enableMtj.value = false;

            const exportHtml = renderToString(
                h(expMod.LabExportsCompare, {
                    store,
                    disclosureMode: 'basic',
                    committedAstroidPlot: null,
                    activeSubTab: 'exports',
                }),
            ) as string;
            assert.ok(exportHtml.includes('data-export-code-preview="mx3"'));
            assert.ok(exportHtml.includes('data-mx3-softwrap-shell'));
            assert.equal(exportHtml.includes('overflow-x-auto'), false);

            store.dispose();
        } finally {
            await viteMx3.close();
        }
    });

    it('regression (Stage 6-R1 2.1): clean preset load and permalink hydration preserve PBC-driven Auto (from PBC) demag unless manually overridden', async () => {
        const autoStore = createCalculatorStoreCore();
        // Force a manual override first, then clean-load a finite 3D slab preset
        autoStore.setDemagOverrideMode('thin-film');
        assert.equal(autoStore.demagOverrideMode.value, 'thin-film');

        await autoStore.applyMaterialsPresetCleanAsync('fe3gate2-300k-huang-2026-synapse-sim');
        assert.equal(
            autoStore.demagOverrideMode.value,
            'auto',
            'Clean preset load must keep analytical demag in Auto (from PBC) mode',
        );
        assert.equal(
            autoStore.demagMode.value,
            'aharoni-prism',
            'Open lateral PBC (0, 0, 0) must resolve to Aharoni 3D Prism using preset box dimensions',
        );

        // Toggling lateral PBC > 0 in Auto mode switches dynamically to Thin Film and back
        autoStore.fields.PBC_x.setSiValue(4);
        autoStore.fields.PBC_y.setSiValue(4);
        assert.equal(autoStore.demagOverrideMode.value, 'auto');
        assert.equal(autoStore.demagMode.value, 'thin-film');
        autoStore.fields.PBC_x.setSiValue(0);
        autoStore.fields.PBC_y.setSiValue(0);
        assert.equal(autoStore.demagOverrideMode.value, 'auto');
        assert.equal(autoStore.demagMode.value, 'aharoni-prism');

        // Clean preset load with Recommended Mesh: Off (applyRecommendedMesh: false) MUST ALSO reset demagOverrideMode to 'auto'
        autoStore.setDemagOverrideMode('thin-film');
        autoStore.fields.Nx.setSiValue(128);
        autoStore.fields.Ny.setSiValue(128);
        autoStore.fields.Nz.setSiValue(10);
        autoStore.fields.PBC_x.setSiValue(0);
        autoStore.fields.PBC_y.setSiValue(0);
        await autoStore.applyMaterialsPresetCleanAsync('fe3gate2-300k-huang-2026-synapse-sim', {
            applyRecommendedMesh: false,
        });
        assert.equal(
            autoStore.demagOverrideMode.value,
            'auto',
            'Clean preset load with applyRecommendedMesh: false must still reset demagOverrideMode to auto',
        );
        assert.equal(autoStore.demagMode.value, 'aharoni-prism');
        assert.equal(autoStore.fields.Nx.siValue.value, 128);

        // Permalink encoded in Auto (from PBC) mode must NOT hardcode dm=film or dm=prism
        const autoQuery = encodePermalinkQuery(autoStore.toPermalinkPayload());
        assert.equal(
            /(?:^|&)dm=/.test(autoQuery.replace(/^\?/, '')),
            false,
            `Auto (from PBC) permalink must omit manual dm override: ${autoQuery}`,
        );

        const hydratedAutoStore = createCalculatorStoreCore();
        hydratedAutoStore.setDemagOverrideMode('thin-film');
        await hydratedAutoStore.hydratePermalinkAsync(autoQuery);
        assert.equal(hydratedAutoStore.demagOverrideMode.value, 'auto');
        assert.equal(hydratedAutoStore.demagMode.value, 'aharoni-prism');

        // Explicit ?dm=auto is also accepted cleanly with 0 invalid-key warnings
        const dmAutoDecode = decodePermalinkQuery('?ms=580000&dm=auto');
        assert.equal(dmAutoDecode.ok, true);
        if (dmAutoDecode.ok) {
            assert.equal(dmAutoDecode.payload.demagMode, undefined);
            assert.deepEqual(dmAutoDecode.skippedInvalidKeys, []);
        }

        // Explicit manual override in Advanced Mode IS preserved across permalink round-trips
        autoStore.setDemagOverrideMode('thin-film');
        const manualQuery = encodePermalinkQuery(autoStore.toPermalinkPayload());
        assert.ok(manualQuery.includes('dm=film'));
        await hydratedAutoStore.hydratePermalinkAsync(manualQuery);
        assert.equal(hydratedAutoStore.demagOverrideMode.value, 'thin-film');
        assert.equal(hydratedAutoStore.demagMode.value, 'thin-film');

        autoStore.dispose();
        hydratedAutoStore.dispose();
    });

    it('regression (Stage 6-R1 2.3): proves exact 1/2 sum vs ordered-pair double-sum factor-of-2 and formula parity across multiscale.ts, SubLabMultiscale.tsx, and MathSemantics.tsx', async () => {
        const { convertAtomisticToContinuum } = await import('../../micromag/multiscale.ts');
        const allLattices = [
            'honeycomb',
            'triangular',
            'square',
            'cubic',
            'bcc',
            'fcc',
            'hexagonal',
        ] as const;
        for (const lat of allLattices) {
            for (const lengthMode of ['lattice', 'bond'] as const) {
                const baseInput = {
                    J_J: 12.5 * 1.602176634e-22,
                    d_J: 1.4 * 1.602176634e-22,
                    k_u_J: 0.35 * 1.602176634e-22,
                    mu_s_bohr: 1.85,
                    a: 3.95e-10,
                    t_z: 8.1e-10,
                    lattice: lat,
                    lengthMode,
                };
                const halfRes = convertAtomisticToContinuum({
                    ...baseInput,
                    convention: 'half-sum',
                });
                const uniqueRes = convertAtomisticToContinuum({
                    ...baseInput,
                    convention: 'unique-bond',
                });
                const doubleRes = convertAtomisticToContinuum({
                    ...baseInput,
                    convention: 'double-sum',
                });
                assert.equal(halfRes.valid, true, `half-sum invalid on ${lat} (${lengthMode})`);
                assert.equal(uniqueRes.valid, true, `unique-bond invalid on ${lat} (${lengthMode})`);
                assert.equal(doubleRes.valid, true, `double-sum invalid on ${lat} (${lengthMode})`);

                // half-sum (-1/2 sum_{i!=j}) === unique-bond (-sum_{<ij>})
                assert.equal(halfRes.A_ex.value, uniqueRes.A_ex.value);
                assert.equal(halfRes.D.value, uniqueRes.D.value);
                assert.equal(halfRes.K_u1.value, uniqueRes.K_u1.value);
                assert.equal(halfRes.M_s.value, uniqueRes.M_s.value);

                // double-sum (-sum_{i!=j} without 1/2) === exact 2x A_ex & 2x D, 1x K_u1 & 1x M_s
                const aRatio = doubleRes.A_ex.value! / halfRes.A_ex.value!;
                const dRatio = doubleRes.D.value! / halfRes.D.value!;
                assert.ok(
                    Math.abs(aRatio - 2) < 1e-15,
                    `Expected exact 2x A_ex on ${lat}/${lengthMode}, got ${aRatio}`,
                );
                assert.ok(
                    Math.abs(dRatio - 2) < 1e-15,
                    `Expected exact 2x D on ${lat}/${lengthMode}, got ${dRatio}`,
                );
                assert.equal(doubleRes.K_u1.value, halfRes.K_u1.value);
                assert.equal(doubleRes.M_s.value, halfRes.M_s.value);
            }
        }
    });

    it('regression (Stage 6-R1 2.2/2.4/2.5): verifies non-wrapping DMI dot hint, Multiscale & J_c UI hierarchy, and Thiele stale-profile detection & re-solve sync', async () => {
        const { createServer: createViteServer } = await import('vite');
        const viteR1 = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false, watch: null },
            ssr: {
                noExternal: [
                    'preact',
                    'preact-render-to-string',
                    '@preact/signals',
                    '@preact/signals-core',
                ],
            },
            appType: 'custom',
        });

        try {
            const { h } = await viteR1.ssrLoadModule('preact');
            const { render: renderToString } = await viteR1.ssrLoadModule(
                'preact-render-to-string',
            );
            const storeMod = await viteR1.ssrLoadModule('/src/utils/calculator/storeCore.ts');
            const primMod = await viteR1.ssrLoadModule(
                '/src/components/calculator/final/FinalPrimitives.tsx',
            );
            const multiMod = await viteR1.ssrLoadModule(
                '/src/components/calculator/final/SubLabMultiscale.tsx',
            );
            const dynMod = await viteR1.ssrLoadModule(
                '/src/components/calculator/final/LabDynamicsSpintronics.tsx',
            );
            const semMod = await viteR1.ssrLoadModule(
                '/src/components/calculator/final/MathSemantics.tsx',
            );

            // 2.2 DMI Chirality Hint: concise label & zero flex-wrap on dot+text container
            const uiStore = storeMod.createCalculatorStoreCore();
            const dmiHintHtml = renderToString(
                h(primMod.DmiChiralityStateHint, { store: uiStore }),
            ) as string;
            assert.ok(dmiHintHtml.includes('Left-handed outward N\u00e9el (p=\u22121, MuMax3)'));
            assert.equal(
                dmiHintHtml.includes('flex-wrap'),
                false,
                'DMI chirality hint row must not use flex-wrap (prevents orphan status dot)',
            );
            assert.ok(dmiHintHtml.includes('items-start'));

            // 2.3 MathSemantics & SubLabMultiscale formula clarity
            const dict = semMod.DERIVED_QUANTITY_INFO;
            assert.ok(
                dict.A_ex_atom.convention.en.includes('single-counted undirected bonds') &&
                    dict.A_ex_atom.convention.en.includes('ordered-pair double sum'),
            );
            const dIjEqHtml = renderToString(dict.in_d_ij.equation()) as string;
            assert.ok(dIjEqHtml.includes('+(1/2)'), 'H_DM must match +1/2 sign in multiscale.ts');

            const multiHalfHtml = renderToString(
                h(multiMod.SubLabMultiscale, {
                    store: uiStore,
                    disclosureMode: 'basic',
                    activeHighlightTarget: null,
                }),
            ) as string;
            assert.ok(multiHalfHtml.includes('data-jij-convention-hint="half-sum"'));
            assert.ok(multiHalfHtml.includes('single-counted bond'));

            // 2.5 Rigid-Skyrmion Thiele stale-parameter warning lifecycle
            const fakeBranchA = {
                branchKind: 'unique',
                R_Sk: 14.5e-9,
                c: 14.2e-9,
                w: 5.1e-9,
                gamma_h: 0,
                helicityLabel: 'outward-neel',
                energy: {
                    exchange: 12.6,
                    dmi: -18.2,
                    anisotropy: 5.1,
                    zeeman: 0,
                    magnetostatic: -1.5,
                    totalDimless: -2.0,
                    totalJ: -1.5e-20,
                    totalKBT300: -3.6,
                },
            };
            const fakeBranchB = {
                ...fakeBranchA,
                R_Sk: 18.2e-9,
                c: 17.9e-9,
                w: 5.6e-9,
            };
            let currentBranch = fakeBranchA;
            const thieleStore = storeMod.createCalculatorStoreCore({
                workerOptions: {
                    workerFactory: () => {
                        const port = {
                            onmessage: null as ((ev: { data: unknown }) => void) | null,
                            onerror: null,
                            terminate(): void {},
                            postMessage(msg: { requestId: number; type: string }): void {
                                if (msg.type !== 'solve') return;
                                port.onmessage?.({
                                    data: {
                                        type: 'result',
                                        requestId: msg.requestId,
                                        primaryBranchIndex: 0,
                                        result: {
                                            status: 'single',
                                            minima: [currentBranch],
                                            barriers: [],
                                            energyLandscape: [],
                                            warnings: [],
                                        },
                                        branchProfiles: [[]],
                                        elapsedMs: 1.0,
                                    },
                                });
                            },
                        };
                        return port;
                    },
                },
            });
            thieleStore.fields.D_ind.setSiValue(3.0e-3);
            thieleStore.enableSot.value = true;
            await thieleStore.commitTier2SkyrmionAsync();
            assert.equal(thieleStore.skyrmionStaleGuard.isStale.value, false);

            const freshThieleHtml = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store: thieleStore,
                    disclosureMode: 'advanced',
                    activeSubTab: 'spintronics',
                    onJumpToSkyrmionSolver: () => {},
                }),
            ) as string;
            assert.ok(freshThieleHtml.includes('data-thiele-profile-source="solved"'));
            assert.equal(freshThieleHtml.includes('data-thiele-stale-warning'), false);

            // Simulate user modifying M_s and B_z in Core / Module 02 after solving
            thieleStore.fields.M_s.setSiValue(6.5e5);
            thieleStore.fields.B_z.setSiValue(0.08);
            assert.equal(thieleStore.skyrmionStaleGuard.isStale.value, true);

            const staleThieleHtml = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store: thieleStore,
                    disclosureMode: 'advanced',
                    activeSubTab: 'spintronics',
                    onJumpToSkyrmionSolver: () => {},
                }),
            ) as string;
            assert.ok(staleThieleHtml.includes('data-thiele-profile-source="editable"'));
            assert.ok(staleThieleHtml.includes('data-thiele-stale-warning'));
            assert.ok(staleThieleHtml.includes('data-thiele-changed-keys="B_z,M_s"'));
            assert.ok(staleThieleHtml.includes('data-action="thiele-re-solve-skyrmion"'));
            assert.ok(staleThieleHtml.includes('data-action="thiele-switch-manual-profile"'));

            // Re-solving in Module 02 clears the stale warning and restores solved profile sync
            currentBranch = fakeBranchB;
            await thieleStore.commitTier2SkyrmionAsync();
            assert.equal(thieleStore.skyrmionStaleGuard.isStale.value, false);
            const reSolvedThieleHtml = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store: thieleStore,
                    disclosureMode: 'advanced',
                    activeSubTab: 'spintronics',
                    onJumpToSkyrmionSolver: () => {},
                }),
            ) as string;
            assert.ok(reSolvedThieleHtml.includes('data-thiele-profile-source="solved"'));
            assert.equal(reSolvedThieleHtml.includes('data-thiele-stale-warning'), false);
            assert.ok(reSolvedThieleHtml.includes('value="18.2"'));

            // Multi-hop bistable branch switch while stale (prior attempt's untested edge case):
            // Solve 2 bistable branches -> mutate B_z before first render -> switch branch 0 -> branch 1 while stale
            const bistableStore = storeMod.createCalculatorStoreCore({
                workerOptions: {
                    workerFactory: () => {
                        const port = {
                            onmessage: null as ((ev: { data: unknown }) => void) | null,
                            onerror: null,
                            terminate(): void {},
                            postMessage(msg: { requestId: number; type: string }): void {
                                if (msg.type !== 'solve') return;
                                port.onmessage?.({
                                    data: {
                                        type: 'result',
                                        requestId: msg.requestId,
                                        primaryBranchIndex: 0,
                                        result: {
                                            status: 'bistable',
                                            minima: [
                                                fakeBranchA,
                                                {
                                                    ...fakeBranchB,
                                                    branchKind: 'dipolar-large',
                                                    R_Sk: 68.4e-9,
                                                    c: 68.1e-9,
                                                    w: 6.2e-9,
                                                },
                                            ],
                                            barriers: [],
                                            energyLandscape: [],
                                            warnings: [],
                                        },
                                        branchProfiles: [[], []],
                                        elapsedMs: 1.0,
                                    },
                                });
                            },
                        };
                        return port;
                    },
                },
            });
            bistableStore.fields.D_ind.setSiValue(3.0e-3);
            bistableStore.enableSot.value = true;
            await bistableStore.commitTier2SkyrmionAsync();
            // Mutate B_z BEFORE first Module 03 render
            bistableStore.fields.B_z.setSiValue(0.04);
            assert.equal(bistableStore.skyrmionStaleGuard.isStale.value, true);

            const staleBranch0Html = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store: bistableStore,
                    disclosureMode: 'advanced',
                    activeSubTab: 'spintronics',
                    onJumpToSkyrmionSolver: () => {},
                }),
            ) as string;
            assert.ok(staleBranch0Html.includes('data-thiele-stale-warning'));
            assert.ok(staleBranch0Html.includes('value="14.5"'));

            // Switch to bistable branch 1 while stale -> Thiele draft reflects branch 1 (68.4 nm) cleanly
            bistableStore.selectSkyrmionBranch(1);
            const staleBranch1Html = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store: bistableStore,
                    disclosureMode: 'advanced',
                    activeSubTab: 'spintronics',
                    onJumpToSkyrmionSolver: () => {},
                }),
            ) as string;
            assert.ok(staleBranch1Html.includes('data-thiele-stale-warning'));
            assert.ok(staleBranch1Html.includes('value="68.4"'));

            // Whole-site GA4 View Transition guard, prefix-safe i18n CSS partition, and top-level <header> landmark
            const fsSync = await import('node:fs');
            const pathMod = await import('node:path');
            const baseLayoutText = fsSync.readFileSync(
                pathMod.join(REPO_ROOT, 'src', 'layouts', 'BaseLayout.astro'),
                'utf8',
            );
            const i18nCssText = fsSync.readFileSync(
                pathMod.join(REPO_ROOT, 'src', 'styles', 'i18n.css'),
                'utf8',
            );
            const rightMainText = fsSync.readFileSync(
                pathMod.join(REPO_ROOT, 'src', 'components', 'layout', 'RightMain.astro'),
                'utf8',
            );
            assert.ok(
                baseLayoutText.includes('window.__portfolioGa4Bound'),
                'BaseLayout GA4 inline script must guard against duplicate ClientRouter View Transition execution',
            );
            assert.ok(
                i18nCssText.includes('html:not([lang^="zh"]) .lang-zh') &&
                    i18nCssText.includes('html[lang^="zh"] .lang-en') &&
                    !i18nCssText.includes('\u2014'),
                'i18n.css must enforce exhaustive prefix-safe EN/ZH partition with zero U+2014 em-dashes',
            );
            assert.ok(
                rightMainText.includes('<header class="site-header">'),
                'RightMain.astro must expose a top-level <header> banner landmark across all 22 pages',
            );

            uiStore.dispose();
            thieleStore.dispose();
            bistableStore.dispose();
        } finally {
            await viteR1.close();
        }
    });

    it('regression (Stage 6-R1 review): preserves manual Thiele (R_Sk, w) across parameter revert when opened while stale and retains Bloch gamma_h on D = 0 dipolar bubbles', async () => {
        const { createServer: createViteServer } = await import('vite');
        const viteRev = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false, watch: null },
            ssr: {
                noExternal: [
                    'preact',
                    'preact-render-to-string',
                    '@preact/signals',
                    '@preact/signals-core',
                ],
            },
            appType: 'custom',
        });

        try {
            const storeMod = await viteRev.ssrLoadModule('/src/utils/calculator/storeCore.ts');
            const dynMod = await viteRev.ssrLoadModule(
                '/src/components/calculator/final/LabDynamicsSpintronics.tsx',
            );

            const blochBubbleBranch = {
                branchKind: 'dipolar-large',
                R_Sk: 52.0e-9,
                c: 51.8e-9,
                w: 7.4e-9,
                gamma_h: Math.PI / 2,
                helicityLabel: 'ccw-bloch',
                energy: {
                    exchange: 14.0,
                    dmi: 0,
                    anisotropy: 9.0,
                    zeeman: 2.0,
                    magnetostatic: -27.5,
                    totalDimless: -2.5,
                    totalJ: -2.0e-20,
                    totalKBT300: -4.8,
                },
            };

            const revStore = storeMod.createCalculatorStoreCore({
                workerOptions: {
                    workerFactory: () => {
                        const port = {
                            onmessage: null as ((ev: { data: unknown }) => void) | null,
                            onerror: null,
                            terminate(): void {},
                            postMessage(msg: { requestId: number; type: string }): void {
                                if (msg.type !== 'solve') return;
                                port.onmessage?.({
                                    data: {
                                        type: 'result',
                                        requestId: msg.requestId,
                                        primaryBranchIndex: 0,
                                        result: {
                                            status: 'single',
                                            minima: [blochBubbleBranch],
                                            barriers: [],
                                            energyLandscape: [],
                                            warnings: [],
                                        },
                                        branchProfiles: [[]],
                                        elapsedMs: 1.0,
                                    },
                                });
                            },
                        };
                        return port;
                    },
                },
            });

            // 1. Solve pure dipolar Bloch bubble (D_ind = 0, helicityMode = 'bloch') at B_z = 0
            revStore.fields.D_ind.setSiValue(0);
            revStore.skyrmionHelicityMode.value = 'bloch';
            await revStore.commitTier2SkyrmionAsync();
            assert.equal(revStore.skyrmionStaleGuard.isStale.value, false);

            // 2. Mutate B_z to 50 mT BEFORE Module 03 ever mounts
            revStore.fields.B_z.setSiValue(0.05);
            assert.equal(revStore.skyrmionStaleGuard.isStale.value, true);

            // 3. First mount of Module 03 while stale -> user clicks Use Manual and edits R_Sk = "30"
            const initStale = dynMod.computeInitialThieleProfileState(
                revStore,
                revStore.skyrmionWorker.activeBranch.value,
                revStore.skyrmionStaleGuard.isStale.value,
                revStore.skyrmionStaleGuard.committedSignature.value,
            );
            assert.equal(initStale.isManual, false);
            assert.equal(initStale.rDraft, '52');
            initStale.cache.isManual = true;
            initStale.cache.rDraft = '30';
            initStale.cache.wDraft = '6.5';

            // 4. User reverts B_z back to 0 (skIsStale becomes false on the SAME solved snapshot) -> manual "30" must NOT be clobbered!
            revStore.fields.B_z.setSiValue(0);
            assert.equal(revStore.skyrmionStaleGuard.isStale.value, false);
            const afterRevert = dynMod.computeInitialThieleProfileState(
                revStore,
                revStore.skyrmionWorker.activeBranch.value,
                revStore.skyrmionStaleGuard.isStale.value,
                revStore.skyrmionStaleGuard.committedSignature.value,
            );
            assert.equal(
                afterRevert.isManual,
                true,
                'Reverting a mutated parameter back to the existing solved snapshot must not clobber explicit manual Thiele override',
            );
            assert.equal(afterRevert.rDraft, '30');

            // 5. Pure dipolar Bloch bubble (D_ind = 0) retains gamma_h = pi/2 both while stale and in manual Bloch mode
            assert.equal(
                dynMod.resolveThieleEffectiveGammaH({
                    activeDmiSymmetry: 'interfacial',
                    dBulkVal: 0,
                    skPolarity: -1,
                    skHelicityMode: 'bloch',
                    eqNeelHelicityRad: null,
                    showStaleThieleWarning: true,
                    skActiveBranch: blochBubbleBranch,
                }),
                Math.PI / 2,
            );
            assert.equal(
                dynMod.resolveThieleEffectiveGammaH({
                    activeDmiSymmetry: 'interfacial',
                    dBulkVal: 0,
                    skPolarity: -1,
                    skHelicityMode: 'bloch',
                    eqNeelHelicityRad: null,
                    showStaleThieleWarning: false,
                    skActiveBranch: null,
                }),
                Math.PI / 2,
            );

            revStore.dispose();
        } finally {
            await viteRev.close();
        }
    });

    it('regression (Thiele torque gating): hides #cf-skyrmion-thiele without SOT/Zhang-Li, gates per-channel KPI readouts, and auto-enables SOT on Module 02 jump when torques start OFF', async () => {
        const { createServer: createViteServer } = await import('vite');
        const viteGate = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false, watch: null },
            ssr: {
                noExternal: [
                    'preact',
                    'preact-render-to-string',
                    '@preact/signals',
                    '@preact/signals-core',
                ],
            },
            appType: 'custom',
        });

        try {
            const { h } = await viteGate.ssrLoadModule('preact');
            const { render: renderToString } = await viteGate.ssrLoadModule(
                'preact-render-to-string',
            );
            const storeMod = await viteGate.ssrLoadModule('/src/utils/calculator/storeCore.ts');
            const dynMod = await viteGate.ssrLoadModule(
                '/src/components/calculator/final/LabDynamicsSpintronics.tsx',
            );
            const appMod = await viteGate.ssrLoadModule(
                '/src/components/calculator/final/CalcFinalApp.tsx',
            );
            const plotsMod = await viteGate.ssrLoadModule(
                '/src/components/calculator/final/LabPlotsSolvers.tsx',
            );

            // 1. Pure predicate contract: only SOT and Zhang-Li drive computeSkyrmionThieleDynamics
            assert.equal(
                dynMod.hasActiveThieleDrivingTorque({ enableSot: false, enableZhangLi: false }),
                false,
            );
            assert.equal(
                dynMod.hasActiveThieleDrivingTorque({ enableSot: true, enableZhangLi: false }),
                true,
            );
            assert.equal(
                dynMod.hasActiveThieleDrivingTorque({ enableSot: false, enableZhangLi: true }),
                true,
            );
            assert.equal(
                dynMod.hasActiveThieleDrivingTorque({ enableSot: true, enableZhangLi: true }),
                true,
            );

            // Compute a valid SkyrmionThieleOutput with both SOT and Zhang-Li inputs for SSR readout-gating checks
            const sotOut = await runSotAsync({
                M_s: 5.8e5,
                t_FM: 0.4e-9,
                J: 1.0e11,
                theta_SH: 0.08,
            });
            const zlOut = await runZhangLiAsync({
                M_s: 5.8e5,
                J: 1.0e11,
                Pol: 0.5,
                xi: 0.05,
                gamma: { mode: 'mumax3' },
            });
            assert.ok(sotOut.valid && zlOut.valid);
            const thieleSample = await runSkyrmionThieleAsync({
                c: 14.2e-9,
                w: 5.1e-9,
                polarity: -1,
                gamma_h: 0,
                alpha: 0.3,
                gamma: { mode: 'mumax3' },
                B_DL_sot: sotOut.B_DL.value!,
                u_LLG_stt: zlOut.u_LLG.value!,
                xi_stt: 0.05,
            });
            assert.equal(thieleSample.valid, true);

            const store = storeMod.createCalculatorStoreCore();
            const renderAdv = (): string =>
                renderToString(
                    h(dynMod.LabDynamicsSpintronics, {
                        store,
                        disclosureMode: 'advanced',
                        activeSubTab: 'spintronics',
                        onJumpToSkyrmionSolver: () => {},
                        initialThieleOut: thieleSample,
                    }),
                ) as string;

            // (a) Hidden when all torques OFF, MTJ-only ON, OT-only ON, MTJ+OT ON, or Basic Mode with SOT ON
            assert.equal(store.enableSot.value, false);
            assert.equal(store.enableMtj.value, false);
            assert.equal(store.enableZhangLi.value, false);
            assert.equal(store.enableOt.value, false);
            assert.equal(renderAdv().includes('cf-skyrmion-thiele'), false);

            store.enableMtj.value = true;
            assert.equal(
                renderAdv().includes('cf-skyrmion-thiele'),
                false,
                'Perpendicular MTJ STT alone must not mount #cf-skyrmion-thiele',
            );

            store.enableMtj.value = false;
            store.enableOt.value = true;
            assert.equal(
                renderAdv().includes('cf-skyrmion-thiele'),
                false,
                'Experimental OT alone does not feed computeSkyrmionThieleDynamics and must not mount #cf-skyrmion-thiele',
            );

            store.enableMtj.value = true;
            assert.equal(renderAdv().includes('cf-skyrmion-thiele'), false);
            store.enableMtj.value = false;
            store.enableOt.value = false;

            store.enableSot.value = true;
            const basicWithSotHtml = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store,
                    disclosureMode: 'basic',
                    activeSubTab: 'spintronics',
                    initialThieleOut: thieleSample,
                }),
            ) as string;
            assert.equal(
                basicWithSotHtml.includes('cf-skyrmion-thiele'),
                false,
                'Thiele panel must remain hidden in Basic Mode even when SOT is ON',
            );

            // (b) Visible with strict per-channel readout gating across SOT-only, Zhang-Li-only, Both ON, and Back-to-OFF
            const sotOnlyHtml = renderAdv();
            assert.ok(sotOnlyHtml.includes('id="cf-skyrmion-thiele"'));
            assert.ok(sotOnlyHtml.includes('data-thiele-channels="sot"'));
            assert.ok(sotOnlyHtml.includes('data-kpi-box="theta_SkH_SOT"'));
            assert.ok(sotOnlyHtml.includes('data-kpi-box="v_SOT"'));
            assert.equal(
                sotOnlyHtml.includes('data-kpi-box="theta_SkH_STT"'),
                false,
                'SOT-only state must not render Zhang-Li Hall angle KPI box',
            );
            assert.equal(
                sotOnlyHtml.includes('data-kpi-box="v_STT"'),
                false,
                'SOT-only state must not render Zhang-Li speed KPI box',
            );
            assert.ok(sotOnlyHtml.includes('data-action="thiele-reveal-zl"'));
            assert.equal(sotOnlyHtml.includes('data-action="thiele-reveal-sot"'), false);

            store.enableSot.value = false;
            store.enableZhangLi.value = true;
            const zlOnlyHtml = renderAdv();
            assert.ok(zlOnlyHtml.includes('id="cf-skyrmion-thiele"'));
            assert.ok(zlOnlyHtml.includes('data-thiele-channels="zhang-li"'));
            assert.ok(zlOnlyHtml.includes('data-kpi-box="theta_SkH_STT"'));
            assert.ok(zlOnlyHtml.includes('data-kpi-box="v_STT"'));
            assert.equal(
                zlOnlyHtml.includes('data-kpi-box="theta_SkH_SOT"'),
                false,
                'Zhang-Li-only state must not render SOT Hall angle KPI box',
            );
            assert.equal(
                zlOnlyHtml.includes('data-kpi-box="v_SOT"'),
                false,
                'Zhang-Li-only state must not render SOT speed KPI box',
            );
            assert.ok(zlOnlyHtml.includes('data-action="thiele-reveal-sot"'));
            assert.equal(zlOnlyHtml.includes('data-action="thiele-reveal-zl"'), false);

            store.enableSot.value = true;
            const bothOnHtml = renderAdv();
            assert.ok(bothOnHtml.includes('id="cf-skyrmion-thiele"'));
            assert.ok(bothOnHtml.includes('data-thiele-channels="sot,zhang-li"'));
            assert.ok(bothOnHtml.includes('data-kpi-box="theta_SkH_SOT"'));
            assert.ok(bothOnHtml.includes('data-kpi-box="v_SOT"'));
            assert.ok(bothOnHtml.includes('data-kpi-box="theta_SkH_STT"'));
            assert.ok(bothOnHtml.includes('data-kpi-box="v_STT"'));
            assert.equal(bothOnHtml.includes('data-action="thiele-reveal-sot"'), false);
            assert.equal(bothOnHtml.includes('data-action="thiele-reveal-zl"'), false);

            // Zero U+2014 em-dashes, zero raw ASCII underscore math leaks, and zero Chinese leaks in .lang-en
            const stripCodeAndTags = (rawHtml: string): string =>
                rawHtml
                    .replace(/<code[^>]*>[\s\S]*?<\/code>/g, ' ')
                    .replace(/<pre[^>]*>[\s\S]*?<\/pre>/g, ' ')
                    .replace(/<[^>]+>/g, ' ');
            for (const [label, htmlStr] of [
                ['sotOnly', sotOnlyHtml],
                ['zlOnly', zlOnlyHtml],
                ['bothOn', bothOnHtml],
            ] as const) {
                assert.equal(htmlStr.includes('\u2014'), false, `Found U+2014 in ${label}`);
                const leakedTokens =
                    stripCodeAndTags(htmlStr).match(/[A-Za-z\u0370-\u03ff]+_[A-Za-z0-9]+/g) ?? [];
                assert.deepEqual(
                    leakedTokens,
                    [],
                    `Leaked raw underscore token(s) in ${label}: ${leakedTokens.join(', ')}`,
                );
                const langEnSpans =
                    htmlStr.match(
                        /<span[^>]*\bclass="lang-en\b[^"]*"[^>]*>([\s\S]*?)<\/span>/g,
                    ) ?? [];
                for (const spanHtml of langEnSpans) {
                    const plain = spanHtml.replace(/<[^>]+>/g, '');
                    assert.equal(
                        /[\u4e00-\u9fff]/.test(plain),
                        false,
                        `Chinese leaked inside .lang-en in ${label}: '${plain}'`,
                    );
                }
            }

            // Toggling both OFF hides #cf-skyrmion-thiele again
            store.enableSot.value = false;
            store.enableZhangLi.value = false;
            assert.equal(renderAdv().includes('cf-skyrmion-thiele'), false);

            // (c) Module 02 jump-to-Thiele helper & crosslink cue when torques start OFF / MTJ-only / Zhang-Li-only
            const jumpStore = storeMod.createCalculatorStoreCore({
                workerOptions: {
                    workerFactory: () => {
                        const port = {
                            onmessage: null as ((ev: { data: unknown }) => void) | null,
                            onerror: null,
                            terminate(): void {},
                            postMessage(msg: { requestId: number; type: string }): void {
                                if (msg.type !== 'solve') return;
                                port.onmessage?.({
                                    data: {
                                        type: 'result',
                                        requestId: msg.requestId,
                                        primaryBranchIndex: 0,
                                        result: {
                                            status: 'single',
                                            minima: [
                                                {
                                                    branchKind: 'unique',
                                                    R_Sk: 14.5e-9,
                                                    c: 14.2e-9,
                                                    w: 5.1e-9,
                                                    gamma_h: 0,
                                                    helicityLabel: 'outward-neel',
                                                    energy: {
                                                        exchange: 12.6,
                                                        dmi: -18.2,
                                                        anisotropy: 5.1,
                                                        zeeman: 0,
                                                        magnetostatic: -1.5,
                                                        totalDimless: -2.0,
                                                        totalJ: -1.5e-20,
                                                        totalKBT300: -3.6,
                                                    },
                                                },
                                            ],
                                            barriers: [],
                                            energyLandscape: [],
                                            warnings: [],
                                        },
                                        branchProfiles: [[]],
                                        elapsedMs: 1.0,
                                    },
                                });
                            },
                        };
                        return port;
                    },
                },
            });
            jumpStore.fields.D_ind.setSiValue(3.0e-3);
            await jumpStore.commitTier2SkyrmionAsync();

            // Crosslink in Module 02 shows explicit auto-enable SOT cue while both driving torques are OFF
            const plotsJumpCueHtml = renderToString(
                h(plotsMod.LabPlotsSolvers, {
                    store: jumpStore,
                    disclosureMode: 'advanced',
                    committedAstroidPlot: null,
                    onCommitAstroidPlot: () => {},
                    activeSubTab: 'skyrmion-solver',
                    onJumpToThieleDynamics: () => {
                        appMod.ensureThieleDrivingTorqueForJump(jumpStore);
                    },
                }),
            ) as string;
            assert.ok(plotsJumpCueHtml.includes('data-action="jump-skyrmion-to-thiele"'));
            assert.ok(plotsJumpCueHtml.includes('auto-enables SOT if both channels are off'));
            assert.ok(plotsJumpCueHtml.includes('跳转时将自动开启 SOT'));

            // Jumping with all torques OFF auto-enables SOT and renders visible #cf-skyrmion-thiele
            assert.equal(appMod.ensureThieleDrivingTorqueForJump(jumpStore), true);
            assert.equal(jumpStore.enableSot.value, true);
            assert.equal(jumpStore.enableZhangLi.value, false);
            const afterJumpHtml = renderToString(
                h(dynMod.LabDynamicsSpintronics, {
                    store: jumpStore,
                    disclosureMode: 'advanced',
                    activeSubTab: 'spintronics',
                    initialThieleOut: thieleSample,
                }),
            ) as string;
            assert.ok(afterJumpHtml.includes('id="cf-skyrmion-thiele"'));
            assert.ok(afterJumpHtml.includes('data-thiele-channels="sot"'));
            assert.ok(afterJumpHtml.includes('data-thiele-profile-source="solved"'));

            // Jumping with SOT already ON is a clean no-op
            assert.equal(appMod.ensureThieleDrivingTorqueForJump(jumpStore), false);
            assert.equal(jumpStore.enableSot.value, true);
            assert.equal(jumpStore.enableZhangLi.value, false);

            // Jumping with only MTJ + OT ON still auto-enables SOT while preserving MTJ + OT
            jumpStore.enableSot.value = false;
            jumpStore.enableMtj.value = true;
            jumpStore.enableOt.value = true;
            assert.equal(appMod.ensureThieleDrivingTorqueForJump(jumpStore), true);
            assert.equal(jumpStore.enableSot.value, true);
            assert.equal(jumpStore.enableMtj.value, true);
            assert.equal(jumpStore.enableOt.value, true);
            assert.equal(jumpStore.enableZhangLi.value, false);

            // Jumping with Zhang-Li already ON (and SOT OFF) preserves Zhang-Li without force-enabling SOT
            jumpStore.enableSot.value = false;
            jumpStore.enableMtj.value = false;
            jumpStore.enableOt.value = false;
            jumpStore.enableZhangLi.value = true;
            assert.equal(appMod.ensureThieleDrivingTorqueForJump(jumpStore), false);
            assert.equal(jumpStore.enableSot.value, false);
            assert.equal(jumpStore.enableZhangLi.value, true);

            // Crosslink omits auto-enable cue when a driving torque is already ON
            const plotsActiveTorqueHtml = renderToString(
                h(plotsMod.LabPlotsSolvers, {
                    store: jumpStore,
                    disclosureMode: 'advanced',
                    committedAstroidPlot: null,
                    onCommitAstroidPlot: () => {},
                    activeSubTab: 'skyrmion-solver',
                    onJumpToThieleDynamics: () => {},
                }),
            ) as string;
            assert.equal(
                plotsActiveTorqueHtml.includes('auto-enables SOT if both channels are off'),
                false,
            );

            jumpStore.dispose();
            store.dispose();
        } finally {
            await viteGate.close();
        }
    });
});

describe('Release Visibility, URL Hygiene, Schema.org Graph, GA4 Privacy & Citation Invariants', () => {
    it('normalizes trailing slashes, hash/query/external links, decimal slugs, and /404 in url.ts', async () => {
        const {
            ensureTrailingSlashPath,
            toBaseHref,
            resolveFaviconHref,
        } = await import('../../url.ts');

        assert.equal(ensureTrailingSlashPath(''), '/');
        assert.equal(ensureTrailingSlashPath('/'), '/');
        assert.equal(ensureTrailingSlashPath('/calculator'), '/calculator/');
        assert.equal(ensureTrailingSlashPath('/calculator/'), '/calculator/');
        assert.equal(ensureTrailingSlashPath('/404'), '/404.html');
        assert.equal(ensureTrailingSlashPath('/404.html'), '/404.html');
        assert.equal(ensureTrailingSlashPath('/llms.txt'), '/llms.txt');
        assert.equal(ensureTrailingSlashPath('/CITATION.cff'), '/CITATION.cff');
        assert.equal(ensureTrailingSlashPath('/favicon.svg'), '/favicon.svg');
        // Slugs containing decimal numbers or versions must still receive trailing slashes
        assert.equal(
            ensureTrailingSlashPath('/publications/fe2.85gete2'),
            '/publications/fe2.85gete2/',
        );
        assert.equal(
            ensureTrailingSlashPath('/talks/mumax-v3.10'),
            '/talks/mumax-v3.10/',
        );

        // toBaseHref boundary safety across root ('/') and subpath ('/my-base/')
        assert.equal(toBaseHref('#main-content', '/'), '#main-content');
        assert.equal(toBaseHref('#main-content', '/my-base/'), '#main-content');
        assert.equal(toBaseHref('?v=1&ms=580000', '/'), '?v=1&ms=580000');
        assert.equal(
            toBaseHref('https://peiyucai.com/calculator/', '/my-base/'),
            'https://peiyucai.com/calculator/',
        );
        assert.equal(toBaseHref('mailto:peiyu.cai@ed.ac.uk', '/my-base/'), 'mailto:peiyu.cai@ed.ac.uk');
        assert.equal(toBaseHref('/calculator', '/'), '/calculator/');
        assert.equal(toBaseHref('calculator', '/my-base/'), '/my-base/calculator/');
        assert.equal(toBaseHref('/calculator?v=1#top', '/my-base/'), '/my-base/calculator/?v=1#top');
        assert.equal(toBaseHref('/CITATION.cff', '/'), '/CITATION.cff');
        assert.equal(toBaseHref('/CITATION.cff', '/my-base/'), '/my-base/CITATION.cff');
        assert.equal(resolveFaviconHref('/favicon.svg', '/my-base/'), '/my-base/favicon.svg');
    });

    it('builds valid @id-linked Schema.org JSON-LD graphs and cleans scholarly journal/author/DOI metadata', async () => {
        const { createServer: createViteServer } = await import('vite');
        const viteSchema = await createViteServer({
            root: REPO_ROOT,
            logLevel: 'silent',
            server: { middlewareMode: true, hmr: false, watch: null },
            appType: 'custom',
        });

        try {
            const schemaMod = (await viteSchema.ssrLoadModule('/src/utils/schema.ts')) as {
                buildHomeStructuredData: (site?: string) => { '@graph': Array<Record<string, unknown>> };
                buildSectionPageStructuredData: (p: {
                    title: string;
                    description?: string;
                    pathname: string;
                    site?: string;
                }) => { '@graph': Array<Record<string, unknown>> };
                buildCalculatorStructuredData: (p: {
                    name: string;
                    alternateName: string;
                    description: string;
                    softwareVersion: string;
                    site?: string;
                }) => { '@graph': Array<Record<string, unknown>> };
                cleanJournalTitle: (raw?: string) => string | undefined;
                parseScholarlyAuthors: (raw?: string, fallback?: string) => string[];
                extractDoiFromUrl: (url?: string) => string | undefined;
            };

            const homeLd = schemaMod.buildHomeStructuredData('https://peiyucai.com');
            const homeIds = new Set(homeLd['@graph'].map((n) => String(n['@id'])));
            assert.equal(homeIds.has('https://peiyucai.com/#website'), true);
            assert.equal(homeIds.has('https://peiyucai.com/#person'), true);
            assert.equal(homeIds.has('https://peiyucai.com/#profilepage'), true);
            const personNode = homeLd['@graph'].find((n) => n['@type'] === 'Person')!;
            assert.equal(personNode.name, 'PeiYu Cai');
            assert.equal(personNode.alternateName, '蔡培煜');
            assert.deepEqual(personNode.identifier, {
                '@type': 'PropertyValue',
                propertyID: 'ORCID',
                value: '0000-0002-3903-8941',
                url: 'https://orcid.org/0000-0002-3903-8941',
            });

            const calcLd = schemaMod.buildCalculatorStructuredData({
                name: 'Micromagnetic & MuMax3 Calculator',
                alternateName: '微磁学与 MuMax3 仿真计算器',
                description: 'Free browser-local MuMax3 & micromagnetic calculator.',
                softwareVersion: '3.0.0',
                site: 'https://peiyucai.com',
            });
            const webApp = calcLd['@graph'].find((n) => n['@type'] === 'WebApplication')!;
            assert.equal(webApp['@id'], 'https://peiyucai.com/calculator/#app');
            assert.equal(webApp.url, 'https://peiyucai.com/calculator/');
            assert.equal(webApp.applicationCategory, 'ScienceApplication');
            assert.equal(webApp.operatingSystem, 'Any');
            assert.equal(webApp.isAccessibleForFree, true);
            assert.deepEqual(webApp.author, { '@id': 'https://peiyucai.com/#person' });

            // Verify cleanJournalTitle across all 9 portfolio formats + adversarial physics citation formats
            const journalCases: ReadonlyArray<readonly [string | undefined, string | undefined]> = [
                ['Advanced Materials e20288 (2026) — Journal Cover', 'Advanced Materials'],
                ['Advanced Materials e23059 (2026) — Journal Back Cover', 'Advanced Materials'],
                ['Advanced Materials 36, 2311591 (2024) — Journal Back Cover', 'Advanced Materials'],
                ['Advanced Electronic Materials 12(15), e70493 (2026)', 'Advanced Electronic Materials'],
                ['Nature Communications 17, 7350 (2026)', 'Nature Communications'],
                ['npj Spintronics 4, 24 (2026)', 'npj Spintronics'],
                ['ACS Nano 19, 28702-28718 (2025)', 'ACS Nano'],
                ['ACS Nano 19, 28702\u201328718 (2025)', 'ACS Nano'],
                ['Advanced Materials, e20288 (2026)', 'Advanced Materials'],
                ['Advanced Functional Materials e18239 (2025)', 'Advanced Functional Materials'],
                ['Physical Review A 104, 062205 (2021)', 'Physical Review A'],
                ['Physical Review B 112, L041401 (2026)', 'Physical Review B'],
                ['2D Materials 13, 015004 (2026)', '2D Materials'],
                ['ACS Nano (2026) — In Press', 'ACS Nano'],
                ['arXiv:2605.12345 (2026)', undefined],
                ['arXiv preprint arXiv:2605.12345', undefined],
                ['', undefined],
                [undefined, undefined],
            ];
            for (const [raw, expected] of journalCases) {
                assert.equal(
                    schemaMod.cleanJournalTitle(raw),
                    expected,
                    `cleanJournalTitle(${JSON.stringify(raw)}) expected ${JSON.stringify(expected)}`,
                );
            }

            assert.deepEqual(
                schemaMod.parseScholarlyAuthors('Jixiang Huang†; PeiYu Cai†; Elton J. G. Santos*'),
                ['Jixiang Huang', 'PeiYu Cai', 'Elton J. G. Santos'],
            );
            assert.equal(
                schemaMod.extractDoiFromUrl('https://doi.org/10.1002/adma.202520288'),
                '10.1002/adma.202520288',
            );
            assert.equal(
                schemaMod.extractDoiFromUrl('http://dx.doi.org/10.1103/PhysRevA.104.062205'),
                '10.1103/PhysRevA.104.062205',
            );
            assert.equal(schemaMod.extractDoiFromUrl('https://peiyucai.com/talks/'), undefined);

            // Verify FinalToolbarHeader.tsx Copy Link URL builder (`buildShareablePermalinkUrl`)
            // never doubles `/calculator//calculator/` when `syncPermalinkToHistory()` returns
            // pathname+query, and never omits `?` when `syncPermalinkToHistory()` returns null.
            const toolbarMod = (await viteSchema.ssrLoadModule(
                '/src/components/calculator/final/FinalToolbarHeader.tsx',
            )) as {
                buildShareablePermalinkUrl: (
                    s: {
                        syncPermalinkToHistory: () => string | null;
                        encodePermalink: (existingSearch?: string) => string;
                    },
                    loc?: {
                        origin: string;
                        pathname: string;
                        search: string;
                        hash: string;
                    } | null,
                ) => string;
            };

            const gObj = globalThis as Record<string, unknown>;
            const prevWin = gObj.window;
            try {
                const liveHistState = { index: 2, scrollX: 0, scrollY: 96 };
                let lastReplacedUrl: string | URL | null | undefined = undefined;
                let lastReplacedState: unknown = undefined;
                const mockLoc = {
                    origin: 'https://peiyucai.com',
                    pathname: '/calculator/',
                    search: '',
                    hash: '#statics',
                };
                gObj.window = {
                    location: mockLoc,
                    history: {
                        state: liveHistState,
                        replaceState(data: unknown, _u: string, url?: string | URL | null) {
                            lastReplacedState = data;
                            lastReplacedUrl = url;
                        },
                    },
                };

                const toolbarStore = createCalculatorStore();
                toolbarStore.fields.M_s.setSiValue(7.5e5);
                const liveShareUrl = toolbarMod.buildShareablePermalinkUrl(toolbarStore, mockLoc);
                assert.equal(
                    liveShareUrl.startsWith('https://peiyucai.com/calculator/?v=1&'),
                    true,
                    `Expected single /calculator/ path in shareable URL, got: ${liveShareUrl}`,
                );
                assert.equal(
                    liveShareUrl.includes('//calculator/'),
                    false,
                    `Regression: double //calculator/ path in copied link: ${liveShareUrl}`,
                );
                assert.equal(liveShareUrl.endsWith('#statics'), true);
                assert.strictEqual(lastReplacedState, liveHistState);
                assert.equal(`https://peiyucai.com${String(lastReplacedUrl)}`, liveShareUrl);

                // Subpath deployment (`/my-base/calculator/`) parity
                const subpathLoc = {
                    origin: 'https://peiyucai.com',
                    pathname: '/my-base/calculator/',
                    search: '?utm_source=paper',
                    hash: '',
                };
                gObj.window = {
                    location: subpathLoc,
                    history: {
                        state: liveHistState,
                        replaceState() {},
                    },
                };
                const subpathShareUrl = toolbarMod.buildShareablePermalinkUrl(
                    toolbarStore,
                    subpathLoc,
                );
                assert.equal(
                    subpathShareUrl.startsWith(
                        'https://peiyucai.com/my-base/calculator/?utm_source=paper&v=1&',
                    ),
                    true,
                    `Unexpected subpath shareable URL: ${subpathShareUrl}`,
                );

                // Fallback branch when `syncPermalinkToHistory()` returns null (e.g. missing window.history)
                delete gObj.window;
                const fallbackShareUrl = toolbarMod.buildShareablePermalinkUrl(toolbarStore, {
                    origin: 'https://peiyucai.com',
                    pathname: '/calculator/',
                    search: '',
                    hash: '#mesh',
                });
                assert.equal(
                    fallbackShareUrl.startsWith('https://peiyucai.com/calculator/?v=1&'),
                    true,
                    `Expected '?' separator in fallback shareable URL, got: ${fallbackShareUrl}`,
                );
                assert.equal(fallbackShareUrl.endsWith('#mesh'), true);

                // Headless / SSR fallback (`loc = null`)
                const headlessShareUrl = toolbarMod.buildShareablePermalinkUrl(toolbarStore, null);
                assert.equal(headlessShareUrl.startsWith('?v=1&'), true);

                toolbarStore.dispose();
            } finally {
                if (prevWin === undefined) delete gObj.window;
                else gObj.window = prevWin;
            }
        } finally {
            await viteSchema.close();
        }
    });

    it('bypasses monkey-patched gtag history.replaceState on permalink updates and attributes all export formats', () => {
        // 1. Pre-gtag native replaceState privacy guard in writePermalinkToHistory
        const gObj = globalThis as Record<string, unknown>;
        const prevWindow = gObj.window;
        let nativeCalls = 0;
        let gtagMonkeyPatchedCalls = 0;
        let capturedState: unknown = null;
        let capturedUrl: string | URL | null | undefined = null;

        const fakeHistory = {
            state: { index: 3, scrollX: 0, scrollY: 180 },
            replaceState(_data: unknown, _unused: string, _url?: string | URL | null) {
                gtagMonkeyPatchedCalls++;
            },
        };
        gObj.window = {
            history: fakeHistory,
            location: {
                pathname: '/calculator/',
                search: '',
                hash: '',
                origin: 'https://peiyucai.com',
            },
            __portfolioNativeReplaceState(data: unknown, _unused: string, url?: string | URL | null) {
                nativeCalls++;
                capturedState = data;
                capturedUrl = url;
            },
        };
        try {
            const nextUrl = writePermalinkToHistory({
                fields: { M_s: 3.76e5, D_ind: 1.07e-3 },
            });
            assert.equal(nextUrl, '/calculator/?v=1&di=0.00107&ms=376000');
            assert.equal(nativeCalls, 1, 'Expected pre-gtag native replaceState to be invoked');
            assert.equal(
                gtagMonkeyPatchedCalls,
                0,
                'Monkey-patched window.history.replaceState must not be triggered by permalink sync',
            );
            assert.deepEqual(capturedState, { index: 3, scrollX: 0, scrollY: 180 });
            assert.equal(capturedUrl, '/calculator/?v=1&di=0.00107&ms=376000');

            // 1b. Unbound History.prototype.replaceState-style function (verifies `.call(hist, ...)` receiver binding)
            // plus null history.state preservation (before <ClientRouter /> initialization or fallback='none')
            let unboundReceiverCalls = 0;
            let unboundCapturedState: unknown = { stale: true };
            const strictHistory = {
                state: null as unknown,
                replaceState(_data: unknown, _unused: string, _url?: string | URL | null) {
                    gtagMonkeyPatchedCalls++;
                },
            };
            gObj.window = {
                history: strictHistory,
                location: {
                    pathname: '/calculator/',
                    search: '?utm_source=arxiv',
                    hash: '#solver',
                    origin: 'https://peiyucai.com',
                },
                __portfolioNativeReplaceState(
                    this: unknown,
                    data: unknown,
                    _unused: string,
                    url?: string | URL | null,
                ) {
                    if (this !== strictHistory) {
                        throw new TypeError('Illegal invocation: this !== window.history');
                    }
                    unboundReceiverCalls++;
                    unboundCapturedState = data;
                    capturedUrl = url;
                },
            };
            const nullStateUrl = writePermalinkToHistory({
                fields: { M_s: 5.8e5 },
            });
            assert.equal(nullStateUrl, '/calculator/?utm_source=arxiv&v=1&ms=580000#solver');
            assert.equal(unboundReceiverCalls, 1);
            assert.equal(gtagMonkeyPatchedCalls, 0);
            assert.equal(unboundCapturedState, null, 'Stateless null history.state must remain null');
        } finally {
            if (prevWindow === undefined) delete gObj.window;
            else gObj.window = prevWindow;
        }

        // 2. Source attribution in Markdown, LaTeX, and JSON exporters (with zero U+2014 em-dashes)
        const sampleBundle = {
            fields: { M_s: 5.8e5, A_ex: 1.5e-11, K_u1: 8.0e5 },
            statics: null,
        };
        const mdOut = formatMarkdownExport(sampleBundle);
        const texOut = formatLatexExport(sampleBundle);
        const jsonOut = formatJsonExport(sampleBundle);
        assert.equal(mdOut.includes('- **Source**: https://peiyucai.com/calculator'), true);
        assert.equal(
            texOut.startsWith(
                '% Generated by Micromagnetic & MuMax3 Calculator (https://peiyucai.com/calculator)\n',
            ),
            true,
        );
        assert.equal(JSON.parse(jsonOut).generator, 'https://peiyucai.com/calculator');
        assert.equal(mdOut.includes('\u2014'), false);
        assert.equal(texOut.includes('\u2014'), false);
        assert.equal(jsonOut.includes('\u2014'), false);
    });

    it('validates CITATION.cff (including public/CITATION.cff parity & ORCID checksum), llms.txt, template privacy/a11y guards, and built dist/ invariants', async (t) => {
        const rootCff = fs.readFileSync(path.join(REPO_ROOT, 'CITATION.cff'), 'utf8');
        const publicCff = fs.readFileSync(path.join(REPO_ROOT, 'public', 'CITATION.cff'), 'utf8');
        assert.equal(
            rootCff,
            publicCff,
            'Root CITATION.cff and public/CITATION.cff must stay byte-for-byte identical',
        );
        assert.equal(rootCff.includes('\r\n'), false, 'CITATION.cff must use LF line endings');
        assert.equal(rootCff.includes('\t'), false, 'CITATION.cff must not contain tab indentation');
        assert.equal(rootCff.includes('\u2014'), false, 'CITATION.cff must contain zero U+2014 em-dashes');
        assert.match(rootCff, /^cff-version:\s*1\.2\.0$/m);
        assert.match(rootCff, /^type:\s*software$/m);
        assert.match(rootCff, /^license:\s*MIT$/m);
        assert.match(rootCff, /^date-released:\s*"\d{4}-\d{2}-\d{2}"$/m);
        assert.match(rootCff, /^url:\s*"https:\/\/peiyucai\.com\/calculator\/"$/m);
        assert.match(
            rootCff,
            /^authors:\n {2}- family-names: "Cai"\n {4}given-names: "PeiYu"\n {4}affiliation: "[^"]+"\n {4}orcid: "https:\/\/orcid\.org\/0000-0002-3903-8941"\n/m,
            'CITATION.cff authors block must preserve valid 2-space/4-space YAML sequence-mapping indentation',
        );

        const orcidMatch = rootCff.match(/orcid:\s*"https:\/\/orcid\.org\/(\d{4}-\d{4}-\d{4}-\d{3}[\dX])"/);
        assert.ok(orcidMatch && orcidMatch[1], 'Expected valid ORCID URL in CITATION.cff');
        const orcidDigits = orcidMatch[1].replace(/-/g, '');
        let total = 0;
        for (let i = 0; i < 15; i++) {
            total = (total + Number(orcidDigits[i])) * 2;
        }
        const remainder = total % 11;
        const resultDigit = (12 - remainder) % 11;
        const expectedCheck = resultDigit === 10 ? 'X' : String(resultDigit);
        assert.equal(orcidDigits[15], expectedCheck, 'ORCID ISO-7064 Mod 11-2 checksum mismatch');

        const llmsTxt = fs.readFileSync(path.join(REPO_ROOT, 'public', 'llms.txt'), 'utf8');
        assert.equal(llmsTxt.includes('\r\n'), false, 'public/llms.txt must use LF line endings');
        assert.equal(llmsTxt.includes('\u2014'), false, 'public/llms.txt must contain zero U+2014 em-dashes');
        assert.equal(llmsTxt.includes('https://peiyucai.com/calculator/'), true);
        assert.equal(llmsTxt.includes('https://peiyucai.com/CITATION.cff'), true);
        assert.equal(
            llmsTxt.includes('blob/main/CITATION.cff'),
            false,
            'public/llms.txt must link first-party https://peiyucai.com/CITATION.cff instead of unverified external blob/main',
        );

        const headersTxt = fs.readFileSync(path.join(REPO_ROOT, 'public', '_headers'), 'utf8');
        assert.equal(headersTxt.includes('/CITATION.cff'), true);
        assert.equal(headersTxt.includes('/llms.txt'), true);

        const baseLayoutSrc = fs.readFileSync(
            path.join(REPO_ROOT, 'src', 'layouts', 'BaseLayout.astro'),
            'utf8',
        );
        assert.equal(
            baseLayoutSrc.includes('isIndexable && <link rel="canonical"'),
            true,
            'BaseLayout.astro must suppress <link rel="canonical"> on noindex pages such as 404.html',
        );
        assert.equal(
            baseLayoutSrc.includes('__portfolioNativeReplaceState'),
            true,
            'BaseLayout.astro must capture native replaceState before gtag.js loads',
        );
        assert.equal(
            baseLayoutSrc.includes("window.gtag('set',"),
            true,
            'BaseLayout.astro must scrub persistent gtag defaults via gtag("set", ...)',
        );
        assert.equal(
            baseLayoutSrc.includes('location.search'),
            false,
            'BaseLayout.astro must never transmit window.location.search to analytics',
        );

        const calcOgBytes = fs.readFileSync(path.join(REPO_ROOT, 'public', 'calculator-og.png'));
        assert.ok(calcOgBytes.length > 24, 'public/calculator-og.png must be non-empty');
        assert.deepEqual(
            [...calcOgBytes.subarray(0, 8)],
            [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
            'public/calculator-og.png must start with a valid 8-byte PNG signature',
        );
        assert.equal(calcOgBytes.subarray(12, 16).toString('ascii'), 'IHDR');
        assert.equal(calcOgBytes.readUInt32BE(16), 1200, 'calculator-og.png width must be 1200 px');
        assert.equal(calcOgBytes.readUInt32BE(20), 630, 'calculator-og.png height must be 630 px');

        const calcAstroSrc = fs.readFileSync(
            path.join(REPO_ROOT, 'src', 'pages', 'calculator.astro'),
            'utf8',
        );
        assert.equal(
            calcAstroSrc.includes('ogImage="calculator-og.png"') &&
                calcAstroSrc.includes('twitterCard="summary_large_image"') &&
                calcAstroSrc.includes('property="og:image:type" content="image/png"') &&
                calcAstroSrc.includes('property="og:image:width" content="1200"') &&
                calcAstroSrc.includes('property="og:image:height" content="630"'),
            true,
            'calculator.astro must configure calculator-og.png (1200x630 PNG) and summary_large_image Twitter card',
        );
        assert.equal(
            calcAstroSrc.includes('<aside'),
            false,
            'calculator.astro must not nest a duplicate-labeled <aside> landmark inside <main>',
        );
        assert.equal(
            calcAstroSrc.includes('toBaseHref("/CITATION.cff")'),
            true,
            'calculator.astro must link first-party /CITATION.cff',
        );
        assert.equal(
            calcAstroSrc.includes('Reflect.get(document, "execCommand")'),
            true,
            'calculator.astro BibTeX copy control must include textarea fallback when navigator.clipboard is unavailable',
        );
        assert.equal(
            calcAstroSrc.includes('<strong>蔡培煜</strong>') &&
                calcAstroSrc.includes('<strong>PeiYu Cai</strong>') &&
                calcAstroSrc.includes('author  = {Cai, PeiYu}'),
            true,
            'calculator.astro must use 蔡培煜 in Chinese citation prose while preserving PeiYu Cai in English prose and BibTeX',
        );

        // Compact reference strip & unified unit/symbol/code typography invariants in calculator.astro
        const astroDetailsTags = [...calcAstroSrc.matchAll(/<details\b[^>]*>/gi)];
        assert.equal(
            astroDetailsTags.length,
            2,
            `Expected 2 collapsible <details> triggers in calculator.astro reference strip, got ${astroDetailsTags.length}`,
        );
        assert.equal(
            /<details\b[^>]*\bopen\b/i.test(calcAstroSrc),
            false,
            'Reference <details> triggers in calculator.astro must remain collapsed by default (no open attribute)',
        );
        assert.equal(
            calcAstroSrc.includes('100% browser-local · SI base units · MIT License') &&
                calcAstroSrc.includes('100% 浏览器本地计算 · SI 国际单位基准 · MIT 开源许可'),
            true,
            'calculator.astro reference strip must display concise bilingual single-line summary',
        );
        assert.equal(
            /[\u00b2\u00b3\u2070-\u209f]/.test(calcAstroSrc) || calcAstroSrc.includes('&sup'),
            false,
            'calculator.astro must use semantic <sub>/<sup> instead of Unicode or HTML-entity superscript/subscript characters',
        );
        const forbiddenUnitInCodeRegex =
            /<code\b[^>]*>\s*(?:emu\/g|emu\/cm[\s\S]*?|emu|A\/m|T|G|20(?:&deg;|\u00b0)?|(?:&mu;|\u03bc)[\s\S]*?)\s*<\/code>/;
        assert.equal(
            forbiddenUnitInCodeRegex.test(calcAstroSrc),
            false,
            'Physical units in calculator.astro must never be wrapped in <code>',
        );
        const refNotesStart = calcAstroSrc.indexOf('class="cf-reference-notes');
        assert.ok(refNotesStart > 0, 'Expected .cf-reference-notes section in calculator.astro');
        const refNotesMarkup = calcAstroSrc.slice(refNotesStart, calcAstroSrc.indexOf('<script is:inline>'));
        const inlineRefCodes = [
            ...refNotesMarkup
                .replace(/<pre\b[\s\S]*?<\/pre>/gi, '')
                .matchAll(/<code>([\s\S]*?)<\/code>/gi),
        ].map((m) => m[1]!.trim());
        const allowedRefCodeTokens = new Set(['CITATION.cff', 'Dind', '.mx3', '.ovf', 'g != 2']);
        assert.ok(inlineRefCodes.length >= 9, 'Expected literal code/file tokens in reference strip');
        for (const tok of inlineRefCodes) {
            assert.equal(
                allowedRefCodeTokens.has(tok),
                true,
                `Unexpected <code> token '${tok}' in calculator.astro reference prose (<code> is reserved strictly for literal code/file identifiers)`,
            );
        }
        const requiredUnitSpans = [
            '<span class="cf-ref-unit">20&deg;</span>',
            '<span class="cf-ref-unit">emu/g</span>',
            '<span class="cf-ref-unit">&mu;<sub>B</sub>/f.u.</span>',
            '<span class="cf-ref-unit">emu</span>',
            '<span class="cf-ref-unit">A/m</span>',
            '<span class="cf-ref-unit">emu/cm<sup>3</sup></span>',
            '<span class="cf-ref-unit">T</span>',
            '<span class="cf-ref-unit">G</span>',
        ];
        for (const unitSpan of requiredUnitSpans) {
            const occurrences = refNotesMarkup.split(unitSpan).length - 1;
            assert.equal(
                occurrences,
                2,
                `Expected unit span '${unitSpan}' in both English and Chinese methodology prose (2 occurrences), got ${occurrences}`,
            );
        }
        const requiredBilingualMathAndChemTokens = [
            '<span class="cf-ref-math"><var>l</var><sub>ex</sub></span>',
            '<span class="cf-ref-math"><var>&Delta;</var><sub>eff</sub></span>',
            '<span class="cf-ref-math"><var>K</var><sub>eff</sub></span>',
            '<span class="cf-ref-math"><var>Q</var></span>',
            '<span class="cf-ref-math"><var>D</var><sub>c</sub></span>',
            '<span class="cf-ref-math"><var>&kappa;</var> = |<var>D</var>|/<var>D</var><sub>c</sub></span>',
            '<span class="cf-ref-math">&Delta;<var>&theta;</var><sub>max</sub> &lt; <span class="cf-ref-unit">20&deg;</span></span>',
            '<span class="cf-ref-math"><var>N</var><sub>z</sub> = 1</span>',
            '<span class="cf-ref-math"><var>M</var><sub>s</sub></span>',
            '<span class="cf-ref-math"><var>&mu;</var><sub>0</sub><var>M</var><sub>s</sub></span>',
            '<span class="cf-ref-math">4&pi;<var>M</var><sub>s</sub></span>',
            '<span class="cf-ref-math"><var>J</var></span>',
            '<span class="cf-ref-math"><var>d</var></span>',
            '<span class="cf-ref-math"><var>D</var></span>',
            '<span class="cf-ref-math"><var>Q</var><sub>BL</sub></span>',
            '<span class="cf-ref-chem">Fe<sub>3</sub>GaTe<sub>2</sub></span>',
            '<span class="cf-ref-chem">Fe<sub>3</sub>GeTe<sub>2</sub></span>',
        ];
        for (const tokenMarkup of requiredBilingualMathAndChemTokens) {
            const occurrences = refNotesMarkup.split(tokenMarkup).length - 1;
            assert.equal(
                occurrences,
                2,
                `Expected symbol/formula '${tokenMarkup}' in both English and Chinese methodology prose (2 occurrences), got ${occurrences}`,
            );
        }

        // Reference strip CSS invariants: font-independent 1.5px geometric chevron (no \25B8/\25BE CJK fallback)
        // and explicit weight-400 JetBrains Mono normalization on .cf-ref-pre > code (#calc-bibtex-code)
        const calcFinalCssSrc = fs.readFileSync(
            path.join(REPO_ROOT, 'src', 'components', 'calculator', 'final', 'calc-final.css'),
            'utf8',
        );
        assert.equal(
            calcFinalCssSrc.includes('\\25B8') || calcFinalCssSrc.includes('\\25BE'),
            false,
            'calc-final.css disclosure summary must use font-independent CSS chevron instead of non-Latin Unicode triangles',
        );
        assert.equal(
            calcFinalCssSrc.includes('.cf-page-shell .cf-reference-notes .cf-ref-pre > code'),
            true,
            'calc-final.css must explicitly normalize .cf-ref-pre > code (#calc-bibtex-code) to weight 400 and inherited line-height',
        );

        // Publication preset accuracy check: local-inversion-fe3gate2.md must match actual Lee et al. (2025) catalog presets
        const catalogMod = await loadMaterialsExplorerCatalogAsync();
        const lee2025PresetIds = catalogMod.presetList
            .filter((p) => p.citation.doi === '10.1021/acsnano.5c08312')
            .map((p) => p.id);
        assert.deepEqual(lee2025PresetIds, [
            'fe3gate2-300k-lee-2025-neel-sim',
            'fe3gate2-300k-lee-2025-bulk-exp',
            'fe3gate2-2k-lee-2025-bulk-exp',
        ]);
        const localInversionMd = fs.readFileSync(
            path.join(REPO_ROOT, 'src', 'content', 'publications', 'local-inversion-fe3gate2.md'),
            'utf8',
        );
        assert.equal(
            /Both the N[eé]el and Bloch-hybrid[\s\S]*?preset/i.test(localInversionMd),
            false,
            'local-inversion-fe3gate2.md must not claim a standalone Bloch-hybrid simulation preset absent from Materials Explorer',
        );
        assert.equal(
            localInversionMd.includes('room-temperature Néel-skyrmion simulation preset') &&
                localInversionMd.includes('bulk $\\text{Fe}_3\\text{GaTe}_2$ magnetometry datasets'),
            true,
            'local-inversion-fe3gate2.md must accurately cite the Néel simulation preset and 300 K / 2 K bulk magnetometry datasets',
        );

        // Source-level Chinese name boundary checks (蔡培煜 in Chinese contexts, zero 蔡沛宇, PeiYu Cai intact in English)
        const chineseNameFiles = [
            path.join(REPO_ROOT, 'src', 'config', 'site.ts'),
            path.join(REPO_ROOT, 'src', 'config', 'pages.ts'),
            path.join(REPO_ROOT, 'src', 'config', 'social.ts'),
            path.join(REPO_ROOT, 'src', 'utils', 'schema.ts'),
            path.join(REPO_ROOT, 'src', 'layouts', 'BaseLayout.astro'),
            path.join(REPO_ROOT, 'src', 'components', 'layout', 'LeftSidebar.astro'),
            path.join(REPO_ROOT, 'src', 'components', 'layout', 'Footer.astro'),
            path.join(REPO_ROOT, 'src', 'content', 'bio.md'),
            path.join(REPO_ROOT, 'src', 'content', 'cv.md'),
            path.join(REPO_ROOT, 'src', 'pages', 'index.astro'),
            path.join(REPO_ROOT, 'src', 'pages', '404.astro'),
            path.join(REPO_ROOT, 'src', 'pages', 'calculator.astro'),
        ];
        for (const fPath of chineseNameFiles) {
            const txt = fs.readFileSync(fPath, 'utf8');
            assert.equal(
                txt.includes('蔡沛宇'),
                false,
                `Found miswritten Chinese name 蔡沛宇 in ${path.relative(REPO_ROOT, fPath)}`,
            );
        }

        // If `dist/` is built on disk, audit all 22 generated HTML routes, sitemap, and static citation artifacts
        const distDir = path.join(REPO_ROOT, 'dist');
        if (fs.existsSync(path.join(distDir, 'calculator', 'index.html'))) {
            assert.equal(fs.existsSync(path.join(distDir, 'llms.txt')), true);
            assert.equal(fs.existsSync(path.join(distDir, 'CITATION.cff')), true);
            assert.equal(fs.existsSync(path.join(distDir, 'calculator-og.png')), true);
            assert.equal(
                Buffer.compare(
                    fs.readFileSync(path.join(distDir, 'calculator-og.png')),
                    calcOgBytes,
                ),
                0,
                'dist/calculator-og.png must match public/calculator-og.png byte-for-byte',
            );
            assert.equal(
                fs.readFileSync(path.join(distDir, 'CITATION.cff'), 'utf8'),
                rootCff,
            );
            const sitemapXml = fs.readFileSync(path.join(distDir, 'sitemap-0.xml'), 'utf8');
            assert.equal(
                sitemapXml.includes('<loc>https://peiyucai.com/calculator/</loc>'),
                true,
            );
            assert.equal(sitemapXml.includes('404'), false);

            const html404 = fs.readFileSync(path.join(distDir, '404.html'), 'utf8');
            assert.equal(html404.includes('content="noindex, nofollow"'), true);
            assert.equal(
                html404.includes('rel="canonical"'),
                false,
                'dist/404.html must not emit <link rel="canonical">',
            );
            assert.equal(
                html404.includes('property="og:url"'),
                false,
                'dist/404.html must not emit og:url',
            );
            assert.equal(
                html404.includes('application/ld+json'),
                false,
                'dist/404.html must not emit JSON-LD',
            );

            // Walk all built HTML files to verify 0 KB calculator/Preact JS on non-calculator routes,
            // valid @graph JSON-LD on all 21 indexable pages, and trailing-slash internal links
            const collectHtmlFiles = (dir: string): string[] => {
                const results: string[] = [];
                for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
                    const p = path.join(dir, ent.name);
                    if (ent.isDirectory()) {
                        results.push(...collectHtmlFiles(p));
                    } else if (ent.isFile() && ent.name.endsWith('.html')) {
                        results.push(p);
                    }
                }
                return results;
            };
            const htmlFiles = collectHtmlFiles(distDir);
            assert.equal(htmlFiles.length, 22, `Expected 22 built HTML routes, got ${htmlFiles.length}`);

            let validJsonLdPages = 0;
            for (const file of htmlFiles) {
                const rel = path.relative(distDir, file).replace(/\\/g, '/');
                const html = fs.readFileSync(file, 'utf8');

                // Zero miswritten 蔡沛宇 anywhere in built HTML; sidebar & footer expose bilingual PeiYu Cai / 蔡培煜
                assert.equal(
                    html.includes('蔡沛宇'),
                    false,
                    `Miswritten Chinese name 蔡沛宇 leaked into built ${rel}`,
                );
                assert.equal(
                    html.includes('<span class="lang-en" lang="en">PeiYu Cai</span>') &&
                        html.includes('<span class="lang-zh" lang="zh-CN">蔡培煜</span>'),
                    true,
                    `Bilingual sidebar author name (PeiYu Cai / 蔡培煜) missing in ${rel}`,
                );

                // EVERY built HTML route (all 22/22, including publication/talk/teaching detail pages)
                // must emit both data-title-en (PeiYu Cai) and data-title-zh (蔡培煜, zero PeiYu Cai).
                const titleEnAttr = html.match(/<title[^>]*\bdata-title-en="([^"]+)"/i);
                const titleZhAttr = html.match(/<title[^>]*\bdata-title-zh="([^"]+)"/i);
                assert.ok(
                    titleEnAttr && titleEnAttr[1],
                    `Missing data-title-en on <title> in ${rel}`,
                );
                assert.ok(
                    titleZhAttr && titleZhAttr[1],
                    `Missing data-title-zh on <title> in ${rel}`,
                );
                assert.equal(
                    titleEnAttr[1].includes('PeiYu Cai') && !titleEnAttr[1].includes('蔡培煜'),
                    true,
                    `Expected data-title-en in ${rel} to use PeiYu Cai, got: ${titleEnAttr[1]}`,
                );
                assert.equal(
                    titleZhAttr[1].includes('蔡培煜') && !titleZhAttr[1].includes('PeiYu Cai'),
                    true,
                    `Expected data-title-zh in ${rel} to use 蔡培煜 without PeiYu Cai, got: ${titleZhAttr[1]}`,
                );

                // English-only detail pages (<article lang="en">) must not emit og:locale:alternate
                const isDetailRoute =
                    (rel.startsWith('publications/') && rel !== 'publications/index.html') ||
                    (rel.startsWith('talks/') && rel !== 'talks/index.html') ||
                    (rel.startsWith('teaching/') && rel !== 'teaching/index.html');
                if (isDetailRoute) {
                    assert.equal(
                        /<meta\b[^>]*\bproperty="og:locale:alternate"/i.test(html),
                        false,
                        `English-only detail route ${rel} must not emit <meta property="og:locale:alternate">`,
                    );
                } else {
                    assert.equal(
                        /<meta\b[^>]*\bproperty="og:locale:alternate"/i.test(html),
                        true,
                        `Bilingual route ${rel} must emit <meta property="og:locale:alternate">`,
                    );
                }

                if (rel !== 'calculator/index.html') {
                    const descZhAttr = html.match(/<title[^>]*\bdata-desc-zh="([^"]+)"/i);
                    if (descZhAttr && descZhAttr[1]) {
                        assert.equal(
                            descZhAttr[1].includes('蔡培煜') && !descZhAttr[1].includes('PeiYu Cai'),
                            true,
                            `Expected data-desc-zh in ${rel} to use 蔡培煜 without PeiYu Cai, got: ${descZhAttr[1]}`,
                        );
                    }
                }

                // Zero external CDN script or stylesheet tags
                const externalAssets = [
                    ...html.matchAll(/<(?:script[^>]+src|link[^>]+rel="stylesheet"[^>]+href)="(https?:\/\/[^"]+)"/gi),
                ];
                assert.equal(
                    externalAssets.length,
                    0,
                    `Unexpected external CDN tag in ${rel}: ${externalAssets.map((m) => m[1]).join(', ')}`,
                );

                // Internal directory links must carry trailing slashes
                for (const m of html.matchAll(/href="(\/[^"#?]*)"/g)) {
                    const hrefPath = m[1]!;
                    if (hrefPath === '/' || /\.[a-z][a-z0-9]{0,7}$/i.test(hrefPath)) continue;
                    assert.equal(
                        hrefPath.endsWith('/'),
                        true,
                        `Non-trailing-slash internal link '${hrefPath}' found in ${rel}`,
                    );
                }

                if (rel !== 'calculator/index.html') {
                    assert.equal(
                        html.includes('astro-island') ||
                            html.includes('CalcFinalApp') ||
                            html.includes('/_astro/calculator.'),
                        false,
                        `Calculator/Preact asset leaked onto static route ${rel}`,
                    );
                    assert.equal(
                        html.includes('property="og:image" content="https://peiyucai.com/ogImage.jpg"') &&
                            html.includes('name="twitter:card" content="summary"'),
                        true,
                        `Non-calculator route ${rel} must retain default ogImage.jpg and summary twitter:card`,
                    );
                    assert.equal(
                        html.includes('calculator-og.png') ||
                            html.includes('property="og:image:width"') ||
                            html.includes('property="og:image:height"'),
                        false,
                        `Calculator OG metadata leaked onto non-calculator route ${rel}`,
                    );
                }

                if (!rel.startsWith('publications/') || rel === 'publications/index.html') {
                    assert.equal(
                        html.includes('katex.min.'),
                        false,
                        `KaTeX stylesheet leaked onto math-free route ${rel}`,
                    );
                }

                if (rel !== '404.html') {
                    const ldMatch = html.match(
                        /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
                    );
                    assert.ok(ldMatch && ldMatch[1], `Missing JSON-LD script in ${rel}`);
                    const parsed = JSON.parse(ldMatch[1]) as {
                        '@context': string;
                        '@graph': Array<Record<string, unknown>>;
                    };
                    assert.equal(parsed['@context'], 'https://schema.org');
                    assert.ok(Array.isArray(parsed['@graph']) && parsed['@graph'].length >= 3);
                    validJsonLdPages++;
                }
            }
            assert.equal(validJsonLdPages, 21);

            // Exact dist/_astro/ partition check for /calculator/ (eager vs lazy vs standalone Web Worker)
            const calcHtml = fs.readFileSync(
                path.join(distDir, 'calculator', 'index.html'),
                'utf8',
            );

            // Built dist/calculator/index.html reference-strip invariants:
            // 1. <details> collapsed by default (zero `open` attributes)
            // 2. Full static methodology + citation + BibTeX prose present in built HTML (0 B framework JS)
            // 3. Unified non-<code> physical units across both English and Chinese prose
            // 4. Every sidebar/footer element with data-title-zh or data-aria-zh also carries data-title-en / data-aria-en
            const builtDetailsTags = [...calcHtml.matchAll(/<details\b[^>]*>/gi)];
            assert.equal(
                builtDetailsTags.length,
                2,
                `Expected 2 <details> elements in built dist/calculator/index.html, got ${builtDetailsTags.length}`,
            );
            assert.equal(
                /<details\b[^>]*\bopen\b/i.test(calcHtml),
                false,
                'Built dist/calculator/index.html must not emit open attribute on reference <details>',
            );
            for (const requiredBuiltSnippet of [
                'property="og:image" content="https://peiyucai.com/calculator-og.png"',
                'property="og:image:type" content="image/png"',
                'property="og:image:width" content="1200"',
                'property="og:image:height" content="630"',
                'name="twitter:card" content="summary_large_image"',
                'name="twitter:image" content="https://peiyucai.com/calculator-og.png"',
                '100% browser-local · SI base units · MIT License',
                '100% 浏览器本地计算 · SI 国际单位基准 · MIT 开源许可',
                'id="calc-methodology-heading"',
                'id="calc-citation-heading"',
                'id="calc-copy-bibtex-btn"',
                'id="calc-bibtex-code"',
                '@software{cai2026micromagcalc,',
                'version = {3.0.0},',
                '33 single-source literature presets with DOI provenance',
                '19-code static audit',
                '<span class="cf-ref-unit">emu/g</span>',
                '<span class="cf-ref-unit">emu/cm<sup>3</sup></span>',
                '<span class="cf-ref-unit">A/m</span>',
            ]) {
                assert.equal(
                    calcHtml.includes(requiredBuiltSnippet),
                    true,
                    `Missing expected static reference snippet '${requiredBuiltSnippet}' in dist/calculator/index.html`,
                );
            }
            assert.equal(
                forbiddenUnitInCodeRegex.test(calcHtml),
                false,
                'Built dist/calculator/index.html must not wrap physical units in <code>',
            );
            for (const tagMatch of calcHtml.matchAll(/<(?!title\b)[a-z0-9-]+\b[^>]*\bdata-(?:title|aria)-zh="[^"]+"[^>]*>/gi)) {
                const tagStr = tagMatch[0]!;
                if (/\bdata-title-zh="/i.test(tagStr)) {
                    assert.equal(
                        /\bdata-title-en="[^"]+"/i.test(tagStr),
                        true,
                        `Element with data-title-zh missing data-title-en in dist/calculator/index.html: ${tagStr}`,
                    );
                }
                if (/\bdata-aria-zh="/i.test(tagStr)) {
                    assert.equal(
                        /\bdata-aria-en="[^"]+"/i.test(tagStr),
                        true,
                        `Element with data-aria-zh missing data-aria-en in dist/calculator/index.html: ${tagStr}`,
                    );
                }
            }
            const astroDir = path.join(distDir, '_astro');
            const allAstroFiles = fs.readdirSync(astroDir);
            const jsFiles = allAstroFiles.filter((f) => f.endsWith('.js'));
            const cssFiles = allAstroFiles.filter((f) => f.endsWith('.css'));

            const eagerCss = [
                ...calcHtml.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="\/_astro\/([^"]+)"/g),
            ].map((m) => m[1]!);
            assert.equal(eagerCss.length, 2, `Expected 2 stylesheets on /calculator/, got ${eagerCss.join(', ')}`);

            const seedJs = new Set<string>();
            for (const m of calcHtml.matchAll(/<script[^>]+src="\/_astro\/([^"]+\.js)"/g)) {
                seedJs.add(m[1]!);
            }
            for (const m of calcHtml.matchAll(
                /\b(?:component-url|renderer-url)="\/_astro\/([^"]+\.js)"/g,
            )) {
                seedJs.add(m[1]!);
            }
            // Traverse static ESM imports (excluding dynamic `import(...)`)
            const eagerJsClosure = new Set<string>(seedJs);
            for (const fn of eagerJsClosure) {
                const code = fs.readFileSync(path.join(astroDir, fn), 'utf8');
                for (const imp of code.matchAll(/\bfrom\s*["']\.\/([^"']+\.js)["']/g)) {
                    eagerJsClosure.add(imp[1]!);
                }
                for (const sideImp of code.matchAll(/\bimport\s*["']\.\/([^"']+\.js)["']/g)) {
                    eagerJsClosure.add(sideImp[1]!);
                }
            }
            const workerFiles = jsFiles.filter((f) => f.startsWith('skyrmion.worker-'));
            assert.equal(workerFiles.length, 1, 'Expected exactly 1 standalone skyrmion.worker-*.js chunk');
            assert.equal(
                eagerJsClosure.has(workerFiles[0]!),
                false,
                'Web Worker chunk must never enter main-thread eager JS closure',
            );
            const lazyJsFiles = jsFiles.filter(
                (f) => !eagerJsClosure.has(f) && !f.startsWith('skyrmion.worker-'),
            );
            assert.ok(eagerJsClosure.size >= 10, `Expected eager JS closure >= 10 chunks, got ${eagerJsClosure.size}`);
            assert.ok(lazyJsFiles.length >= 20, `Expected >= 20 lazy async JS chunks, got ${lazyJsFiles.length}`);
            assert.equal(
                cssFiles.filter((f) => f.startsWith('katex.min.')).length,
                1,
                'Expected KaTeX CSS asset to exist solely for math-enabled publication pages',
            );

            const sizeOfAstro = (fn: string): number => fs.statSync(path.join(astroDir, fn)).size;
            const calcHtmlBytes = fs.statSync(path.join(distDir, 'calculator', 'index.html')).size;
            const homeHtmlBytes = fs.statSync(path.join(distDir, 'index.html')).size;
            const eagerCssEntries = eagerCss.map((f) => `${f}=${sizeOfAstro(f)}B`);
            const eagerCssTotal = eagerCss.reduce((acc, f) => acc + sizeOfAstro(f), 0);
            const eagerJsSorted = [...eagerJsClosure].sort(
                (a, b) => sizeOfAstro(b) - sizeOfAstro(a),
            );
            const eagerJsEntries = eagerJsSorted.map((f) => `${f}=${sizeOfAstro(f)}B`);
            const eagerJsTotal = eagerJsSorted.reduce((acc, f) => acc + sizeOfAstro(f), 0);
            const lazyJsSorted = [...lazyJsFiles].sort(
                (a, b) => sizeOfAstro(b) - sizeOfAstro(a),
            );
            const lazyJsEntries = lazyJsSorted.map((f) => `${f}=${sizeOfAstro(f)}B`);
            const lazyJsTotal = lazyJsSorted.reduce((acc, f) => acc + sizeOfAstro(f), 0);
            const workerBytes = sizeOfAstro(workerFiles[0]!);
            t.diagnostic(
                `BUNDLE_AUDIT html(calc=${calcHtmlBytes}B,home=${homeHtmlBytes}B) ` +
                    `eagerCSS(${eagerCssTotal}B:[${eagerCssEntries.join(',')}]) ` +
                    `eagerJS(${eagerJsSorted.length} files,${eagerJsTotal}B:[${eagerJsEntries.join(',')}]) ` +
                    `lazyJS(${lazyJsSorted.length} files,${lazyJsTotal}B:[${lazyJsEntries.join(',')}]) ` +
                    `worker(${workerFiles[0]}=${workerBytes}B)`,
            );
        }
    });

    it('executes BaseLayout.astro skip-link in-place focus guard, English-detail og:locale guard, and pre-pushState GA4 astro:before-swap scrubber', async () => {
        const vm = await import('node:vm');
        const baseLayoutSrc = fs.readFileSync(
            path.join(REPO_ROOT, 'src', 'layouts', 'BaseLayout.astro'),
            'utf8',
        );
        const inlineScripts = [...baseLayoutSrc.matchAll(/<script is:inline(?:\s+define:vars=\{\{[\s\S]*?\}\})?>([\s\S]*?)<\/script>/g)];
        assert.ok(inlineScripts.length >= 2, 'Expected prefs and GA4 inline scripts in BaseLayout.astro');
        const prefsScript = inlineScripts[0]![1]!;
        const ga4Script = inlineScripts[inlineScripts.length - 1]![1]!;

        // 1. Test prefsScript: skip-link click calls preventDefault() + mainEl.focus() + scrollIntoView(),
        //    and syncDocTitle updates <title> to 蔡培煜 without mutating og:locale when og:locale:alternate is absent
        const docListeners = new Map<string, Array<(ev?: unknown) => void>>();
        let mainFocused = 0;
        let mainScrolled = 0;
        const ogLocaleMeta = {
            content: 'en_US',
            setAttribute(k: string, v: string) {
                if (k === 'content') this.content = v;
            },
        };
        const titleMeta = {
            content: 'Paper Title | PeiYu Cai',
            setAttribute(k: string, v: string) {
                if (k === 'content') this.content = v;
            },
        };
        const titleNode = {
            tagName: 'TITLE',
            getAttribute(k: string) {
                if (k === 'data-title-en') return 'Paper Title | PeiYu Cai';
                if (k === 'data-title-zh') return 'Paper Title | 蔡培煜';
                return null;
            },
        };
        class PrefElement {
            id = '';
            tagName = 'A';
            parentElement: PrefElement | null = null;
            closest(sel: string): PrefElement | null {
                if (sel === 'a.skip-link[href="#main-content"]' && this.id === 'skip-link') {
                    return this;
                }
                return this.parentElement ? this.parentElement.closest(sel) : null;
            }
        }
        const skipAnchor = new PrefElement();
        skipAnchor.id = 'skip-link';
        const skipSpan = new PrefElement();
        skipSpan.parentElement = skipAnchor;

        const socialLinkAttrs = new Map<string, string>([
            ['title', 'PeiYu Cai on ORCID'],
            ['aria-label', 'PeiYu Cai on ORCID'],
            ['data-title-en', 'PeiYu Cai on ORCID'],
            ['data-title-zh', '蔡培煜的 ORCID 主页'],
            ['data-aria-en', 'PeiYu Cai on ORCID'],
            ['data-aria-zh', '蔡培煜的 ORCID 主页'],
        ]);
        const socialLinkNode = {
            tagName: 'A',
            getAttribute: (k: string) => socialLinkAttrs.get(k) ?? null,
            setAttribute: (k: string, v: string) => {
                socialLinkAttrs.set(k, v);
            },
        };
        let langToggleClick: (() => void) | null = null;
        const langBtnNode = {
            dataset: {} as Record<string, string>,
            addEventListener(type: string, fn: () => void) {
                if (type === 'click') langToggleClick = fn;
            },
        };

        const htmlAttrs = new Map<string, string>([
            ['lang', 'en'],
            ['style', '--lightBg:#f9fafb;--darkBg:#241f1c'],
        ]);
        const mockPrefsDoc = {
            title: 'Paper Title | PeiYu Cai',
            documentElement: {
                style: { colorScheme: 'light' },
                getAttribute: (k: string) => htmlAttrs.get(k) ?? null,
                setAttribute: (k: string, v: string) => {
                    htmlAttrs.set(k, v);
                },
            },
            getElementById(id: string) {
                if (id === 'main-content') {
                    return {
                        focus() {
                            mainFocused++;
                        },
                        scrollIntoView() {
                            mainScrolled++;
                        },
                    };
                }
                if (id === 'lang-toggle') {
                    return langBtnNode;
                }
                return null;
            },
            querySelector(sel: string) {
                if (sel.includes('title[data-title-zh]')) return titleNode;
                if (sel === 'meta[property="og:locale"]') return ogLocaleMeta;
                if (sel === 'meta[property="og:locale:alternate"]') return null; // Detail page has no alternate!
                return null;
            },
            querySelectorAll(sel: string) {
                if (sel === '[data-title-zh]') return [titleNode, socialLinkNode];
                if (sel.includes('meta[name="title"]')) return [titleMeta];
                return [];
            },
            addEventListener(type: string, fn: (ev?: unknown) => void) {
                if (!docListeners.has(type)) docListeners.set(type, []);
                docListeners.get(type)!.push(fn);
            },
        };
        const storageMap = new Map<string, string>([['lang', 'zh-CN']]);
        vm.runInNewContext(prefsScript, {
            window: { matchMedia: () => ({ matches: false, addEventListener() {} }) },
            document: mockPrefsDoc,
            Element: PrefElement,
            localStorage: {
                getItem: (k: string) => storageMap.get(k) ?? null,
                setItem: (k: string, v: string) => storageMap.set(k, v),
                removeItem: (k: string) => storageMap.delete(k),
            },
            navigator: { language: 'zh-CN' },
        });
        assert.equal(mockPrefsDoc.title, 'Paper Title | 蔡培煜');
        assert.equal(titleMeta.content, 'Paper Title | 蔡培煜');
        assert.equal(socialLinkAttrs.get('title'), '蔡培煜的 ORCID 主页');
        assert.equal(socialLinkAttrs.get('aria-label'), '蔡培煜的 ORCID 主页');
        assert.equal(
            ogLocaleMeta.content,
            'en_US',
            'Detail route without og:locale:alternate must keep og:locale=en_US',
        );

        // Bind controls and verify full en -> zh-CN -> en round-trip on LeftSidebar social attributes
        for (const fn of docListeners.get('DOMContentLoaded') ?? []) {
            fn();
        }
        assert.equal(typeof langToggleClick, 'function');
        langToggleClick!(); // zh-CN -> en
        assert.equal(htmlAttrs.get('lang'), 'en');
        assert.equal(mockPrefsDoc.title, 'Paper Title | PeiYu Cai');
        assert.equal(socialLinkAttrs.get('title'), 'PeiYu Cai on ORCID');
        assert.equal(socialLinkAttrs.get('aria-label'), 'PeiYu Cai on ORCID');
        langToggleClick!(); // en -> zh-CN
        assert.equal(htmlAttrs.get('lang'), 'zh-CN');
        assert.equal(socialLinkAttrs.get('title'), '蔡培煜的 ORCID 主页');
        assert.equal(socialLinkAttrs.get('aria-label'), '蔡培煜的 ORCID 主页');
        langToggleClick!(); // zh-CN -> en
        assert.equal(htmlAttrs.get('lang'), 'en');
        assert.equal(socialLinkAttrs.get('title'), 'PeiYu Cai on ORCID');
        assert.equal(socialLinkAttrs.get('aria-label'), 'PeiYu Cai on ORCID');

        let prevented = false;
        for (const fn of docListeners.get('click') ?? []) {
            fn({
                target: { parentElement: skipSpan },
                preventDefault() {
                    prevented = true;
                },
            });
        }
        assert.equal(prevented, true, 'Skip-link click must call preventDefault() before <ClientRouter />');
        assert.equal(mainFocused, 1);
        assert.equal(mainScrolled, 1);

        // 2. Test ga4Script: astro:before-swap scrubs page_location, page_path, and page_referrer
        //    BEFORE moveToLocation() calls history.pushState on `/calculator/?v=1&ms=750000`
        const ga4DocListeners = new Map<string, Array<(ev?: unknown) => void>>();
        const winListeners = new Map<string, Array<() => void>>();
        const dataLayerCalls: unknown[][] = [];
        const nativeReplaceFn = function () {};
        const mockGa4Win: Record<string, unknown> = {
            location: {
                hostname: 'peiyucai.com',
                origin: 'https://peiyucai.com',
                pathname: '/calculator/',
                search: '?v=1&ms=750000&di=0.00107',
                href: 'https://peiyucai.com/calculator/?v=1&ms=750000&di=0.00107',
            },
            history: {
                replaceState: nativeReplaceFn,
            },
            addEventListener(type: string, fn: () => void) {
                if (!winListeners.has(type)) winListeners.set(type, []);
                winListeners.get(type)!.push(fn);
            },
        };
        vm.runInNewContext(ga4Script, {
            ga4Id: 'G-18Z4J607QE',
            window: mockGa4Win,
            URL,
            Date,
            setTimeout: () => 1,
            document: {
                referrer: 'https://peiyucai.com/calculator/?v=1&secret=123',
                head: { appendChild() {} },
                createElement: () => ({}),
                addEventListener(type: string, fn: (ev?: unknown) => void) {
                    if (!ga4DocListeners.has(type)) ga4DocListeners.set(type, []);
                    ga4DocListeners.get(type)!.push(fn);
                },
            },
        });
        assert.equal(typeof mockGa4Win.__portfolioNativeReplaceState, 'function');

        // Trigger initial user interaction to load analytics while on `/calculator/?v=1&ms=750000`
        for (const fn of winListeners.get('click') ?? []) {
            fn();
        }
        const dl = mockGa4Win.dataLayer as Array<ArrayLike<unknown>>;
        assert.ok(Array.isArray(dl) && dl.length >= 3);
        for (const entry of dl) {
            dataLayerCalls.push(Array.from(entry));
        }
        const serializedInitial = JSON.stringify(dataLayerCalls);
        assert.equal(serializedInitial.includes('ms=750000'), false);
        assert.equal(serializedInitial.includes('secret=123'), false);

        // Fire astro:before-swap going from `/calculator/?v=1&ms=750000` -> `/publications/?filter=secret`
        dataLayerCalls.length = 0;
        dl.length = 0;
        for (const fn of ga4DocListeners.get('astro:before-swap') ?? []) {
            fn({
                to: new URL('https://peiyucai.com/publications/?filter=secret#top'),
            });
        }
        assert.equal(dl.length, 1, 'Expected gtag("set", ...) during astro:before-swap');
        const beforeSwapArgs = Array.from(dl[0]!);
        assert.equal(beforeSwapArgs[0], 'set');
        assert.deepEqual(JSON.parse(JSON.stringify(beforeSwapArgs[1])), {
            page_location: 'https://peiyucai.com/publications/',
            page_path: '/publications/',
            page_referrer: 'https://peiyucai.com/calculator/',
        });
    });

    it('executes calculator.astro BibTeX clipboard inline script across async clipboard, textarea fallback, Text-node targets, and rapid-click timers', async () => {
        const vm = await import('node:vm');
        const calcAstroSrc = fs.readFileSync(
            path.join(REPO_ROOT, 'src', 'pages', 'calculator.astro'),
            'utf8',
        );
        const scriptMatch = calcAstroSrc.match(/<script is:inline>([\s\S]*?)<\/script>/);
        assert.ok(scriptMatch && scriptMatch[1], 'Expected inline BibTeX copy script in calculator.astro');
        const bibtexConstMatch = calcAstroSrc.match(/const bibtexSnippet = `([\s\S]*?)`;/);
        assert.ok(bibtexConstMatch && bibtexConstMatch[1], 'Expected bibtexSnippet constant in calculator.astro');
        const expectedBibtex = bibtexConstMatch[1].replace(/\\\\/g, '\\');

        class MockElement {
            id = '';
            tagName = 'DIV';
            open = false;
            textContent = '';
            tabIndex = 0;
            value = '';
            style: Record<string, string> = {};
            attrs = new Map<string, string>();
            parentElement: MockElement | null = null;
            focusedCount = 0;
            removed = false;
            childrenMap = new Map<string, MockElement>();
            setAttribute(k: string, v: string) {
                this.attrs.set(k, v);
            }
            getAttribute(k: string) {
                return this.attrs.get(k) ?? null;
            }
            focus(_opts?: unknown) {
                this.focusedCount++;
            }
            select() {}
            setSelectionRange(_a: number, _b: number) {}
            remove() {
                this.removed = true;
            }
            closest(sel: string): MockElement | null {
                if (sel === '#calc-copy-bibtex-btn' && this.id === 'calc-copy-bibtex-btn') {
                    return this;
                }
                if (sel === 'details' && this.tagName === 'DETAILS') {
                    return this;
                }
                return this.parentElement ? this.parentElement.closest(sel) : null;
            }
            querySelector(sel: string): MockElement | null {
                return this.childrenMap.get(sel) ?? null;
            }
        }

        const btn = new MockElement();
        btn.id = 'calc-copy-bibtex-btn';
        btn.tagName = 'BUTTON';
        btn.setAttribute('data-label-en', 'Copy BibTeX');
        btn.setAttribute('data-label-zh', '复制 BibTeX');
        btn.setAttribute('data-copied-en', 'Copied BibTeX');
        btn.setAttribute('data-copied-zh', '已复制 BibTeX');

        const enSpan = new MockElement();
        enSpan.textContent = 'Copy BibTeX';
        enSpan.parentElement = btn;
        const zhSpan = new MockElement();
        zhSpan.textContent = '复制 BibTeX';
        zhSpan.parentElement = btn;
        btn.childrenMap.set('[data-bibtex-btn-en]', enSpan);
        btn.childrenMap.set('[data-bibtex-btn-zh]', zhSpan);

        // Place #calc-bibtex-code inside a collapsed <details> panel while #calc-copy-bibtex-btn stays outside
        const collapsedCitationDetails = new MockElement();
        collapsedCitationDetails.tagName = 'DETAILS';
        collapsedCitationDetails.open = false;
        const preEl = new MockElement();
        preEl.tagName = 'PRE';
        preEl.parentElement = collapsedCitationDetails;
        const codeEl = new MockElement();
        codeEl.id = 'calc-bibtex-code';
        codeEl.tagName = 'CODE';
        codeEl.parentElement = preEl;
        codeEl.textContent = expectedBibtex;

        assert.equal(btn.closest('details'), null, '#calc-copy-bibtex-btn must stay outside <details>');
        assert.equal(codeEl.closest('details'), collapsedCitationDetails);
        assert.equal(collapsedCitationDetails.open, false);

        const priorFocusEl = new MockElement();

        let clickHandler: ((ev: { target: unknown }) => void) | null = null;
        let clipboardShouldFail = false;
        const asyncCopied: string[] = [];
        let execCopyCount = 0;
        let createdTextarea: MockElement | null = null;

        let nextTimerId = 1;
        const activeTimers = new Map<number, () => void>();

        const mockDoc = {
            activeElement: priorFocusEl,
            body: {
                appendChild(el: MockElement) {
                    createdTextarea = el;
                },
            },
            addEventListener(type: string, fn: (ev: { target: unknown }) => void) {
                if (type === 'click') clickHandler = fn;
            },
            getElementById(id: string) {
                return id === 'calc-bibtex-code' ? codeEl : null;
            },
            createElement(tag: string) {
                assert.equal(tag, 'textarea');
                return new MockElement();
            },
            execCommand(cmd: string) {
                if (cmd === 'copy') {
                    execCopyCount++;
                    return true;
                }
                return false;
            },
        };

        const mockWindow: Record<string, unknown> = {};
        const sandbox = {
            window: mockWindow,
            document: mockDoc,
            Element: MockElement,
            HTMLElement: MockElement,
            Reflect,
            Boolean,
            navigator: {
                clipboard: {
                    async writeText(t: string) {
                        if (clipboardShouldFail) throw new Error('Clipboard blocked');
                        asyncCopied.push(t);
                    },
                },
            },
            setTimeout(fn: () => void, _ms: number) {
                const id = nextTimerId++;
                activeTimers.set(id, fn);
                return id;
            },
            clearTimeout(id: number) {
                activeTimers.delete(id);
            },
        };

        vm.runInNewContext(scriptMatch[1], sandbox);
        assert.equal(typeof clickHandler, 'function');

        // 1. Click on a non-Element Text node inside enSpan while <details> is collapsed + rapid second click cancels first timer
        clickHandler!({ target: { parentElement: enSpan } });
        await new Promise((r) => setImmediate(r));
        assert.equal(asyncCopied.length, 1);
        assert.equal(asyncCopied[0], expectedBibtex);
        assert.equal(asyncCopied[0]!.includes('version = {3.0.0}'), true);
        assert.equal(collapsedCitationDetails.open, false, 'Clicking Copy BibTeX must leave collapsed <details> closed');
        assert.equal(enSpan.textContent, 'Copied BibTeX');
        assert.equal(zhSpan.textContent, '已复制 BibTeX');
        assert.equal(activeTimers.size, 1);
        const firstTimerId = [...activeTimers.keys()][0]!;

        // Rapid second click replaces first timer cleanly
        clickHandler!({ target: enSpan });
        await new Promise((r) => setImmediate(r));
        assert.equal(asyncCopied.length, 2);
        assert.equal(activeTimers.has(firstTimerId), false, 'First timer must be cleared on rapid re-click');
        assert.equal(activeTimers.size, 1);

        // Fire active timer -> labels restore
        const secondTimerFn = [...activeTimers.values()][0]!;
        activeTimers.clear();
        secondTimerFn();
        assert.equal(enSpan.textContent, 'Copy BibTeX');
        assert.equal(zhSpan.textContent, '复制 BibTeX');

        // 2. Async clipboard rejection while <details> is collapsed falls back to offscreen <textarea> + execCommand('copy') + focus restoration
        clipboardShouldFail = true;
        clickHandler!({ target: btn });
        await new Promise((r) => setImmediate(r));
        assert.equal(execCopyCount, 1);
        assert.ok(createdTextarea !== null);
        assert.equal((createdTextarea as MockElement).value, expectedBibtex);
        assert.equal(collapsedCitationDetails.open, false);
        assert.equal((createdTextarea as MockElement).removed, true);
        assert.equal(priorFocusEl.focusedCount, 1, 'Previous focused element must be restored after fallback copy');
        assert.equal(enSpan.textContent, 'Copied BibTeX');
    });
});
