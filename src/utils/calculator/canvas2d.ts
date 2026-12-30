/**
 * Zero-Library HiDPI (`devicePixelRatio`) Canvas 2D Spin-Texture & Zero-Tilt
 * Fresnel L-TEM Defocus Painter (`src/utils/calculator/canvas2d.ts`).
 *
 * Separates pure headless mathematical pixel/vector kernels (`spinToRgb`,
 * `computeSpinTextureRgbaBuffer`, `computeFresnelLtemRgbaBuffer`, `computeQuiverArrows`)
 * from Canvas 2D context drawing (`paintSpinTextureCanvas`, `paintFresnelLtemCanvas`)
 * so every pixel color, curl symmetry, and HiDPI transform is verifiable in Node `node --test`.
 *
 * Coordinate convention:
 * - Physical `(x, y)` is right-handed Cartesian (`+x` right, `+y` up), indexed in
 *   `SpinTextureSampledGrid.flatSpins` as `offset = 3 * (ix * Ny + iy)`.
 * - Screen `(col, row)` maps `col = ix` (left-to-right) and `row = (Ny - 1) - iy`
 *   (top-to-bottom), with quiver arrow screen vector `(+mx, -my)` so radial outward
 *   Neel textures and counter-clockwise Bloch vortices preserve exact visual chirality.
 */

import { isFiniteNumber, isPositiveFinite, normalizeZero } from '../micromag/types.ts';
import type { SpinTextureSampledGrid } from '../micromag/topology.ts';

export interface RgbTuple {
    readonly r: number;
    readonly g: number;
    readonly b: number;
}

/**
 * Dual 2D real-space spin colormap modes:
 * - `'mz-burd'`: Pure out-of-plane `m_z` diverging Blue-White-Red (`Post_Processing` `thesis_burd`
 *   5-stop LUT: `#053061 -> #4393C3 -> #F7F7F7 -> #D6604D -> #67001F`) paired with dual-halo in-plane quiver arrows.
 * - `'mumax3-hsl'`: Classic MuMax3 HSL azimuth hue (`atan2(m_y, m_x)`) + `m_z` lightness (`0 = black`, `1 = white`).
 */
export type SpinColormapMode = 'mz-burd' | 'mumax3-hsl';

/** Canonical 5-stop `thesis_burd` diverging `m_z` palette from `Post_Processing` (`mz in [-1, +1]`). */
export const THESIS_BURD_STOPS: ReadonlyArray<{
    readonly mz: number;
    readonly t: number;
    readonly hex: string;
    readonly rgb: RgbTuple;
}> = [
    { mz: -1.0, t: 0.0, hex: '#053061', rgb: { r: 5, g: 48, b: 97 } },
    { mz: -0.5, t: 0.25, hex: '#4393c3', rgb: { r: 67, g: 147, b: 195 } },
    { mz: 0.0, t: 0.5, hex: '#f7f7f7', rgb: { r: 247, g: 247, b: 247 } },
    { mz: 0.5, t: 0.75, hex: '#d6604d', rgb: { r: 214, g: 96, b: 77 } },
    { mz: 1.0, t: 1.0, hex: '#67001f', rgb: { r: 103, g: 0, b: 31 } },
];

/**
 * Maps `mz in [-1, +1]` to sRGB `[0..255]` via piecewise linear interpolation across
 * the 5-stop `thesis_burd` diverging Blue-White-Red palette (`#053061` at `-1`, `#F7F7F7` at `0`, `#67001F` at `+1`).
 */
export function mzToBurdRgb(mz: number): RgbTuple {
    if (!isFiniteNumber(mz)) {
        return { r: 229, g: 231, b: 235 };
    }
    const clamped = Math.min(1, Math.max(-1, mz));
    const t = 0.5 * (clamped + 1); // [0, 1]
    const scaled = Math.min(3.999999999, Math.max(0, t * 4));
    const seg = Math.min(3, Math.floor(scaled));
    const frac = scaled - seg;
    const c0 = THESIS_BURD_STOPS[seg]!.rgb;
    const c1 = THESIS_BURD_STOPS[seg + 1]!.rgb;
    return {
        r: Math.min(255, Math.max(0, Math.round(c0.r + frac * (c1.r - c0.r)))),
        g: Math.min(255, Math.max(0, Math.round(c0.g + frac * (c1.g - c0.g)))),
        b: Math.min(255, Math.max(0, Math.round(c0.b + frac * (c1.b - c0.b)))),
    };
}

/**
 * Converts a 3D spin vector `(mx, my, mz)` into standard micromagnetic HSL color-wheel
 * sRGB bytes (`[0..255]`):
 * - Azimuth `atan2(my, mx)` maps to Hue `[0, 360)` deg (`+x` red, `+y` yellow-green,
 *   `-x` cyan, `-y` violet).
 * - Out-of-plane `mz in [-1, +1]` maps to Lightness `L = 0.5 + 0.5 * mz`
 *   (`mz = +1` -> white `255,255,255`; `mz = -1` -> black `0,0,0`; `mz = 0` -> full saturation).
 */
