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
    computed,
    computeFresnelLtemRgbaBuffer,
    computeMuMax3DemagFftPadding,
    computeNeelChiralityPreview,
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
    formatDisplayNumber,
    formatJsonExport,
    formatLatexExport,
    formatMarkdownExport,
    formatMx3ExportAsync,
    formatSiScientificNumber,
    formatUnitOptionLabel,
    getFieldInputAttributes,
    getRegisteredHpcEstimatorProvider,
    isDimensionlessFieldSpec,
    loadFeaturedMaterialsCatalogAsync,
    loadMaterialsExplorerCatalogAsync,
    loadTopologyModule,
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

        // Now load Huang et al. (2026) Fe3GaTe2 300 K (`300 x 300 x 15`, `4 x 4 x 4 nm^3`, `Delta_eff = 8.214 nm`)
        await store.applyMaterialsPresetCleanAsync('fe3gate2-300k-huang-2026-synapse-sim');
        const huangMh = store.meshHealth.value;
        assert.ok(huangMh !== null && huangMh.valid);
        assert.equal(huangMh.activeGrade, 'pass'); // 4 nm / 8.214 nm = 0.487 < 0.50
        assert.equal(huangMh.wallAngleStatus, 'refinement-advisory'); // 27.9 deg > 20 deg
        assert.equal(store.thickFlake1DCaveat.value.triggered, true); // t = 60 nm > l_ex = 9.19 nm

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

        // Mobile keypad sign-flip on `'0'` stages `'-'` (not `'-0'`) and never spoofs `isFocused` when blurred
        assert.equal(flipDraftStringSign('0'), '-');
        assert.equal(flipDraftStringSign('-0'), '0');

        const unitMode = signal<'engineering' | 'si'>('engineering');
        const bzField = createNumericFieldController({
            fieldKey: 'B_z',
            initialSiValue: 0,
            unitSystem: unitMode,
        });
        assert.equal(bzField.isFocused.value, false);
        bzField.flipSign();
        assert.equal(bzField.isFocused.value, false);
        assert.equal(bzField.displayText.value, '-');
        assert.equal(bzField.validationError.value?.code, 'incomplete-number');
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

    it('splits featured (12) vs full (33) Materials Explorer into distinct Vite async chunks and hydrates featured presets cleanly', async () => {
        const featuredSnap = await loadFeaturedMaterialsCatalogAsync();
        assert.equal(featuredSnap.featuredPresetList.length, 12);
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
        const finalAstroPath = path.join(REPO_ROOT, 'src', 'pages', 'dev-tools', 'calc-final.astro');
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
                presetStore.demagMode.value,
                'thin-film',
                `Expected demagMode reset to thin-film on ${preset.id}`,
            );
            assert.equal(
                presetStore.fields.PBC_x.siValue.value,
                0,
                `Expected PBC_x reset to 0 on ${preset.id}`,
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
                assert.equal(
                    mh.activeGrade,
                    'pass',
                    `Expected recommendedMesh activeGrade === 'pass' on ${preset.id}, got ${mh.activeGrade}`,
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
            const thermMod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/LabThermalMultiscale.tsx',
            );
            const mx3Mod = await viteSsr.ssrLoadModule(
                '/src/components/calculator/final/LabMx3Magnetometry.tsx',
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
                159,
                `Expected 159 unified (i) parameter cards (78 derived + 81 inputs), got ${dictKeys.length}`,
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
                    h(thermMod.LabThermalMultiscale, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        activeSubTab: 'thermal',
                    }),
                ),
                multiscaleAdv: renderToString(
                    h(thermMod.LabThermalMultiscale, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        activeSubTab: 'multiscale',
                    }),
                ),
                mx3AuditAdv: renderToString(
                    h(mx3Mod.LabMx3Magnetometry, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        importedMx3State: null,
                        activeSubTab: 'mx3-audit',
                    }),
                ),
                squidAdv: renderToString(
                    h(mx3Mod.LabMx3Magnetometry, {
                        store: ssrStore,
                        disclosureMode: 'advanced',
                        importedMx3State: null,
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
                'in_atom_conv',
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
    });

    it('verifies Stage 4-R3 uniform SI scientific notation, Safari deferred-blit per-canvas scratch isolation, reserved HPC hooks, and 5-tab UI hygiene', async () => {
        // 1. Uniform SI scientific notation across formatSiScientificNumber, SI previews, SI inputs, and SI readouts
        assert.equal(formatSiScientificNumber(0, 5), '0');
        assert.equal(formatSiScientificNumber(-0, 5), '0');
        assert.equal(formatSiScientificNumber(211366.353734, 5), '2.1137e5');
        assert.equal(formatSiScientificNumber(5.04804349433e-9, 5), '5.048e-9');
        assert.equal(formatSiScientificNumber(0.728820263418, 5), '7.2882e-1');
        assert.equal(formatSiScientificNumber(3.784912, 5), '3.7849e0');
        assert.equal(formatSiScientificNumber(580000, 12), '5.8e5');
        assert.equal(formatSiScientificNumber(-0.003, 12), '-3e-3');

        // Small-exponent SI previews (`0.25 T`, `1.5 T`) now also format in uniform scientific notation
        const pDeci = buildStructuredSiPreview(0.25, 'T');
        assert.ok(pDeci !== null);
        assert.equal(pDeci.useScientific, true);
        assert.equal(pDeci.copyText, '2.5e-1');
        assert.equal(pDeci.plainText, '= 2.5 x 10^-1 T');

        const pUnitExp = buildStructuredSiPreview(1.5, 'T');
        assert.ok(pUnitExp !== null);
        assert.equal(pUnitExp.useScientific, true);
        assert.equal(pUnitExp.copyText, '1.5e0');
        assert.equal(pUnitExp.plainText, '= 1.5 x 10^0 T');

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
                assert.match(
                    disp.valueText,
                    /^-?\d+(?:\.\d+)?e[+-]?\d+$/,
                    `Expected SI readout '${disp.valueText}' to use scientific notation`,
                );
                assert.match(
                    disp.siPreviewText ?? '',
                    /^-?\d+(?:\.\d+)?e[+-]?\d+$/,
                    `Expected siPreviewText '${String(disp.siPreviewText)}' to use scientific notation`,
                );
                assert.match(
                    disp.siCopyText ?? '',
                    /^-?\d+(?:\.\d+)?e[+-]?\d+$/,
                    `Expected siCopyText '${String(disp.siCopyText)}' to use scientific notation`,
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
});
