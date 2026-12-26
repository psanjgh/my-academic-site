import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
    Bi,
    CSS_VAR_SVG_PALETTE,
    DESIGN_CONTRACT,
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
    computeNeelChiralityPreview,
    computeQuantityDelta,
    computeQuiverArrows,
    computeSpinTextureRgbaBuffer,
    convertExperimentalMagnetizationAsync,
    createBrowserRuntime,
    createCalculatorStore,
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
    getFieldInputAttributes,
    loadMaterialsExplorerCatalogAsync,
    normalizeNumericInputString,
    paintFresnelLtemCanvas,
    paintSpinTextureCanvas,
    parseChemicalFormulaAsync,
    parseFieldInput,
    pickBilingual,
    renderSvgPlotToString,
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
});