export function spinToRgb(mx: number, my: number, mz: number): RgbTuple {
    if (!isFiniteNumber(mx) || !isFiniteNumber(my) || !isFiniteNumber(mz)) {
        return { r: 128, g: 128, b: 128 };
    }
    const clampedMz = Math.min(1, Math.max(-1, mz));
    const lightness = 0.5 + 0.5 * clampedMz;

    if (lightness <= 1e-6) {
        return { r: 0, g: 0, b: 0 };
    }
    if (lightness >= 1 - 1e-6) {
        return { r: 255, g: 255, b: 255 };
    }

    const ipMag = Math.hypot(mx, my);
    if (ipMag <= 1e-9) {
        const gray = Math.round(lightness * 255);
        return { r: gray, g: gray, b: gray };
    }

    let hueDeg = (Math.atan2(my, mx) * 180) / Math.PI;
    if (hueDeg < 0) {
        hueDeg += 360;
    }

    // Saturation S = 1.0 on standard micromagnetic color sphere
    const chroma = 1 - Math.abs(2 * lightness - 1);
    const hPrime = (hueDeg % 360) / 60;
    const x = chroma * (1 - Math.abs((hPrime % 2) - 1));
    let r1 = 0;
    let g1 = 0;
    let b1 = 0;

    if (hPrime < 1) {
        r1 = chroma;
        g1 = x;
    } else if (hPrime < 2) {
        r1 = x;
        g1 = chroma;
    } else if (hPrime < 3) {
        g1 = chroma;
        b1 = x;
    } else if (hPrime < 4) {
        g1 = x;
        b1 = chroma;
    } else if (hPrime < 5) {
        r1 = x;
        b1 = chroma;
    } else {
        r1 = chroma;
        b1 = x;
    }

    const mOffset = lightness - 0.5 * chroma;
    return {
        r: Math.min(255, Math.max(0, Math.round((r1 + mOffset) * 255))),
        g: Math.min(255, Math.max(0, Math.round((g1 + mOffset) * 255))),
        b: Math.min(255, Math.max(0, Math.round((b1 + mOffset) * 255))),
    };
}

export interface HslColorWheelSector {
    readonly index: number;
    readonly startRad: number;
    readonly endRad: number;
    readonly midMx: number;
    readonly midMy: number;
    readonly rgb: RgbTuple;
    readonly hex: string;
}

function byteToHex2(n: number): string {
    return Math.min(255, Math.max(0, Math.round(n))).toString(16).padStart(2, '0');
}

/**
 * Generates `sectorCount` chirality-locked in-plane (`m_z = 0`) HSL color-wheel annulus
 * sectors matching `spinToRgb(cos(phi), sin(phi), 0)` (`+x` right = Red, `+y` up = Yellow-Green,
 * `-x` left = Cyan, `-y` down = Violet).
 */
export function computeHslColorWheelSectors(
    sectorCount = 36,
): readonly HslColorWheelSector[] {
    const n = Math.max(12, Math.min(180, Math.trunc(sectorCount)));
    const out: HslColorWheelSector[] = new Array(n);
    const step = (2 * Math.PI) / n;
    for (let k = 0; k < n; k++) {
        const startRad = k * step;
        const endRad = (k + 1) * step;
        const midRad = 0.5 * (startRad + endRad);
        const midMx = Math.cos(midRad);
        const midMy = Math.sin(midRad);
        const rgb = spinToRgb(midMx, midMy, 0);
        const hex = `#${byteToHex2(rgb.r)}${byteToHex2(rgb.g)}${byteToHex2(rgb.b)}`;
        out[k] = Object.freeze({
            index: k,
            startRad,
            endRad,
            midMx,
            midMy,
            rgb,
            hex,
        });
    }
    return Object.freeze(out);
}

/**
 * Computes a top-to-bottom RGBA pixel buffer of the MuMax3 in-plane (`m_z = 0`) HSL
 * azimuth color wheel (`+x` right = Red `[255,0,0]`, `+y` top = Yellow-Green `[128,255,0]`,
 * `-x` left = Cyan `[0,255,255]`, `-y` bottom = Violet `[128,0,255]`; pixels outside
 * `[innerHoleRatio * R, R]` are transparent `[0,0,0,0]`).
 */
export function computeHslColorWheelRgbaBuffer(
    sizePx = 64,
    innerHoleRatio = 0.34,
): RgbaImageBuffer {
    const size = Math.max(8, Math.min(512, Math.trunc(sizePx)));
    const holeFrac = Math.min(0.85, Math.max(0, innerHoleRatio));
    const data = new Uint8ClampedArray(4 * size * size);
    const center = 0.5 * (size - 1);
    const rOuter = 0.5 * size;
    const rInner = holeFrac * rOuter;

    for (let row = 0; row < size; row++) {
        // Screen row 0 is physical +y (top), row (size - 1) is physical -y (bottom)
        const dyPhys = center - row;
        for (let col = 0; col < size; col++) {
            const dxPhys = col - center;
            const r = Math.hypot(dxPhys, dyPhys);
            if (r < rInner || r > rOuter) {
                continue;
            }
            const rgb = r <= 1e-9 ? { r: 128, g: 128, b: 128 } : spinToRgb(dxPhys / r, dyPhys / r, 0);
            const off = 4 * (row * size + col);
            data[off] = rgb.r;
            data[off + 1] = rgb.g;
            data[off + 2] = rgb.b;
            data[off + 3] = 255;
        }
    }

    return { width: size, height: size, data };
}

export interface RgbaImageBuffer {
    readonly width: number;
    readonly height: number;
    /** Row-major top-to-bottom RGBA bytes (`length === 4 * width * height`). */
    readonly data: Uint8ClampedArray;
}

/**
 * Generates an `Nx x Ny` top-to-bottom RGBA pixel buffer from a `SpinTextureSampledGrid`
 * under either `'mumax3-hsl'` (default) or `'mz-burd'` (`Post_Processing` Blue-White-Red `m_z`).
 */
export function computeSpinTextureRgbaBuffer(
    grid: SpinTextureSampledGrid,
    options?: {
        readonly colormap?: SpinColormapMode;
        /** When `true` (e.g. scalar OVF slices), zero-norm cells map to scalar `0` color instead of vacuum gray. */
        readonly treatZeroAsActive?: boolean;
    },
): RgbaImageBuffer {
    if (!grid.valid || grid.Nx < 1 || grid.Ny < 1) {
        return { width: 1, height: 1, data: new Uint8ClampedArray([128, 128, 128, 255]) };
    }
    const { Nx, Ny, flatSpins } = grid;
    const cmap: SpinColormapMode = options?.colormap ?? 'mumax3-hsl';
    const zeroIsActive = options?.treatZeroAsActive === true;
    const data = new Uint8ClampedArray(4 * Nx * Ny);

    for (let row = 0; row < Ny; row++) {
        const iy = Ny - 1 - row;
        for (let col = 0; col < Nx; col++) {
            const ix = col;
            const spinOffset = 3 * (ix * Ny + iy);
            const mx = flatSpins[spinOffset] ?? 0;
            const my = flatSpins[spinOffset + 1] ?? 0;
            const mz = flatSpins[spinOffset + 2] ?? 0;
            const normSq = mx * mx + my * my + mz * mz;
            const rgb =
                !zeroIsActive && normSq <= 1e-12
                    ? cmap === 'mz-burd'
                        ? { r: 229, g: 231, b: 235 }
                        : { r: 128, g: 128, b: 128 }
                    : cmap === 'mz-burd'
                      ? mzToBurdRgb(mz)
                      : spinToRgb(mx, my, mz);
            const pxOffset = 4 * (row * Nx + col);
            data[pxOffset] = rgb.r;
            data[pxOffset + 1] = rgb.g;
            data[pxOffset + 2] = rgb.b;
            data[pxOffset + 3] = 255;
        }
    }

    return { width: Nx, height: Ny, data };
}

/** Maximum physically valid thin-sample Fresnel L-TEM specimen tilt angle |beta| [deg]. */
export const MAX_CANVAS_LTEM_TILT_DEG = 75;

export interface FresnelLtemBufferOptions {
    /** Defocus sign (`+1` overfocus, `-1` underfocus; default `+1`). */
    readonly defocusSign?: 1 | -1;
    /** Characteristic spatial length scale [m] preventing noise amplification on curl-free Neel states. */
    readonly characteristicLength_m?: number;
    /** Periodic finite-difference wrap flag (default `false`). */
    readonly periodic?: boolean;
    /**
     * Specimen tilt angle beta [deg] around the in-plane x-axis in `[-75, +75]` (default `0`).
     * Combines foreshortened in-plane curl `(dm_y/dx - (1/cos^2(beta))*dm_x/dy)` with OOP projection
     * `-(dm_z/dx)*tan(beta)` and perpendicular `cos(beta)` geometric foreshortening under the
     * thin-sample approximation.
     */
    readonly tiltDeg?: number;
}

export interface FresnelLtemRgbaResult extends RgbaImageBuffer {
    readonly valid: boolean;
    readonly reason?: string;
    /** Maximum absolute effective phase-curl `|C_eff|` [1/m] measured on the detector grid. */
    readonly maxAbsCurlZ: number;
    /** Maximum grayscale deviation from uniform mid-gray `128` (`[0..127]`). */
    readonly maxGrayDeviation: number;
    /** Applied specimen tilt angle beta [deg] (`0` at normal incidence). */
    readonly effectiveTiltDeg: number;
    /** Perpendicular y-axis geometric foreshortening factor `cos(beta)` in `(0, 1]`. */
    readonly foreshorteningCosBeta: number;
}

/**
 * Evaluates thin-sample Fresnel L-TEM defocus intensity contrast at specimen tilt
 * angle `beta` (`options.tiltDeg`, defaulting to `0` deg normal incidence), governed by:
 *
 *   C_eff(X, Y; beta) = [(dm_y/dx - (1 / cos^2(beta)) * dm_x/dy) - (dm_z/dx)*tan(beta)]_{(x = X, y = Y / cos(beta))}
 *
 * Uses a 4th-order centered interior stencil (2nd/1st-order boundary stencil), physical
 * length-scale normalization, and symmetric integer rounding around mid-gray `128` so
 * curl-free Neel skyrmions remain uniform mid-gray (`128`) at `0` deg, exhibit classic
 * bipolar black-white crescent contrast at `+-15` deg, and invert their dominant OOP
 * crescent sign between `+15` deg and `-15` deg.
 */
export function computeFresnelLtemRgbaBuffer(
    grid: SpinTextureSampledGrid,
    options?: FresnelLtemBufferOptions,
): FresnelLtemRgbaResult {
    const failBuffer = (reason: string): FresnelLtemRgbaResult => ({
        valid: false,
        reason,
        width: 1,
        height: 1,
        data: new Uint8ClampedArray([128, 128, 128, 255]),
        maxAbsCurlZ: 0,
        maxGrayDeviation: 0,
        effectiveTiltDeg: 0,
        foreshorteningCosBeta: 1,
    });

    if (
        grid === null ||
        typeof grid !== 'object' ||
        !grid.valid ||
        grid.Nx < 2 ||
        grid.Ny < 2 ||
        !isPositiveFinite(grid.dx) ||
        !isPositiveFinite(grid.dy)
    ) {
        return failBuffer('Invalid or under-sized spin-texture grid for Fresnel L-TEM rendering');
    }

    const rawTiltDeg = options?.tiltDeg ?? 0;
    if (!isFiniteNumber(rawTiltDeg) || Math.abs(rawTiltDeg) > MAX_CANVAS_LTEM_TILT_DEG) {
        return failBuffer(
            `Specimen tilt angle tiltDeg (${String(rawTiltDeg)}) must be finite and within [-${MAX_CANVAS_LTEM_TILT_DEG}, +${MAX_CANVAS_LTEM_TILT_DEG}] deg`,
        );
    }

    const { Nx, Ny, dx, dy, flatSpins } = grid;
    const periodic = options?.periodic === true;
    const defocusSign = options?.defocusSign === -1 ? -1 : 1;
    const cleanTiltDeg = normalizeZero(rawTiltDeg);
    const tiltRad = cleanTiltDeg === 0 ? 0 : normalizeZero((cleanTiltDeg * Math.PI) / 180);
    const tanBeta = cleanTiltDeg === 0 ? 0 : normalizeZero(Math.tan(tiltRad));
    const cosBeta = cleanTiltDeg === 0 ? 1 : normalizeZero(Math.cos(tiltRad));
    const invCos2Beta = cleanTiltDeg === 0 ? 1 : 1 / (cosBeta * cosBeta);

    if (!isFiniteNumber(tanBeta) || !isPositiveFinite(cosBeta) || !isPositiveFinite(invCos2Beta)) {
        return failBuffer('Computed specimen tilt projection factors are non-finite');
    }

    const getComp = (ix: number, iy: number, comp: 0 | 1 | 2): number =>
        flatSpins[3 * (ix * Ny + iy) + comp] ?? 0;
    const wrapX = (i: number): number => ((i % Nx) + Nx) % Nx;
    const wrapY = (j: number): number => ((j % Ny) + Ny) % Ny;

    const derivX = (iy: number, ix: number, comp: 0 | 1 | 2): number => {
        if (periodic && Nx >= 5) {
            return (
                (-getComp(wrapX(ix + 2), iy, comp) +
                    8 * getComp(wrapX(ix + 1), iy, comp) -
                    8 * getComp(wrapX(ix - 1), iy, comp) +
                    getComp(wrapX(ix - 2), iy, comp)) /
                (12 * dx)
            );
        }
        if (ix >= 2 && ix <= Nx - 3) {
            return (
                (-getComp(ix + 2, iy, comp) +
                    8 * getComp(ix + 1, iy, comp) -
                    8 * getComp(ix - 1, iy, comp) +
                    getComp(ix - 2, iy, comp)) /
                (12 * dx)
            );
        }
        if (ix >= 1 && ix <= Nx - 2) {
            return (getComp(ix + 1, iy, comp) - getComp(ix - 1, iy, comp)) / (2 * dx);
        }
        if (ix === 0) {
            return (getComp(1, iy, comp) - getComp(0, iy, comp)) / dx;
        }
        return (getComp(Nx - 1, iy, comp) - getComp(Nx - 2, iy, comp)) / dx;
    };

    const derivY = (ix: number, iy: number, comp: 0 | 1 | 2): number => {
        if (periodic && Ny >= 5) {
            return (
                (-getComp(ix, wrapY(iy + 2), comp) +
                    8 * getComp(ix, wrapY(iy + 1), comp) -
                    8 * getComp(ix, wrapY(iy - 1), comp) +
                    getComp(ix, wrapY(iy - 2), comp)) /
                (12 * dy)
            );
        }
        if (iy >= 2 && iy <= Ny - 3) {
            return (
                (-getComp(ix, iy + 2, comp) +
                    8 * getComp(ix, iy + 1, comp) -
                    8 * getComp(ix, iy - 1, comp) +
                    getComp(ix, iy - 2, comp)) /
                (12 * dy)
            );
        }
        if (iy >= 1 && iy <= Ny - 2) {
            return (getComp(ix, iy + 1, comp) - getComp(ix, iy - 1, comp)) / (2 * dy);
        }
        if (iy === 0) {
            return (getComp(ix, 1, comp) - getComp(ix, 0, comp)) / dy;
        }
        return (getComp(ix, Ny - 1, comp) - getComp(ix, Ny - 2, comp)) / dy;
    };

    const sampleCurlField = new Float64Array(Nx * Ny);
    let maxAbsSampleCurl = 0;

    for (let ix = 0; ix < Nx; ix++) {
        for (let iy = 0; iy < Ny; iy++) {
            const dmyDx = derivX(iy, ix, 1);
            const dmxDy = derivY(ix, iy, 0);
            let effCurl = dmyDx - dmxDy;
            if (cleanTiltDeg !== 0) {
                const dmzDx = derivX(iy, ix, 2);
                effCurl = dmyDx - invCos2Beta * dmxDy - dmzDx * tanBeta;
            }
            const cleanCurl = Number.isFinite(effCurl) ? normalizeZero(effCurl) : 0;
            sampleCurlField[ix * Ny + iy] = cleanCurl;
            const absC = Math.abs(cleanCurl);
            if (absC > maxAbsSampleCurl) {
                maxAbsSampleCurl = absC;
            }
        }
    }

    let curlField = sampleCurlField;
    let maxAbsCurl = maxAbsSampleCurl;

    if (cleanTiltDeg !== 0) {
        curlField = new Float64Array(Nx * Ny);
        maxAbsCurl = 0;
        const halfNyMinus1 = 0.5 * (Ny - 1);
        for (let iyDet = 0; iyDet < Ny; iyDet++) {
            const uY = halfNyMinus1 + (iyDet - halfNyMinus1) / cosBeta;
            if (periodic) {
                const wrapped = ((uY % Ny) + Ny) % Ny;
                const j0 = Math.floor(wrapped) % Ny;
                const j1 = (j0 + 1) % Ny;
                const frac = wrapped - Math.floor(wrapped);
                const w0 = 1 - frac;
                for (let ix = 0; ix < Nx; ix++) {
                    const base = ix * Ny;
                    const interp =
                        w0 * (sampleCurlField[base + j0] ?? 0) +
                        frac * (sampleCurlField[base + j1] ?? 0);
                    const cleanVal = Number.isFinite(interp) ? normalizeZero(interp) : 0;
                    curlField[base + iyDet] = cleanVal;
                    const absC = Math.abs(cleanVal);
                    if (absC > maxAbsCurl) {
                        maxAbsCurl = absC;
                    }
                }
            } else if (uY >= 0 && uY <= Ny - 1) {
                const j0 = Math.min(Ny - 1, Math.floor(uY));
                const j1 = Math.min(Ny - 1, j0 + 1);
                const frac = uY - j0;
                const w0 = 1 - frac;
                for (let ix = 0; ix < Nx; ix++) {
                    const base = ix * Ny;
                    const interp =
                        w0 * (sampleCurlField[base + j0] ?? 0) +
                        frac * (sampleCurlField[base + j1] ?? 0);
                    const cleanVal = Number.isFinite(interp) ? normalizeZero(interp) : 0;
                    curlField[base + iyDet] = cleanVal;
                    const absC = Math.abs(cleanVal);
                    if (absC > maxAbsCurl) {
                        maxAbsCurl = absC;
                    }
                }
            }
        }
    }

    const charLen =
        options?.characteristicLength_m !== undefined &&
        isPositiveFinite(options.characteristicLength_m)
            ? options.characteristicLength_m
            : Math.max(0.15 * Math.min(grid.Lx, grid.Ly), Math.max(dx, dy));

    // Physical floor `0.5 / charLen` prevents amplifying tiny discretization residuals on curl-free Neel states
    const physicalCurlFloor = 0.5 / charLen;
    const normScale = Math.max(maxAbsCurl, physicalCurlFloor);

    const data = new Uint8ClampedArray(4 * Nx * Ny);
    let maxDev = 0;

    for (let row = 0; row < Ny; row++) {
        const iy = Ny - 1 - row;
        for (let col = 0; col < Nx; col++) {
            const ix = col;
            const cVal = curlField[ix * Ny + iy] ?? 0;
            // Weak-phase Fresnel contrast: Delta I / I_0 ~ -Delta_f * C_eff(X, Y; beta)
            const normalized = Math.tanh((-defocusSign * cVal * 1.4) / normScale);
            // Symmetric rounding around mid-gray 128 prevents JS Math.round(-0.5) === -0 tie asymmetry
            const scaledDelta = 118 * normalized;
            const signedOffset =
                scaledDelta === 0
                    ? 0
                    : scaledDelta > 0
                      ? Math.round(scaledDelta)
                      : -Math.round(-scaledDelta);
            const gray = Math.min(255, Math.max(0, 128 + signedOffset));
            const dev = Math.abs(gray - 128);
            if (dev > maxDev) {
                maxDev = dev;
            }
            const pxOffset = 4 * (row * Nx + col);
            data[pxOffset] = gray;
            data[pxOffset + 1] = gray;
            data[pxOffset + 2] = gray;
            data[pxOffset + 3] = 255;
        }
    }

    return {
        valid: true,
        width: Nx,
        height: Ny,
        data,
        maxAbsCurlZ: normalizeZero(maxAbsCurl),
        maxGrayDeviation: maxDev,
        effectiveTiltDeg: cleanTiltDeg,
        foreshorteningCosBeta: cosBeta,
    };
}

export interface QuiverArrowSegment {
    readonly ix: number;
    readonly iy: number;
    readonly centerXPx: number;
    readonly centerYPx: number;
    readonly tailXPx: number;
    readonly tailYPx: number;
    readonly tipXPx: number;
    readonly tipYPx: number;
    readonly wing1XPx: number;
    readonly wing1YPx: number;
    readonly wing2XPx: number;
    readonly wing2YPx: number;
    readonly inPlaneMagnitude: number;
    readonly mz: number;
}

/**
 * Computes crisp CSS-pixel quiver arrow segments over a decimated subgrid so
 * dense `256 x 256` textures display `~16 x 16` legible directional vectors.
 */
export function computeQuiverArrows(
    grid: SpinTextureSampledGrid,
    cssWidth: number,
    cssHeight: number,
    options?: {
        readonly targetArrowsPerAxis?: number;
        readonly minInPlaneMagnitude?: number;
    },
): readonly QuiverArrowSegment[] {
    if (!grid.valid || grid.Nx < 1 || grid.Ny < 1 || cssWidth <= 0 || cssHeight <= 0) {
        return Object.freeze([]);
    }

    const { Nx, Ny, flatSpins } = grid;
    const targetCount = Math.max(4, Math.min(48, Math.floor(options?.targetArrowsPerAxis ?? 16)));
    const minIp = options?.minInPlaneMagnitude ?? 0.04;

    const strideX = Math.max(1, Math.round(Nx / targetCount));
    const strideY = Math.max(1, Math.round(Ny / targetCount));
    const startX = Math.floor(((Nx - 1) % strideX) * 0.5);
    const startY = Math.floor(((Ny - 1) % strideY) * 0.5);

    const cellPxW = cssWidth / Nx;
    const cellPxH = cssHeight / Ny;
    const maxArrowLen = 0.82 * Math.min(strideX * cellPxW, strideY * cellPxH);
    const headAngle = Math.PI / 6; // 30 deg wing angle

    const arrows: QuiverArrowSegment[] = [];

    for (let ix = startX; ix < Nx; ix += strideX) {
        for (let iy = startY; iy < Ny; iy += strideY) {
            const off = 3 * (ix * Ny + iy);
            const mx = flatSpins[off] ?? 0;
            const my = flatSpins[off + 1] ?? 0;
            const mz = flatSpins[off + 2] ?? 0;
            const ipMag = Math.hypot(mx, my);
            if (!Number.isFinite(ipMag) || ipMag < minIp) {
                continue;
            }

            const cx = (ix + 0.5) * cellPxW;
            const cy = (Ny - 1 - iy + 0.5) * cellPxH;

            // Screen vector (+mx, -my) normalized and scaled by in-plane projection magnitude
            const ux = mx / ipMag;
            const uy = -my / ipMag;
            const len = maxArrowLen * Math.min(1, ipMag);
            const halfLen = 0.5 * len;

            const tailX = cx - ux * halfLen;
            const tailY = cy - uy * halfLen;
            const tipX = cx + ux * halfLen;
            const tipY = cy + uy * halfLen;

            const headLen = Math.max(2.2, 0.32 * len);
            const angle = Math.atan2(uy, ux);
            const w1x = tipX - headLen * Math.cos(angle - headAngle);
            const w1y = tipY - headLen * Math.sin(angle - headAngle);
            const w2x = tipX - headLen * Math.cos(angle + headAngle);
            const w2y = tipY - headLen * Math.sin(angle + headAngle);

            arrows.push({
                ix,
                iy,
                centerXPx: normalizeZero(cx),
                centerYPx: normalizeZero(cy),
                tailXPx: normalizeZero(tailX),
                tailYPx: normalizeZero(tailY),
                tipXPx: normalizeZero(tipX),
                tipYPx: normalizeZero(tipY),
                wing1XPx: normalizeZero(w1x),
                wing1YPx: normalizeZero(w1y),
                wing2XPx: normalizeZero(w2x),
                wing2YPx: normalizeZero(w2y),
                inPlaneMagnitude: normalizeZero(ipMag),
                mz: normalizeZero(mz),
            });
        }
    }

    return Object.freeze(arrows);
}

// ---------------------------------------------------------------------------
// HiDPI Canvas 2D DOM Painter Interfaces (Injectable for Headless Node Tests)
// ---------------------------------------------------------------------------

export interface ImageDataLike {
    readonly width: number;
    readonly height: number;
    readonly data: Uint8ClampedArray;
}

export interface OffscreenBlitContext2DLike {
    createImageData?(sw: number, sh: number): ImageDataLike;
    putImageData(imageData: ImageDataLike, dx: number, dy: number): void;
}

export interface OffscreenBlitSurfaceLike {
    width: number;
    height: number;
    getContext(contextId: '2d'): OffscreenBlitContext2DLike | null;
}

export type CanvasBlitMode = 'image-data' | 'fill-rect' | 'none';

export interface Canvas2DContextLike {
    fillStyle: string;
    strokeStyle: string;
    lineWidth: number;
    lineCap: string;
    lineJoin: string;
    imageSmoothingEnabled?: boolean;
    setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
    clearRect(x: number, y: number, w: number, h: number): void;
    fillRect(x: number, y: number, w: number, h: number): void;
    drawImage?(image: unknown, dx: number, dy: number, dw: number, dh: number): void;
    beginPath(): void;
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    stroke(): void;
}

export interface CanvasElementLike {
    width: number;
    height: number;
    style?: {
        width?: string;
        height?: string;
    };
    getContext(contextId: '2d'): Canvas2DContextLike | null;
}

export interface PaintCanvasOptions {
    readonly cssWidth: number;
    readonly cssHeight: number;
    readonly devicePixelRatio?: number;
    readonly showQuiver?: boolean;
    readonly targetArrowsPerAxis?: number;
    readonly colormap?: SpinColormapMode;
    readonly treatZeroAsActive?: boolean;
    /** Optional offscreen `Nx x Ny` surface factory override for headless unit testing. */
    readonly createScratchSurface?: (
        width: number,
        height: number,
    ) => OffscreenBlitSurfaceLike | null;
}

export interface PaintCanvasMetrics {
    readonly painted: boolean;
    readonly blitMode: CanvasBlitMode;
    readonly cssWidth: number;
    readonly cssHeight: number;
    readonly backingWidth: number;
    readonly backingHeight: number;
    readonly appliedDpr: number;
    readonly quiverArrowCount: number;
}

function clampDevicePixelRatio(rawDpr?: number): number {
    const candidate =
        rawDpr !== undefined
            ? rawDpr
            : typeof window !== 'undefined' && isPositiveFinite(window.devicePixelRatio)
              ? window.devicePixelRatio
              : 1;
    if (!isPositiveFinite(candidate)) {
        return 1;
    }
    return Math.min(4, Math.max(1, candidate));
}

interface CachedTargetScratchSurface {
    readonly surface: OffscreenBlitSurfaceLike;
    readonly hostRef: unknown;
}

/**
 * Per-target-canvas scratch surface registry (`WeakMap` keyed by destination `<canvas>`).
 *
 * Safari / WebKit GPUProcess Root-Cause Fix:
 * Reusing a single module-global `OffscreenCanvas` across two distinct target `<canvas>`
 * elements (`paintSpinTextureCanvas` followed synchronously by `paintFresnelLtemCanvas`)
 * causes WebKit's deferred DisplayList `drawImage` to replay the overwritten grayscale
 * Fresnel L-TEM buffer onto the real-space `m(x, y)` spin canvas. Keying scratch surfaces
 * per destination `<canvas>` AND preferring main-thread `document.createElement('canvas')`
 * over `OffscreenCanvas` whenever `document` is available guarantees strict cross-canvas
 * buffer isolation while preserving zero per-frame allocations on repeated draws to the
 * same destination `<canvas>`.
 */
const perTargetScratchSurfaces = new WeakMap<CanvasElementLike, CachedTargetScratchSurface>();

function isUsable2dBlitSurface(surface: OffscreenBlitSurfaceLike | null): boolean {
    if (surface === null) {
        return false;
    }
    try {
        const ctx = surface.getContext('2d');
        return ctx !== null && typeof ctx.putImageData === 'function';
    } catch {
        return false;
    }
}

function resolveBrowserScratchSurface(
    targetCanvas: CanvasElementLike,
    width: number,
    height: number,
): OffscreenBlitSurfaceLike | null {
    const cached = perTargetScratchSurfaces.get(targetCanvas);

    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
        if (cached !== undefined && cached.hostRef === document) {
            return cached.surface;
        }
        try {
            const candidate = document.createElement(
                'canvas',
            ) as unknown as OffscreenBlitSurfaceLike;
            if (isUsable2dBlitSurface(candidate)) {
                perTargetScratchSurfaces.set(targetCanvas, {
                    surface: candidate,
                    hostRef: document,
                });
                return candidate;
            }
        } catch {
            // Fall through to OffscreenCanvas or `fill-rect` fallback.
        }
    }

    if (typeof OffscreenCanvas === 'function') {
        if (cached !== undefined && cached.hostRef === OffscreenCanvas) {
            return cached.surface;
        }
        try {
            const candidate = new OffscreenCanvas(
                width,
                height,
            ) as unknown as OffscreenBlitSurfaceLike;
            if (isUsable2dBlitSurface(candidate)) {
                perTargetScratchSurfaces.set(targetCanvas, {
                    surface: candidate,
                    hostRef: OffscreenCanvas,
                });
                return candidate;
            }
        } catch {
            // Restricted environment where OffscreenCanvas lacks 2D context: fall through to null.
        }
    }

    perTargetScratchSurfaces.delete(targetCanvas);
    return null;
}

/**
 * Fast hardware-accelerated `ImageData` -> `Nx x Ny` per-canvas scratch surface -> `ctx.drawImage`
 * blit path (`O(1)` draw call, zero per-pixel CSS color string allocations), returning
 * `false` when `drawImage` or an offscreen 2D surface is unavailable.
 */
function tryBlitRgbaBufferToContext(
    targetCanvas: CanvasElementLike,
    ctx: Canvas2DContextLike,
    rgba: RgbaImageBuffer,
    cssWidth: number,
    cssHeight: number,
    customSurfaceFactory?: (width: number, height: number) => OffscreenBlitSurfaceLike | null,
): boolean {
    if (typeof ctx.drawImage !== 'function' || rgba.width < 1 || rgba.height < 1) {
        return false;
    }

    try {
        const surface =
            customSurfaceFactory !== undefined
                ? customSurfaceFactory(rgba.width, rgba.height)
                : resolveBrowserScratchSurface(targetCanvas, rgba.width, rgba.height);

        if (surface === null) {
            return false;
        }

        if (surface.width !== rgba.width) {
            surface.width = rgba.width;
        }
        if (surface.height !== rgba.height) {
            surface.height = rgba.height;
        }

        const scratchCtx = surface.getContext('2d');
        if (scratchCtx === null || typeof scratchCtx.putImageData !== 'function') {
            return false;
        }

        let imgData: ImageDataLike;
        if (typeof ImageData === 'function' && rgba.data.buffer instanceof ArrayBuffer) {
            const view = new Uint8ClampedArray(
                rgba.data.buffer,
                rgba.data.byteOffset,
                rgba.data.byteLength,
            );
            imgData = new ImageData(view, rgba.width, rgba.height);
        } else if (typeof scratchCtx.createImageData === 'function') {
            imgData = scratchCtx.createImageData(rgba.width, rgba.height);
            imgData.data.set(rgba.data);
        } else {
            imgData = {
                width: rgba.width,
                height: rgba.height,
                data: rgba.data,
            };
        }

        scratchCtx.putImageData(imgData, 0, 0);
        if ('imageSmoothingEnabled' in ctx || !Object.isFrozen(ctx)) {
            ctx.imageSmoothingEnabled = false;
            const vendorCtx = ctx as unknown as Record<string, unknown>;
            if ('webkitImageSmoothingEnabled' in vendorCtx) {
                vendorCtx.webkitImageSmoothingEnabled = false;
            }
            if ('mozImageSmoothingEnabled' in vendorCtx) {
                vendorCtx.mozImageSmoothingEnabled = false;
            }
        }
        ctx.drawImage(surface, 0, 0, cssWidth, cssHeight);
        return true;
    } catch {
        return false;
    }
}

function paintRgbaCellsToContext(
    ctx: Canvas2DContextLike,
    rgba: RgbaImageBuffer,
    cssWidth: number,
    cssHeight: number,
): void {
    const cellW = cssWidth / rgba.width;
    const cellH = cssHeight / rgba.height;
    // Slight overlap (+0.35 CSS px on interior cells) avoids sub-pixel hairline seams on fractional DPR
    for (let row = 0; row < rgba.height; row++) {
        const y = row * cellH;
        const h = row < rgba.height - 1 ? cellH + 0.35 : cssHeight - y;
        for (let col = 0; col < rgba.width; col++) {
            const x = col * cellW;
            const w = col < rgba.width - 1 ? cellW + 0.35 : cssWidth - x;
            const off = 4 * (row * rgba.width + col);
            const r = rgba.data[off] ?? 0;
            const g = rgba.data[off + 1] ?? 0;
            const b = rgba.data[off + 2] ?? 0;
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.fillRect(x, y, w, h);
        }
    }
}

function renderRgbaSurface(
    targetCanvas: CanvasElementLike,
    ctx: Canvas2DContextLike,
    rgba: RgbaImageBuffer,
    cssWidth: number,
    cssHeight: number,
    customSurfaceFactory?: (width: number, height: number) => OffscreenBlitSurfaceLike | null,
): 'image-data' | 'fill-rect' {
    if (
        tryBlitRgbaBufferToContext(
            targetCanvas,
            ctx,
            rgba,
            cssWidth,
            cssHeight,
            customSurfaceFactory,
        )
    ) {
        return 'image-data';
    }
    paintRgbaCellsToContext(ctx, rgba, cssWidth, cssHeight);
    return 'fill-rect';
}

function configureHiDpiCanvas(
    canvas: CanvasElementLike,
    cssWidth: number,
    cssHeight: number,
    rawDpr?: number,
): {
    ctx: Canvas2DContextLike | null;
    dpr: number;
    backingWidth: number;
    backingHeight: number;
} {
    const dpr = clampDevicePixelRatio(rawDpr);
    const cleanCssW = Math.max(1, Math.round(cssWidth));
    const cleanCssH = Math.max(1, Math.round(cssHeight));
    const backingWidth = Math.max(1, Math.round(cleanCssW * dpr));
    const backingHeight = Math.max(1, Math.round(cleanCssH * dpr));

    if (canvas.width !== backingWidth) {
        canvas.width = backingWidth;
    }
    if (canvas.height !== backingHeight) {
        canvas.height = backingHeight;
    }
    if (canvas.style) {
        canvas.style.width = `${cleanCssW}px`;
        canvas.style.height = `${cleanCssH}px`;
    }

    const ctx = canvas.getContext('2d');
    if (ctx !== null) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cleanCssW, cleanCssH);
    }

    return { ctx, dpr, backingWidth, backingHeight };
}

/**
 * Paints a 2D spin texture (HSL azimuth + `m_z` lightness + high-contrast HiDPI quiver arrows)
 * onto a `<canvas>` element with full `devicePixelRatio` backing-store scaling.
 */
export function paintSpinTextureCanvas(
    canvas: CanvasElementLike,
    grid: SpinTextureSampledGrid,
    options: PaintCanvasOptions,
): PaintCanvasMetrics {
    const cssW = Math.max(1, Math.round(options.cssWidth));
    const cssH = Math.max(1, Math.round(options.cssHeight));
    const { ctx, dpr, backingWidth, backingHeight } = configureHiDpiCanvas(
        canvas,
        cssW,
        cssH,
        options.devicePixelRatio,
    );

    if (ctx === null || !grid.valid) {
        return {
            painted: false,
            blitMode: 'none',
            cssWidth: cssW,
            cssHeight: cssH,
            backingWidth,
            backingHeight,
            appliedDpr: dpr,
            quiverArrowCount: 0,
        };
    }

    const cmap: SpinColormapMode = options.colormap ?? 'mumax3-hsl';
    const rgba = computeSpinTextureRgbaBuffer(grid, {
        colormap: cmap,
        ...(options.treatZeroAsActive !== undefined
            ? { treatZeroAsActive: options.treatZeroAsActive }
            : {}),
    });
    const blitMode = renderRgbaSurface(canvas, ctx, rgba, cssW, cssH, options.createScratchSurface);

    let arrowCount = 0;
    if (options.showQuiver !== false) {
        const arrows = computeQuiverArrows(grid, cssW, cssH, {
            ...(options.targetArrowsPerAxis !== undefined
                ? { targetArrowsPerAxis: options.targetArrowsPerAxis }
                : {}),
        });
        arrowCount = arrows.length;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        for (const a of arrows) {
            // In `mz-burd` mode, match `Post_Processing` dual-halo quiver (white halo + dark charcoal ink);
            // in `mumax3-hsl` mode, invert contrast over near-black mz < -0.15 core regions.
            const isDarkBg = cmap === 'mumax3-hsl' && a.mz < -0.15;
            const halo =
                cmap === 'mz-burd'
                    ? 'rgba(255,255,255,0.88)'
                    : isDarkBg
                      ? 'rgba(0,0,0,0.65)'
                      : 'rgba(255,255,255,0.72)';
            const ink = isDarkBg ? '#f9fafb' : '#111827';

            ctx.strokeStyle = halo;
            ctx.lineWidth = cmap === 'mz-burd' ? 2.55 : 2.4;
            ctx.beginPath();
            ctx.moveTo(a.tailXPx, a.tailYPx);
            ctx.lineTo(a.tipXPx, a.tipYPx);
            ctx.moveTo(a.wing1XPx, a.wing1YPx);
            ctx.lineTo(a.tipXPx, a.tipYPx);
            ctx.lineTo(a.wing2XPx, a.wing2YPx);
            ctx.stroke();

            ctx.strokeStyle = ink;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(a.tailXPx, a.tailYPx);
            ctx.lineTo(a.tipXPx, a.tipYPx);
            ctx.moveTo(a.wing1XPx, a.wing1YPx);
            ctx.lineTo(a.tipXPx, a.tipYPx);
            ctx.lineTo(a.wing2XPx, a.wing2YPx);
            ctx.stroke();
        }
    }

    const spinDataset = (canvas as { dataset?: Record<string, string> }).dataset;
    if (spinDataset) {
        spinDataset.paintedColormap = cmap;
    }

    return {
        painted: true,
        blitMode,
        cssWidth: cssW,
        cssHeight: cssH,
        backingWidth,
        backingHeight,
        appliedDpr: dpr,
        quiverArrowCount: arrowCount,
    };
}

/**
 * Paints a simulated zero-tilt Fresnel L-TEM defocus grayscale micrograph onto a
 * `<canvas>` element with full `devicePixelRatio` backing-store scaling.
 */
export function paintFresnelLtemCanvas(
    canvas: CanvasElementLike,
    grid: SpinTextureSampledGrid,
    options: PaintCanvasOptions & FresnelLtemBufferOptions,
): PaintCanvasMetrics & {
    readonly maxAbsCurlZ: number;
    readonly maxGrayDeviation: number;
    readonly effectiveTiltDeg: number;
    readonly foreshorteningCosBeta: number;
} {
    const cssW = Math.max(1, Math.round(options.cssWidth));
    const cssH = Math.max(1, Math.round(options.cssHeight));
    const { ctx, dpr, backingWidth, backingHeight } = configureHiDpiCanvas(
        canvas,
        cssW,
        cssH,
        options.devicePixelRatio,
    );

    if (ctx === null || !grid.valid) {
        return {
            painted: false,
            blitMode: 'none',
            cssWidth: cssW,
            cssHeight: cssH,
            backingWidth,
            backingHeight,
            appliedDpr: dpr,
            quiverArrowCount: 0,
            maxAbsCurlZ: 0,
            maxGrayDeviation: 0,
            effectiveTiltDeg: 0,
            foreshorteningCosBeta: 1,
        };
    }

    const ltem = computeFresnelLtemRgbaBuffer(grid, options);
    if (!ltem.valid) {
        return {
            painted: false,
            blitMode: 'none',
            cssWidth: cssW,
            cssHeight: cssH,
            backingWidth,
            backingHeight,
            appliedDpr: dpr,
            quiverArrowCount: 0,
            maxAbsCurlZ: 0,
            maxGrayDeviation: 0,
            effectiveTiltDeg: 0,
            foreshorteningCosBeta: 1,
        };
    }
    const blitMode = renderRgbaSurface(canvas, ctx, ltem, cssW, cssH, options.createScratchSurface);
    const ltemDataset = (canvas as { dataset?: Record<string, string> }).dataset;
    if (ltemDataset) {
        ltemDataset.paintedFocus = options.defocusSign === -1 ? 'under' : 'over';
        ltemDataset.paintedTilt = String(ltem.effectiveTiltDeg);
    }

    return {
        painted: true,
        blitMode,
        cssWidth: cssW,
        cssHeight: cssH,
        backingWidth,
        backingHeight,
        appliedDpr: dpr,
        quiverArrowCount: 0,
        maxAbsCurlZ: ltem.maxAbsCurlZ,
        maxGrayDeviation: ltem.maxGrayDeviation,
        effectiveTiltDeg: ltem.effectiveTiltDeg,
        foreshorteningCosBeta: ltem.foreshorteningCosBeta,
    };
}
