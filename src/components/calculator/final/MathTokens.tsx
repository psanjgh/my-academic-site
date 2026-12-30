/**
 * Lightweight Synchronous Math Symbol, Compound Unit, and SI Preview Primitives
 * (`src/components/calculator/final/MathTokens.tsx`).
 *
 * Kept strictly separate from the large 3-section `(i)` documentation dictionary
 * in `MathSemantics.tsx` so initial Core view load bundles zero popover prose
 * until the user hovers/clicks an `(i)` trigger.
 *
 * Zero raw HTML string injection, zero KaTeX runtime, zero `U+2014` em-dashes.
 */

import { Fragment, type ComponentChildren, type JSX } from 'preact';
import { tokenizeUnitDisplay } from '../../../utils/calculator/bi.ts';
import {
    formatDisplayNumber,
    formatSiScientificNumber,
} from '../../../utils/calculator/units.ts';
import type {
    BilingualCopy,
    CalculatorFieldKey,
    StructuredSiPreview,
    UnitDisplayPart,
} from '../../../utils/calculator/types.ts';

export type DerivedInfoId =
    | 'l_ex'
    | 'Delta_eff'
    | 'Delta_0'
    | 'delta_DW'
    | 'K_eff'
    | 'K_d'
    | 'Q'
    | 'kappa'
    | 'L_D'
    | 'B_Keff'
    | 'sigma_0'
    | 'sigma_DW'
    | 'D_c'
    | 'xi_DMI'
    | 'l_c'
    | 'l_c_0'
    | 't_c'
    | 'R_sd'
    | 'B_s'
    | 'B_K'
    | 'B_DMI'
    | 'B_D'
    | 'B_W_0'
    | 'B_W_DMI'
    | 'B_sw'
    | 'N_x'
    | 'N_y'
    | 'N_z'
    | 'l_min'
    | 'lateralResolutionRatio'
    | 'dz/l_min'
    | 'dtheta_max_deg'
    | 'cells_per_DW'
    | 'vramEstimateMB'
    // Specialized Lab 1: Plots, 2D Topology & Skyrmion Variational Solver
    | 'Q_topo'
    | 'Q_BL'
    | 'C_eff_LTEM'
    | 'R_Sk'
    | 'w_Sk'
    | 'E_Sk'
    | 'gamma_Sk'
    // Specialized Lab 2: Dynamics, FFT & Spintronics
    | 'f_OOP'
    | 'f_IP'
    | 'dB_FWHM'
    | 'dB_pp'
    | 'T_Larmor'
    | 'tau_rel'
    | 'D_sw'
    | 'mu_DW'
    | 'f_Nyq'
    | 'df_FFT'
    | 'N_samp'
    | 'B_DL'
    | 'B_FL'
    | 'u_LLG'
    // Specialized Lab 3: Thermal, Surface & Multiscale
    | 'k_BT'
    | 'B_th_rms'
    | 'Delta_th'
    | 'A_ex_T'
    | 'K_u1_T'
    | 'D_T'
    | 'K_u_tot'
    | 't_SRT'
    | 'sigma_def'
    | 'dsigma_def'
    | 'A_ex_atom'
    | 'D_atom'
    | 'K_u1_atom'
    | 'M_s_atom'
    | 'M_s_uc'
    // Specialized Lab 4: SQUID / VSM Magnetometry
    | 'M_s_squid'
    | 'mu0_Ms_squid'
    | 'mu_fu_squid'
    | 'fourPiMs_squid'
    // Specialized Lab 5: Exports & A/B Compare
    | 'delta_AB'
    // Ordinary Input Parameters (Core + Specialized Labs)
    | 'in_M_s'
    | 'in_A_ex'
    | 'in_K_u1'
    | 'in_D_ind'
    | 'in_D_bulk'
    | 'in_K_s'
    | 'in_D_s'
    | 'in_alpha'
    | 'in_g_factor'
    | 'in_t'
    | 'in_Lx'
    | 'in_Ly'
    | 'in_Lz'
    | 'in_theta_B_deg'
    | 'in_phi_B_deg'
    | 'in_Nx'
    | 'in_Ny'
    | 'in_Nz'
    | 'in_dx'
    | 'in_dy'
    | 'in_dz'
    | 'in_mesh_x'
    | 'in_mesh_y'
    | 'in_mesh_z'
    | 'in_PBC_x'
    | 'in_PBC_y'
    | 'in_PBC_z'
    | 'in_B_z'
    | 'in_B_ext'
    | 'in_Delta_B0'
    | 'in_B_rf'
    | 'in_f_max'
    | 'in_dt_sample'
    | 'in_T_total'
    | 'in_t_0'
    | 'in_theta_SH'
    | 'in_eta_FL'
    | 'in_J'
    | 'in_t_FM'
    | 'in_Pol'
    | 'in_xi'
    | 'in_T'
    | 'in_dt'
    | 'in_callen_m'
    | 'in_m'
    | 'in_helicity_deg'
    | 'in_R_tex'
    | 'in_topo_Nx'
    | 'in_topo_Ny'
    | 'in_topo_Lx'
    | 'in_topo_Ly'
    // Local Specialized Lab Inputs (Thermal/Callen-Callen/Defect, Multiscale Atomistic, SQUID)
    | 'in_p_A'
    | 'in_p_K'
    | 'in_p_D'
    | 'in_beta_K'
    | 'in_beta_D'
    | 'in_eta_A'
    | 'in_J_ij'
    | 'in_d_ij'
    | 'in_k_u'
    | 'in_mu_s'
    | 'in_a_lat'
    | 'in_t_z'
    | 'in_Z_fu'
    | 'in_mu_fu'
    | 'in_V_uc'
    | 'in_sq_formula'
    | 'in_sq_nmag'
    | 'in_sq_area'
    | 'in_sq_thick'
    | 'in_sq_layers'
    | 'in_sq_rho'
    | 'in_sq_val'
    // Mode, Symmetry, Ansatz & Experimental Selector Inputs
    | 'in_demag_mode'
    | 'in_dmi_convention'
    | 'in_dmi_symmetry'
    | 'in_gamma_mode'
    | 'in_polarity'
    | 'in_helicity_mode'
    | 'in_winding_order'
    | 'in_ltem_tilt'
    | 'in_fmr_geom'
    | 'in_n_surf'
    | 'in_atom_conv'
    | 'in_atom_conv_double'
    | 'in_len_mode'
    | 'in_sq_source'
    | 'in_lattice_geom'
    | 'in_topo_state'
    | 'in_torque_sot'
    | 'in_torque_mtj'
    | 'in_torque_zl'
    | 'in_torque_ot'
    // Orbital Torque (OT) Inputs & Outputs
    | 'in_theta_OH'
    | 'in_T_int'
    | 'in_eta_LS'
    | 'xi_OT'
    | 'B_DL_OT'
    | 'B_FL_OT'
    // Stage 5-R1: Thiele Skyrmion Hall Angle, MTJ Slonczewski STT, Exchange CFL, Thermal Stability & OVF Formats
    | 'theta_SkH_SOT'
    | 'theta_SkH_STT'
    | 'D_xx_Thiele'
    | 'in_mtj_lambda'
    | 'in_mtj_eps_prime'
    | 'B_DL_MTJ'
    | 'dt_CFL'
    | 'Delta_stability'
    | 'tau_Arrhenius'
    | 'ovf_fmt_ovf2_bin'
    | 'ovf_fmt_ovf1_bin'
    | 'ovf_fmt_ovf2_txt'
    | 'ovf_fmt_vtk'
    | 'ovf_fmt_vti'
    // OVF Storage & 1D / Skyrmion Chart Reading Guides
    | 'ovf_size'
    | 'chart_domain_wall'
    | 'chart_kittel_fmr'
    | 'chart_stoner_wohlfarth'
    | 'chart_callen_callen'
    | 'chart_sw_astroid'
    | 'chart_skyrmion_energy'
    | 'chart_skyrmion_radial';

export const FIELD_KEY_TO_INFO_ID: Readonly<Record<CalculatorFieldKey, DerivedInfoId>> =
    Object.freeze({
        M_s: 'in_M_s',
        A_ex: 'in_A_ex',
        K_u1: 'in_K_u1',
        D_ind: 'in_D_ind',
        D_bulk: 'in_D_bulk',
        K_s: 'in_K_s',
        D_s: 'in_D_s',
        alpha: 'in_alpha',
        g_factor: 'in_g_factor',
        t: 'in_t',
        Lx: 'in_Lx',
        Ly: 'in_Ly',
        Lz: 'in_Lz',
        theta_B_deg: 'in_theta_B_deg',
        phi_B_deg: 'in_phi_B_deg',
        Nx: 'in_Nx',
        Ny: 'in_Ny',
        Nz: 'in_Nz',
        dx: 'in_dx',
        dy: 'in_dy',
        dz: 'in_dz',
        PBC_x: 'in_PBC_x',
        PBC_y: 'in_PBC_y',
        PBC_z: 'in_PBC_z',
        B_z: 'in_B_z',
        B_ext: 'in_B_ext',
        Delta_B0: 'in_Delta_B0',
        B_rf: 'in_B_rf',
        f_max: 'in_f_max',
        dt_sample: 'in_dt_sample',
        T_total: 'in_T_total',
        t_0: 'in_t_0',
        theta_SH: 'in_theta_SH',
        eta_FL: 'in_eta_FL',
        J: 'in_J',
        t_FM: 'in_t_FM',
        Pol: 'in_Pol',
        xi: 'in_xi',
        T: 'in_T',
        dt: 'in_dt',
        callen_m: 'in_callen_m',
        m: 'in_m',
        helicity_deg: 'in_helicity_deg',
        R_tex: 'in_R_tex',
        topo_Nx: 'in_topo_Nx',
        topo_Ny: 'in_topo_Ny',
        topo_Lx: 'in_topo_Lx',
        topo_Ly: 'in_topo_Ly',
    });

export function MathSym(props: {
    readonly symbol: CalculatorFieldKey | string;
    readonly className?: string;
}): JSX.Element {
    const cls = props.className ? `cf-math-var ${props.className}` : 'cf-math-var';
    const s = props.symbol;

    switch (s) {
        case 'M_s':
            return (
                <span class={cls}>
                    <var class="cf-math-base">M</var>
                    <sub class="cf-math-sub">s</sub>
                </span>
            );
        case 'A_ex':
            return (
                <span class={cls}>
                    <var class="cf-math-base">A</var>
                    <sub class="cf-math-sub">ex</sub>
                </span>
            );
        case 'K_u1':
            return (
                <span class={cls}>
                    <var class="cf-math-base">K</var>
                    <sub class="cf-math-sub">u1</sub>
                </span>
            );
        case 'K_v':
            return (
                <span class={cls}>
                    <var class="cf-math-base">K</var>
                    <sub class="cf-math-sub">v</sub>
                </span>
            );
        case 'D_ind':
            return (
                <span class={cls}>
                    <var class="cf-math-base">D</var>
                    <sub class="cf-math-sub">ind</sub>
                </span>
            );
        case 'D_bulk':
            return (
                <span class={cls}>
                    <var class="cf-math-base">D</var>
                    <sub class="cf-math-sub">bulk</sub>
                </span>
            );
        case 'K_s':
            return (
                <span class={cls}>
                    <var class="cf-math-base">K</var>
                    <sub class="cf-math-sub">s</sub>
                </span>
            );
        case 'D_s':
            return (
                <span class={cls}>
                    <var class="cf-math-base">D</var>
                    <sub class="cf-math-sub">s</sub>
                </span>
            );
        case 'D':
            return (
                <span class={cls}>
                    <var class="cf-math-base">D</var>
                </span>
            );
        case 'alpha':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b1'}</var>
                </span>
            );
        case 'g_factor':
        case 'g':
            return (
                <span class={cls}>
                    <var class="cf-math-base">g</var>
                </span>
            );
        case 'gamma_LL':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b3'}</var>
                    <sub class="cf-math-sub">LL</sub>
                </span>
            );
        case 'mu_0':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03bc'}</var>
                    <sub class="cf-math-sub">0</sub>
                </span>
            );
        case 'mu_B':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03bc'}</var>
                    <sub class="cf-math-sub">B</sub>
                </span>
            );
        case 'mu_s':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03bc'}</var>
                    <sub class="cf-math-sub">s</sub>
                </span>
            );
        case 'mu_fu':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03bc'}</var>
                    <sub class="cf-math-sub">fu</sub>
                </span>
            );
        case 'k_B':
            return (
                <span class={cls}>
                    <var class="cf-math-base">k</var>
                    <sub class="cf-math-sub">B</sub>
                </span>
            );
        case 't':
        case 'thickness_m':
            return (
                <span class={cls}>
                    <var class="cf-math-base">t</var>
                </span>
            );
        case 't_FM':
            return (
                <span class={cls}>
                    <var class="cf-math-base">t</var>
                    <sub class="cf-math-sub">FM</sub>
                </span>
            );
        case 't_z':
            return (
                <span class={cls}>
                    <var class="cf-math-base">t</var>
                    <sub class="cf-math-sub">z</sub>
                </span>
            );
        case 't_eff':
            return (
                <span class={cls}>
                    <var class="cf-math-base">t</var>
                    <sub class="cf-math-sub">eff</sub>
                </span>
            );
        case 'Lx':
        case 'L_x':
        case 'topo_Lx':
            return (
                <span class={cls}>
                    <var class="cf-math-base">L</var>
                    <sub class="cf-math-sub">x</sub>
                </span>
            );
        case 'Ly':
        case 'L_y':
        case 'topo_Ly':
            return (
                <span class={cls}>
                    <var class="cf-math-base">L</var>
                    <sub class="cf-math-sub">y</sub>
                </span>
            );
        case 'Lz':
        case 'L_z':
            return (
                <span class={cls}>
                    <var class="cf-math-base">L</var>
                    <sub class="cf-math-sub">z</sub>
                </span>
            );
        case 'dx':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">d</span>
                    <var class="cf-math-base">x</var>
                </span>
            );
        case 'dy':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">d</span>
                    <var class="cf-math-base">y</var>
                </span>
            );
        case 'dz':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">d</span>
                    <var class="cf-math-base">z</var>
                </span>
            );
        case 'Nx':
        case 'topo_Nx':
            return (
                <span class={cls}>
                    <var class="cf-math-base">N</var>
                    <sub class="cf-math-sub">x</sub>
                </span>
            );
        case 'Ny':
        case 'topo_Ny':
            return (
                <span class={cls}>
                    <var class="cf-math-base">N</var>
                    <sub class="cf-math-sub">y</sub>
                </span>
            );
        case 'Nz':
            return (
                <span class={cls}>
                    <var class="cf-math-base">N</var>
                    <sub class="cf-math-sub">z</sub>
                </span>
            );
        case 'N_x':
            return (
                <span class={cls}>
                    <var class="cf-math-base">N</var>
                    <sub class="cf-math-sub">x,demag</sub>
                </span>
            );
        case 'N_y':
            return (
                <span class={cls}>
                    <var class="cf-math-base">N</var>
                    <sub class="cf-math-sub">y,demag</sub>
                </span>
            );
        case 'N_z':
            return (
                <span class={cls}>
                    <var class="cf-math-base">N</var>
                    <sub class="cf-math-sub">z,demag</sub>
                </span>
            );
        case 'PBC_x':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">PBC</span>
                    <sub class="cf-math-sub">x</sub>
                </span>
            );
        case 'PBC_y':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">PBC</span>
                    <sub class="cf-math-sub">y</sub>
                </span>
            );
        case 'PBC_z':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">PBC</span>
                    <sub class="cf-math-sub">z</sub>
                </span>
            );
        case 'theta_B_deg':
        case 'theta_B':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b8'}</var>
                    <sub class="cf-math-sub">B</sub>
                </span>
            );
        case 'B_z':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">z</sub>
                </span>
            );
        case 'B_ext':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">ext</sub>
                </span>
            );
        case 'B_therm':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">therm</sub>
                </span>
            );
        case 'Delta_B0':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">{'\u0394'}</span>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">0</sub>
                </span>
            );
        case 'B_rf':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">rf</sub>
                </span>
            );
        case 'f_max':
            return (
                <span class={cls}>
                    <var class="cf-math-base">f</var>
                    <sub class="cf-math-sub">max</sub>
                </span>
            );
        case 'f_FMR':
            return (
                <span class={cls}>
                    <var class="cf-math-base">f</var>
                    <sub class="cf-math-sub">FMR</sub>
                </span>
            );
        case 'dt_sample':
        case 'dt_samp':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">{'\u0394'}</span>
                    <var class="cf-math-base">t</var>
                    <sub class="cf-math-sub">samp</sub>
                </span>
            );
        case 'T_total':
        case 'T_tot':
            return (
                <span class={cls}>
                    <var class="cf-math-base">T</var>
                    <sub class="cf-math-sub">tot</sub>
                </span>
            );
        case 't_0':
            return (
                <span class={cls}>
                    <var class="cf-math-base">t</var>
                    <sub class="cf-math-sub">0</sub>
                </span>
            );
        case 'theta_SH':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b8'}</var>
                    <sub class="cf-math-sub">SH</sub>
                </span>
            );
        case 'eta_FL':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b7'}</var>
                    <sub class="cf-math-sub">FL</sub>
                </span>
            );
        case 'J':
        case 'J_c':
            return (
                <span class={cls}>
                    <var class="cf-math-base">J</var>
                    <sub class="cf-math-sub">c</sub>
                </span>
            );
        case 'Pol':
            return (
                <span class={cls}>
                    <var class="cf-math-base">P</var>
                </span>
            );
        case 'xi':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03be'}</var>
                </span>
            );
        case 'T':
        case 'temperature_K':
            return (
                <span class={cls}>
                    <var class="cf-math-base">T</var>
                </span>
            );
        case 'T_C':
            return (
                <span class={cls}>
                    <var class="cf-math-base">T</var>
                    <sub class="cf-math-sub">C</sub>
                </span>
            );
        case 'dt':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">{'\u0394'}</span>
                    <var class="cf-math-base">t</var>
                </span>
            );
        case 'callen_m':
        case 'm(T)':
            return (
                <span class={cls}>
                    <var class="cf-math-base">m</var>
                    <span class="cf-math-roman">(</span>
                    <var class="cf-math-base">T</var>
                    <span class="cf-math-roman">)</span>
                </span>
            );
        case 'm':
            return (
                <span class={cls}>
                    <var class="cf-math-base">m</var>
                </span>
            );
        case 'helicity_deg':
        case 'helicityMode':
        case 'gamma_h':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b3'}</var>
                    <sub class="cf-math-sub">h</sub>
                </span>
            );
        case 'polarity':
            return (
                <span class={cls}>
                    <var class="cf-math-base">p</var>
                </span>
            );
        case 'R_tex':
            return (
                <span class={cls}>
                    <var class="cf-math-base">R</var>
                    <sub class="cf-math-sub">tex</sub>
                </span>
            );
        case 'l_ex':
            return (
                <span class={cls}>
                    <var class="cf-math-base">l</var>
                    <sub class="cf-math-sub">ex</sub>
                </span>
            );
        case 'Delta_eff':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u0394'}</var>
                    <sub class="cf-math-sub">eff</sub>
                </span>
            );
        case 'Delta_0':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u0394'}</var>
                    <sub class="cf-math-sub">0</sub>
                </span>
            );
        case 'delta_DW':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b4'}</var>
                    <sub class="cf-math-sub">DW</sub>
                </span>
            );
        case 'Q':
            return (
                <span class={cls}>
                    <var class="cf-math-base">Q</var>
                </span>
            );
        case 'K_eff':
            return (
                <span class={cls}>
                    <var class="cf-math-base">K</var>
                    <sub class="cf-math-sub">eff</sub>
                </span>
            );
        case 'K_d':
            return (
                <span class={cls}>
                    <var class="cf-math-base">K</var>
                    <sub class="cf-math-sub">d</sub>
                </span>
            );
        case 'rho_XRD':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03c1'}</var>
                    <sub class="cf-math-sub">XRD</sub>
                </span>
            );
        case 'rho_exp':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03c1'}</var>
                    <sub class="cf-math-sub">exp</sub>
                </span>
            );
        case 'kappa':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03ba'}</var>
                </span>
            );
        case 'L_D':
            return (
                <span class={cls}>
                    <var class="cf-math-base">L</var>
                    <sub class="cf-math-sub">D</sub>
                </span>
            );
        case 'B_Keff':
        case 'B_K,eff':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">K,eff</sub>
                </span>
            );
        case 'sigma_0':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03c3'}</var>
                    <sub class="cf-math-sub">0</sub>
                </span>
            );
        case 'sigma_DW':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03c3'}</var>
                    <sub class="cf-math-sub">DW</sub>
                </span>
            );
        case 'D_c':
            return (
                <span class={cls}>
                    <var class="cf-math-base">D</var>
                    <sub class="cf-math-sub">c</sub>
                </span>
            );
        case 'xi_DMI':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03be'}</var>
                    <sub class="cf-math-sub">DMI</sub>
                </span>
            );
        case 'l_c':
            return (
                <span class={cls}>
                    <var class="cf-math-base">l</var>
                    <sub class="cf-math-sub">c</sub>
                </span>
            );
        case 'l_c_0':
        case 'l_c,0':
            return (
                <span class={cls}>
                    <var class="cf-math-base">l</var>
                    <sub class="cf-math-sub">c,0</sub>
                </span>
            );
        case 't_c':
            return (
                <span class={cls}>
                    <var class="cf-math-base">t</var>
                    <sub class="cf-math-sub">c</sub>
                </span>
            );
        case 'R_sd':
            return (
                <span class={cls}>
                    <var class="cf-math-base">R</var>
                    <sub class="cf-math-sub">sd</sub>
                </span>
            );
        case 'B_s':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">s</sub>
                </span>
            );
        case 'B_K':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">K</sub>
                </span>
            );
        case 'B_DMI':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">DMI</sub>
                </span>
            );
        case 'B_D':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">D</sub>
                </span>
            );
        case 'B_W_0':
        case 'B_W,0':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">W,0</sub>
                </span>
            );
        case 'B_W_DMI':
        case 'B_W,DMI':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">W,DMI</sub>
                </span>
            );
        case 'B_sw':
        case 'B_SW':
        case 'B_sw(theta_B)':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">SW</sub>
                    <span class="cf-math-roman">(</span>
                    <var class="cf-math-base">{'\u03b8'}</var>
                    <sub class="cf-math-sub">B</sub>
                    <span class="cf-math-roman">)</span>
                </span>
            );
        case 'l_min':
            return (
                <span class={cls}>
                    <var class="cf-math-base">l</var>
                    <sub class="cf-math-sub">min</sub>
                </span>
            );
        case 'lateralResolutionRatio':
        case 'max(dx,dy)/l_min':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">max(d</span>
                    <var class="cf-math-base">x</var>
                    <span class="cf-math-roman">, d</span>
                    <var class="cf-math-base">y</var>
                    <span class="cf-math-roman">) / </span>
                    <var class="cf-math-base">l</var>
                    <sub class="cf-math-sub">min</sub>
                </span>
            );
        case 'dz/l_min':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">d</span>
                    <var class="cf-math-base">z</var>
                    <span class="cf-math-roman"> / </span>
                    <var class="cf-math-base">l</var>
                    <sub class="cf-math-sub">min</sub>
                </span>
            );
        case 'dtheta_max_deg':
        case 'dtheta_max':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">{'\u0394'}</span>
                    <var class="cf-math-base">{'\u03b8'}</var>
                    <sub class="cf-math-sub">max</sub>
                </span>
            );
        case 'cells_per_DW':
            return (
                <span class={cls}>
                    <var class="cf-math-base">N</var>
                    <sub class="cf-math-sub">cells/DW</sub>
                </span>
            );
        case 'vramEstimateMB':
        case 'VRAM_est':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">VRAM</span>
                    <sub class="cf-math-sub">est</sub>
                </span>
            );
        case 'f_OOP':
            return (
                <span class={cls}>
                    <var class="cf-math-base">f</var>
                    <sub class="cf-math-sub">FMR,OOP</sub>
                </span>
            );
        case 'f_IP':
            return (
                <span class={cls}>
                    <var class="cf-math-base">f</var>
                    <sub class="cf-math-sub">FMR,IP</sub>
                </span>
            );
        case 'dB_FWHM':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">{'\u0394'}</span>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">FWHM</sub>
                </span>
            );
        case 'dB_pp':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">{'\u0394'}</span>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">pp</sub>
                </span>
            );
        case 'T_Larmor':
            return (
                <span class={cls}>
                    <var class="cf-math-base">T</var>
                    <sub class="cf-math-sub">Larmor</sub>
                </span>
            );
        case 'tau_rel':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03c4'}</var>
                    <sub class="cf-math-sub">rel</sub>
                </span>
            );
        case 'D_sw':
            return (
                <span class={cls}>
                    <var class="cf-math-base">D</var>
                    <sub class="cf-math-sub">sw</sub>
                </span>
            );
        case 'mu_DW':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03bc'}</var>
                    <sub class="cf-math-sub">DW</sub>
                </span>
            );
        case 'k_BT':
            return (
                <span class={cls}>
                    <var class="cf-math-base">k</var>
                    <sub class="cf-math-sub">B</sub>
                    <var class="cf-math-base">T</var>
                </span>
            );
        case 'B_th_rms':
        case 'B_th,rms':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">th,rms</sub>
                </span>
            );
        case 'Delta_th':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u0394'}</var>
                    <sub class="cf-math-sub">th</sub>
                </span>
            );
        case 'Q_BL':
            return (
                <span class={cls}>
                    <var class="cf-math-base">Q</var>
                    <sub class="cf-math-sub">BL</sub>
                </span>
            );
        case 'C_eff':
            return (
                <span class={cls}>
                    <var class="cf-math-base">C</var>
                    <sub class="cf-math-sub">eff</sub>
                </span>
            );
        case 'R_Sk':
            return (
                <span class={cls}>
                    <var class="cf-math-base">R</var>
                    <sub class="cf-math-sub">Sk</sub>
                </span>
            );
        case 'E_tot':
            return (
                <span class={cls}>
                    <var class="cf-math-base">E</var>
                    <sub class="cf-math-sub">tot</sub>
                </span>
            );
        case 'f_Nyq':
            return (
                <span class={cls}>
                    <var class="cf-math-base">f</var>
                    <sub class="cf-math-sub">Nyq</sub>
                </span>
            );
        case 'df_FFT':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">{'\u0394'}</span>
                    <var class="cf-math-base">f</var>
                    <sub class="cf-math-sub">FFT</sub>
                </span>
            );
        case 'N_samp':
            return (
                <span class={cls}>
                    <var class="cf-math-base">N</var>
                    <sub class="cf-math-sub">samp</sub>
                </span>
            );
        case 'B_DL':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">DL</sub>
                </span>
            );
        case 'B_FL':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">FL</sub>
                </span>
            );
        case 'u_LLG':
            return (
                <span class={cls}>
                    <var class="cf-math-base">u</var>
                    <sub class="cf-math-sub">LLG</sub>
                </span>
            );
        case 'A_ex(T)':
            return (
                <span class={cls}>
                    <var class="cf-math-base">A</var>
                    <sub class="cf-math-sub">ex</sub>
                    <span class="cf-math-roman">(</span>
                    <var class="cf-math-base">T</var>
                    <span class="cf-math-roman">)</span>
                </span>
            );
        case 'K_u1(T)':
            return (
                <span class={cls}>
                    <var class="cf-math-base">K</var>
                    <sub class="cf-math-sub">u1</sub>
                    <span class="cf-math-roman">(</span>
                    <var class="cf-math-base">T</var>
                    <span class="cf-math-roman">)</span>
                </span>
            );
        case 'D(T)':
            return (
                <span class={cls}>
                    <var class="cf-math-base">D</var>
                    <span class="cf-math-roman">(</span>
                    <var class="cf-math-base">T</var>
                    <span class="cf-math-roman">)</span>
                </span>
            );
        case 'K_u,tot':
            return (
                <span class={cls}>
                    <var class="cf-math-base">K</var>
                    <sub class="cf-math-sub">u,tot</sub>
                </span>
            );
        case 't_SRT':
            return (
                <span class={cls}>
                    <var class="cf-math-base">t</var>
                    <sub class="cf-math-sub">SRT</sub>
                </span>
            );
        case 'sigma_def':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03c3'}</var>
                    <sub class="cf-math-sub">DW,def</sub>
                </span>
            );
        case 'dsigma':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">{'\u0394'}</span>
                    <var class="cf-math-base">{'\u03c3'}</var>
                    <sub class="cf-math-sub">DW</sub>
                </span>
            );
        case '4piMs':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">4{'\u03c0'}</span>
                    <var class="cf-math-base">M</var>
                    <sub class="cf-math-sub">s</sub>
                </span>
            );
        case 'beta_K':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b2'}</var>
                    <sub class="cf-math-sub">K</sub>
                </span>
            );
        case 'beta_D':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b2'}</var>
                    <sub class="cf-math-sub">D</sub>
                </span>
            );
        case 'eta_A':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b7'}</var>
                    <sub class="cf-math-sub">A</sub>
                </span>
            );
        case 'p_A':
            return (
                <span class={cls}>
                    <var class="cf-math-base">p</var>
                    <sub class="cf-math-sub">A</sub>
                </span>
            );
        case 'p_K':
            return (
                <span class={cls}>
                    <var class="cf-math-base">p</var>
                    <sub class="cf-math-sub">K</sub>
                </span>
            );
        case 'p_D':
            return (
                <span class={cls}>
                    <var class="cf-math-base">p</var>
                    <sub class="cf-math-sub">D</sub>
                </span>
            );
        case 'J_ij':
            return (
                <span class={cls}>
                    <var class="cf-math-base">J</var>
                    <sub class="cf-math-sub">ij</sub>
                </span>
            );
        case 'd_ij':
            return (
                <span class={cls}>
                    <var class="cf-math-base">d</var>
                    <sub class="cf-math-sub">ij</sub>
                </span>
            );
        case 'k_u':
            return (
                <span class={cls}>
                    <var class="cf-math-base">k</var>
                    <sub class="cf-math-sub">u</sub>
                </span>
            );
        case 'Z_fu':
            return (
                <span class={cls}>
                    <var class="cf-math-base">Z</var>
                    <sub class="cf-math-sub">fu</sub>
                </span>
            );
        case 'V_uc':
            return (
                <span class={cls}>
                    <var class="cf-math-base">V</var>
                    <sub class="cf-math-sub">uc</sub>
                </span>
            );
        case 'V_cell':
            return (
                <span class={cls}>
                    <var class="cf-math-base">V</var>
                    <sub class="cf-math-sub">cell</sub>
                </span>
            );
        case 'V_site':
            return (
                <span class={cls}>
                    <var class="cf-math-base">V</var>
                    <sub class="cf-math-sub">site</sub>
                </span>
            );
        case 'n_surf':
            return (
                <span class={cls}>
                    <var class="cf-math-base">n</var>
                    <sub class="cf-math-sub">surf</sub>
                </span>
            );
        case 'n_site':
            return (
                <span class={cls}>
                    <var class="cf-math-base">n</var>
                    <sub class="cf-math-sub">site</sub>
                </span>
            );
        case 'n_mag':
            return (
                <span class={cls}>
                    <var class="cf-math-base">n</var>
                    <sub class="cf-math-sub">mag</sub>
                </span>
            );
        case 'N_L':
            return (
                <span class={cls}>
                    <var class="cf-math-base">N</var>
                    <sub class="cf-math-sub">L</sub>
                </span>
            );
        case 'rho':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03c1'}</var>
                </span>
            );
        case 'X_base':
            return (
                <span class={cls}>
                    <var class="cf-math-base">X</var>
                    <sub class="cf-math-sub">base</sub>
                </span>
            );
        case 'X_cur':
            return (
                <span class={cls}>
                    <var class="cf-math-base">X</var>
                    <sub class="cf-math-sub">cur</sub>
                </span>
            );
        case 'beta':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b2'}</var>
                </span>
            );
        case 'E_0':
            return (
                <span class={cls}>
                    <var class="cf-math-base">E</var>
                    <sub class="cf-math-sub">0</sub>
                </span>
            );
        case 'E_anis':
            return (
                <span class={cls}>
                    <var class="cf-math-base">E</var>
                    <sub class="cf-math-sub">anis</sub>
                </span>
            );
        case 'S_z':
            return (
                <span class={cls}>
                    <var class="cf-math-base">S</var>
                    <sub class="cf-math-sub">z</sub>
                </span>
            );
        case 'S_i':
            return (
                <span class={cls}>
                    <var class="cf-math-base">S</var>
                    <sub class="cf-math-sub">i</sub>
                </span>
            );
        case 'S_j':
            return (
                <span class={cls}>
                    <var class="cf-math-base">S</var>
                    <sub class="cf-math-sub">j</sub>
                </span>
            );
        case 'J_raw':
            return (
                <span class={cls}>
                    <var class="cf-math-base">J</var>
                    <sub class="cf-math-sub">raw</sub>
                </span>
            );
        case 't_1L':
            return (
                <span class={cls}>
                    <var class="cf-math-base">t</var>
                    <sub class="cf-math-sub">1L</sub>
                </span>
            );
        case 'M_mol':
            return (
                <span class={cls}>
                    <var class="cf-math-base">M</var>
                    <sub class="cf-math-sub">mol</sub>
                </span>
            );
        case 'N_A':
            return (
                <span class={cls}>
                    <var class="cf-math-base">N</var>
                    <sub class="cf-math-sub">A</sub>
                </span>
            );
        case 'u_mx3':
            return (
                <span class={cls}>
                    <var class="cf-math-base">u</var>
                    <sub class="cf-math-sub">mx3</sub>
                </span>
            );
        case 'dv_DW':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">d</span>
                    <var class="cf-math-base">v</var>
                    <sub class="cf-math-sub">DW</sub>
                </span>
            );
        case 'dB_z':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">d</span>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">z</sub>
                </span>
            );
        case 'm_x':
            return (
                <span class={cls}>
                    <var class="cf-math-base">m</var>
                    <sub class="cf-math-sub">x</sub>
                </span>
            );
        case 'm_y':
            return (
                <span class={cls}>
                    <var class="cf-math-base">m</var>
                    <sub class="cf-math-sub">y</sub>
                </span>
            );
        case 'm_z':
            return (
                <span class={cls}>
                    <var class="cf-math-base">m</var>
                    <sub class="cf-math-sub">z</sub>
                </span>
            );
        case 'C_nv':
            return (
                <span class={cls}>
                    <var class="cf-math-base">C</var>
                    <sub class="cf-math-sub">nv</sub>
                </span>
            );
        case 'C_3v':
            return (
                <span class={cls}>
                    <var class="cf-math-base">C</var>
                    <sub class="cf-math-sub">3v</sub>
                </span>
            );
        case 'D_2d':
            return (
                <span class={cls}>
                    <var class="cf-math-base">D</var>
                    <sub class="cf-math-sub">2d</sub>
                </span>
            );
        case 'L1_0':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">L1</span>
                    <sub class="cf-math-sub">0</sub>
                </span>
            );
        case 'P6_3':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">P6</span>
                    <sub class="cf-math-sub">3</sub>
                </span>
            );
        case 'gamma_0':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b3'}</var>
                    <sub class="cf-math-sub">0</sub>
                </span>
            );
        case 'D_ex':
            return (
                <span class={cls}>
                    <var class="cf-math-base">D</var>
                    <sub class="cf-math-sub">ex</sub>
                </span>
            );
        case 'M_eff':
            return (
                <span class={cls}>
                    <var class="cf-math-base">M</var>
                    <sub class="cf-math-sub">eff</sub>
                </span>
            );
        case 'H_Keff':
            return (
                <span class={cls}>
                    <var class="cf-math-base">H</var>
                    <sub class="cf-math-sub">K,eff</sub>
                </span>
            );
        case 'H_sat':
            return (
                <span class={cls}>
                    <var class="cf-math-base">H</var>
                    <sub class="cf-math-sub">sat</sub>
                </span>
            );
        case 'H_K':
            return (
                <span class={cls}>
                    <var class="cf-math-base">H</var>
                    <sub class="cf-math-sub">K</sub>
                </span>
            );
        case 'K_perp':
            return (
                <span class={cls}>
                    <var class="cf-math-base">K</var>
                    <sub class="cf-math-sub">{'\u22a5'}</sub>
                </span>
            );
        case 'K_1':
            return (
                <span class={cls}>
                    <var class="cf-math-base">K</var>
                    <sub class="cf-math-sub">1</sub>
                </span>
            );
        case 'K_2':
            return (
                <span class={cls}>
                    <var class="cf-math-base">K</var>
                    <sub class="cf-math-sub">2</sub>
                </span>
            );
        case 'phi_B':
        case 'phi_B_deg':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03c6'}</var>
                    <sub class="cf-math-sub">B</sub>
                </span>
            );
        case 'a_0':
            return (
                <span class={cls}>
                    <var class="cf-math-base">a</var>
                    <sub class="cf-math-sub">0</sub>
                </span>
            );
        case 'd_nn':
            return (
                <span class={cls}>
                    <var class="cf-math-base">d</var>
                    <sub class="cf-math-sub">nn</sub>
                </span>
            );
        case 'r_nn':
            return (
                <span class={cls}>
                    <var class="cf-math-base">r</var>
                    <sub class="cf-math-sub">nn</sub>
                </span>
            );
        case 'm_r':
            return (
                <span class={cls}>
                    <var class="cf-math-base">m</var>
                    <sub class="cf-math-sub">r</sub>
                </span>
            );
        case 'm_phi':
            return (
                <span class={cls}>
                    <var class="cf-math-base">m</var>
                    <sub class="cf-math-sub">{'\u03c6'}</sub>
                </span>
            );
        case 'm_ip':
            return (
                <span class={cls}>
                    <var class="cf-math-base">m</var>
                    <sub class="cf-math-sub">ip</sub>
                </span>
            );
        case 'theta_OH':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b8'}</var>
                    <sub class="cf-math-sub">OH</sub>
                </span>
            );
        case 'T_int':
            return (
                <span class={cls}>
                    <var class="cf-math-base">T</var>
                    <sub class="cf-math-sub">int</sub>
                </span>
            );
        case 'eta_LS':
            return (
                <span class="cf-math-var">
                    <var class="cf-math-base">{'\u03b7'}</var>
                    <sub class="cf-math-sub">L-S</sub>
                </span>
            );
        case 'eta_FL_OT':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b7'}</var>
                    <sub class="cf-math-sub">FL,OT</sub>
                </span>
            );
        case 'xi_OT':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03be'}</var>
                    <sub class="cf-math-sub">OT</sub>
                </span>
            );
        case 'B_DL_OT':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">DL</sub>
                    <sup class="cf-math-sup">OT</sup>
                </span>
            );
        case 'B_FL_OT':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">FL</sub>
                    <sup class="cf-math-sup">OT</sup>
                </span>
            );
        case 'theta_SkH':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b8'}</var>
                    <sub class="cf-math-sub">SkH</sub>
                </span>
            );
        case 'theta_SkH_SOT':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b8'}</var>
                    <sub class="cf-math-sub">SkH</sub>
                    <sup class="cf-math-sup">SOT</sup>
                </span>
            );
        case 'theta_SkH_STT':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b8'}</var>
                    <sub class="cf-math-sub">SkH</sub>
                    <sup class="cf-math-sup">STT</sup>
                </span>
            );
        case 'D_xx':
            return (
                <span class={cls}>
                    <var class="cf-math-base">D</var>
                    <sub class="cf-math-sub">xx</sub>
                </span>
            );
        case 'dt_CFL':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">{'\u0394'}</span>
                    <var class="cf-math-base">t</var>
                    <sub class="cf-math-sub">CFL</sub>
                </span>
            );
        case 'B_ex_max':
        case 'B_ex,max':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">ex,max</sub>
                </span>
            );
        case 'tau_0':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03c4'}</var>
                    <sub class="cf-math-sub">0</sub>
                </span>
            );
        case 'tau_ret':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03c4'}</var>
                </span>
            );
        case 'Delta_stab':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">{'\u0394'}</span>
                </span>
            );
        case 'Lambda':
            return (
                <span class={cls}>
                    <span class="cf-math-roman">{'\u039b'}</span>
                </span>
            );
        case 'eps_prime':
            return (
                <span class={cls}>
                    <var class="cf-math-base">{'\u03b5'}</var>
                    <span class="cf-math-roman">{'\u2032'}</span>
                </span>
            );
        case 'B_DL_MTJ':
            return (
                <span class={cls}>
                    <var class="cf-math-base">B</var>
                    <sub class="cf-math-sub">DL</sub>
                    <sup class="cf-math-sup">MTJ</sup>
                </span>
            );
        default: {
            const usIdx = s.indexOf('_');
            if (usIdx > 0 && usIdx < s.length - 1) {
                return (
                    <span class={cls}>
                        <var class="cf-math-base">{s.slice(0, usIdx)}</var>
                        <sub class="cf-math-sub">{s.slice(usIdx + 1)}</sub>
                    </span>
                );
            }
            return (
                <span class={cls}>
                    <var class="cf-math-base">{s}</var>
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
 * Semantic HTML compound unit renderer (`kJ/m` + `<sup>3</sup>`, `mJ/m` + `<sup>2</sup>`,
 * `μm`, `Å`, `°`, `μ` + `<sub>B</sub>`). Strictly returns `null` for dimensionless `''` or `'1'`.
 */
export function ChemUnit(props: {
    readonly unit: string;
    readonly parts?: readonly UnitDisplayPart[];
    readonly className?: string;
}): JSX.Element | null {
    if (!props.unit || props.unit === '1') {
        return null;
    }
    const cls = props.className ? `cf-unit ${props.className}` : 'cf-unit';
    if (props.unit === 'uB' || props.unit === 'mu_B' || props.unit === '\u03bc_B') {
        return (
            <span class={cls}>
                {'\u03bc'}
                <sub>B</sub>
            </span>
        );
    }
    if (props.unit === 'meV\u00b7\u00c5\u00b2' || props.unit === 'meV*A^2') {
        return (
            <span class={cls}>
                meV{'\u00b7\u00c5'}
                <sup>2</sup>
            </span>
        );
    }
    if (props.unit === 'm/(s*T)' || props.unit === 'm/(s\u00b7T)') {
        return (
            <span class={cls}>
                m/(s{'\u00b7'}T)
            </span>
        );
    }
    const resolvedParts = props.parts ?? tokenizeUnitDisplay(props.unit);
    if (resolvedParts.length === 0) {
        return null;
    }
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
 * Copyable SI equivalence preview (`= 3.76e5 A/m`, `= 1.5e-11 J/m`, `= 300 K`) in weight-400 JetBrains Mono.
 * Enforces uniform `e`-notation without `e0` (and plain decimal for Kelvin temperature `K`),
 * omitting unit suffix completely on dimensionless quantities.
 */
export function SiPreview(props: {
    readonly preview: StructuredSiPreview | null;
    readonly className?: string;
}): JSX.Element | null {
    const p = props.preview;
    if (p === null) return null;
    const cls = props.className ? `cf-code ${props.className}` : 'cf-code';
    const hasUnit = Boolean(p.siUnit && p.siUnit !== '1');

    const numText =
        p.siUnit === 'K'
            ? formatDisplayNumber(p.siValue)
            : p.siValue === 0
              ? '0'
              : p.mantissa.replace(/^-/, '').length > 6
                ? formatSiScientificNumber(p.siValue, 5)
                : p.scientificText;

    return (
        <span class={cls}>
            {'= '}
            {numText}
            {hasUnit ? (
                <>
                    {' '}
                    <ChemUnit unit={p.siUnit} parts={p.siUnitParts} />
                </>
            ) : null}
        </span>
    );
}

const CODE_TOKENS = new Set<string>([
    'Msat.SetRegion',
    'Aex.SetRegion',
    'Ku1.SetRegion',
    'Dind.SetRegion',
    'Dbulk.SetRegion',
    'Msat',
    'Aex',
    'Ku1',
    'AnisU',
    'anisU',
    'Kc1',
    'Dind',
    'Dbulk',
    'GammaLL',
    'FixDt',
    'MinDt',
    'MaxDt',
    'MaxErr',
    'Temp',
    'ThermSeed',
    'SetSolver(-1)',
    'SetSolver(1)',
    'SetSolver(2)',
    'SetSolver(3)',
    'SetSolver(4)',
    'SetSolver(5)',
    'SetSolver(6)',
    'SetSolver',
    'SetGridsize',
    'SetCellsize',
    'SetMesh',
    'SetPBC',
    'TableAutoSave(dt_samp)',
    'TableAutoSave',
    'AutoSave',
    'AddFieldTerm',
    'RemoveCustomFields()',
    'RemoveCustomFields',
    'ConstVector',
    'Cross',
    'Mul',
    'Add',
    'Const',
    'DefRegion',
    'SetRegion',
    'ext_makegrains',
    'ext_scaleExchange',
    'FreeLayerThickness',
    'FixedLayerPosition',
    'FIXEDLAYER_TOP',
    'FIXEDLAYER_BOTTOM',
    'FixedLayer',
    'Lambda',
    'EpsilonPrime',
    'DisableZhangLiTorque',
    'DisableSlonczewskiTorque',
    'EnableDemag',
    'EdgeSmooth',
    'OutputFormat',
    'OVF1_TEXT',
    'OVF1_BINARY',
    'OVF2_TEXT',
    'OVF2_BINARY',
    'STRUCTURED_POINTS',
    'ImageData',
    'p_OT',
    'B_OT_DL',
    'B_OT_FL',
    'table.txt',
    'relax()',
    'minimize()',
    'cuda/zhangli2.cu',
    'cuda/slonczewski2.cu',
    'cuda/dmi.cu',
    'engine/exchange.go',
    'engine/regions.go',
    'engine/temperature.go',
    'engine/rk56.go',
    'engine/rk45dp.go',
    'engine/rk23.go',
    'engine/heun.go',
    'engine/euler.go',
]);

const MATH_TOKEN_TO_SYMBOL: Readonly<Record<string, string>> = Object.freeze({
    l_ex: 'l_ex',
    Delta_eff: 'Delta_eff',
    '\u0394_eff': 'Delta_eff',
    Delta_0: 'Delta_0',
    '\u0394_0': 'Delta_0',
    delta_DW: 'delta_DW',
    '\u03b4_DW': 'delta_DW',
    K_eff: 'K_eff',
    K_u1: 'K_u1',
    'K_u,tot': 'K_u,tot',
    K_u_tot: 'K_u,tot',
    K_d: 'K_d',
    K_s: 'K_s',
    K_v: 'K_v',
    K_perp: 'K_perp',
    K_1: 'K_1',
    K_2: 'K_2',
    M_s: 'M_s',
    M_eff: 'M_eff',
    A_ex: 'A_ex',
    'A_ex(T)': 'A_ex(T)',
    'K_u1(T)': 'K_u1(T)',
    'D(T)': 'D(T)',
    D_ind: 'D_ind',
    D_bulk: 'D_bulk',
    D_s: 'D_s',
    D_c: 'D_c',
    D_ex: 'D_ex',
    xi_DMI: 'xi_DMI',
    '\u03be_DMI': 'xi_DMI',
    L_D: 'L_D',
    'l_c,0': 'l_c,0',
    l_c_0: 'l_c_0',
    l_c: 'l_c',
    t_c: 't_c',
    R_sd: 'R_sd',
    l_min: 'l_min',
    'B_K,eff': 'B_K,eff',
    B_Keff: 'B_Keff',
    H_Keff: 'H_Keff',
    H_sat: 'H_sat',
    H_K: 'H_K',
    B_K: 'B_K',
    B_s: 'B_s',
    B_DMI: 'B_DMI',
    B_D: 'B_D',
    'B_W,0': 'B_W,0',
    B_W_0: 'B_W_0',
    'B_W,DMI': 'B_W,DMI',
    B_W_DMI: 'B_W_DMI',
    B_SW: 'B_SW',
    B_sw: 'B_sw',
    B_ext: 'B_ext',
    B_z: 'B_z',
    B_rf: 'B_rf',
    Delta_B0: 'Delta_B0',
    '\u0394B_0': 'Delta_B0',
    '\u0394B_FWHM': 'dB_FWHM',
    '\u0394B_pp': 'dB_pp',
    dB_FWHM: 'dB_FWHM',
    dB_pp: 'dB_pp',
    B_DL: 'B_DL',
    B_FL: 'B_FL',
    'B_th,rms': 'B_th,rms',
    B_th_rms: 'B_th_rms',
    B_therm: 'B_therm',
    u_LLG: 'u_LLG',
    u_mx3: 'u_mx3',
    gamma_LL: 'gamma_LL',
    gammaLL: 'gamma_LL',
    '\u03b3_LL': 'gamma_LL',
    gamma_0: 'gamma_0',
    '\u03b3_0': 'gamma_0',
    g_factor: 'g_factor',
    mu_0: 'mu_0',
    '\u03bc_0': 'mu_0',
    '\u03bc\u2080': 'mu_0',
    mu_B: 'mu_B',
    '\u03bc_B': 'mu_B',
    mu_DW: 'mu_DW',
    '\u03bc_DW': 'mu_DW',
    dv_DW: 'dv_DW',
    dB_z: 'dB_z',
    mu_s: 'mu_s',
    '\u03bc_s': 'mu_s',
    mu_fu: 'mu_fu',
    '\u03bc_fu': 'mu_fu',
    k_B: 'k_B',
    k_BT: 'k_BT',
    V_cell: 'V_cell',
    V_site: 'V_site',
    V_uc: 'V_uc',
    Z_fu: 'Z_fu',
    rho_XRD: 'rho_XRD',
    '\u03c1_XRD': 'rho_XRD',
    rho_exp: 'rho_exp',
    '\u03c1_exp': 'rho_exp',
    t_FM: 't_FM',
    t_SRT: 't_SRT',
    t_eff: 't_eff',
    t_z: 't_z',
    t_0: 't_0',
    t_1L: 't_1L',
    thickness_m: 'thickness_m',
    temperature_K: 'temperature_K',
    n_surf: 'n_surf',
    n_site: 'n_site',
    n_mag: 'n_mag',
    theta_B_deg: 'theta_B',
    theta_B: 'theta_B',
    '\u03b8_B': 'theta_B',
    phi_B_deg: 'phi_B',
    phi_B: 'phi_B',
    '\u03c6_B': 'phi_B',
    theta_SH: 'theta_SH',
    '\u03b8_SH': 'theta_SH',
    theta_OH: 'theta_OH',
    '\u03b8_OH': 'theta_OH',
    T_int: 'T_int',
    eta_LS: 'eta_LS',
    '\u03b7_LS': 'eta_LS',
    eta_FL_OT: 'eta_FL_OT',
    xi_OT: 'xi_OT',
    '\u03be_OT': 'xi_OT',
    '\u03be_DL,tot': 'xi_DL',
    '\u03be_DL': 'xi_DL',
    xi_DL: 'xi_DL',
    B_DL_OT: 'B_DL_OT',
    B_FL_OT: 'B_FL_OT',
    B_DL_MTJ: 'B_DL_MTJ',
    theta_SkH: 'theta_SkH',
    '\u03b8_SkH': 'theta_SkH',
    theta_SkH_SOT: 'theta_SkH_SOT',
    theta_SkH_STT: 'theta_SkH_STT',
    D_xx: 'D_xx',
    I_SOT: 'I_SOT',
    v_SOT: 'v_SOT',
    v_STT: 'v_STT',
    G_gyro: 'G_gyro',
    dt_CFL: 'dt_CFL',
    '\u0394t_CFL': 'dt_CFL',
    'B_ex,max': 'B_ex,max',
    B_ex_max: 'B_ex,max',
    f_ex: 'f_ex',
    tau_0: 'tau_0',
    '\u03c4_0': 'tau_0',
    E_b: 'E_b',
    J_z: 'J_z',
    J_c0: 'J_c0',
    T_L: 'T_L',
    B_x: 'B_x',
    B_y: 'B_y',
    a_0: 'a_0',
    d_nn: 'd_nn',
    r_nn: 'r_nn',
    m_r: 'm_r',
    m_phi: 'm_phi',
    'm_\u03c6': 'm_phi',
    m_ip: 'm_ip',
    eta_FL: 'eta_FL',
    '\u03b7_FL': 'eta_FL',
    helicity_deg: 'gamma_h',
    gamma_h: 'gamma_h',
    '\u03b3_h': 'gamma_h',
    f_FMR: 'f_FMR',
    f_OOP: 'f_OOP',
    f_IP: 'f_IP',
    f_Nyq: 'f_Nyq',
    f_max: 'f_max',
    '\u0394f_FFT': 'df_FFT',
    df_FFT: 'df_FFT',
    dt_sample: 'dt_samp',
    dt_samp: 'dt_samp',
    '\u0394t_samp': 'dt_samp',
    T_tot: 'T_tot',
    T_total: 'T_total',
    T_Larmor: 'T_Larmor',
    T_C: 'T_C',
    tau_rel: 'tau_rel',
    '\u03c4_rel': 'tau_rel',
    D_sw: 'D_sw',
    N_samp: 'N_samp',
    R_Sk: 'R_Sk',
    R_tex: 'R_tex',
    E_tot: 'E_tot',
    E_0: 'E_0',
    E_anis: 'E_anis',
    E_FM: 'E_FM',
    E_AFM: 'E_AFM',
    F_SOT: 'F_SOT',
    s_pos: 's_pos',
    N_i: 'N_i',
    K_0: 'K_0',
    A_0: 'A_0',
    M_0: 'M_0',
    S_z: 'S_z',
    S_i: 'S_i',
    S_j: 'S_j',
    J_raw: 'J_raw',
    M_mol: 'M_mol',
    N_A: 'N_A',
    Q_BL: 'Q_BL',
    C_eff: 'C_eff',
    Delta_th: 'Delta_th',
    '\u0394_th': 'Delta_th',
    sigma_0: 'sigma_0',
    '\u03c3_0': 'sigma_0',
    sigma_DW: 'sigma_DW',
    '\u03c3_DW': 'sigma_DW',
    sigma_def: 'sigma_def',
    '\u0394\u03c3_DW': 'dsigma',
    '\u0394\u03b8_max': 'dtheta_max',
    dtheta_max_deg: 'dtheta_max',
    dtheta_max: 'dtheta_max',
    cells_per_DW: 'cells_per_DW',
    J_ij: 'J_ij',
    d_ij: 'd_ij',
    k_u: 'k_u',
    J_c: 'J_c',
    p_A: 'p_A',
    p_K: 'p_K',
    p_D: 'p_D',
    beta_K: 'beta_K',
    '\u03b2_K': 'beta_K',
    beta_D: 'beta_D',
    '\u03b2_D': 'beta_D',
    eta_A: 'eta_A',
    '\u03b7_A': 'eta_A',
    X_base: 'X_base',
    X_cur: 'X_cur',
    N_L: 'N_L',
    C_nv: 'C_nv',
    C_3v: 'C_3v',
    D_2d: 'D_2d',
    L1_0: 'L1_0',
    P6_3: 'P6_3',
    m_z: 'm_z',
    m_x: 'm_x',
    m_y: 'm_y',
    N_x: 'N_x',
    N_y: 'N_y',
    N_z: 'N_z',
    L_x: 'L_x',
    L_y: 'L_y',
    L_z: 'L_z',
    Lx: 'Lx',
    Ly: 'Ly',
    Lz: 'Lz',
    Nx: 'Nx',
    Ny: 'Ny',
    Nz: 'Nz',
    topo_Nx: 'topo_Nx',
    topo_Ny: 'topo_Ny',
    topo_Lx: 'topo_Lx',
    topo_Ly: 'topo_Ly',
    dx: 'dx',
    dy: 'dy',
    dz: 'dz',
    PBC_x: 'PBC_x',
    PBC_y: 'PBC_y',
    PBC_z: 'PBC_z',
    alpha: 'alpha',
});

function escapeRegexLiteral(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const ALL_RICH_TOKENS = Object.freeze(
    [...Array.from(CODE_TOKENS), ...Object.keys(MATH_TOKEN_TO_SYMBOL)].sort(
        (a, b) => b.length - a.length,
    ),
);

const GREEK_WORD_RANGE = `${String.fromCharCode(0x0370)}-${String.fromCharCode(0x03ff)}`;

const RICH_TOKEN_REGEX = new RegExp(
    `(?<![A-Za-z0-9_${GREEK_WORD_RANGE}])(${ALL_RICH_TOKENS.map(escapeRegexLiteral).join('|')})(?![A-Za-z0-9_${GREEK_WORD_RANGE}])`,
    'g',
);

function normalizeInlineOperators(raw: string): string {
    return raw
        .replace(/<=/g, '\u2264')
        .replace(/>=/g, '\u2265')
        .replace(/!=/g, '\u2260')
        .replace(/<</g, '\u226a')
        .replace(/>>/g, '\u226b');
}

/**
 * Deterministically converts plain-text physics prose into Light-DOM Preact VNodes,
 * formatting mathematical variables with `<MathSym />` and literal MuMax3 identifiers
 * with `<code class="cf-code cf-inline-code">` while keeping prose typography uniform.
 */
export function renderRichPhysicsProse(raw: string): ComponentChildren {
    const text = normalizeInlineOperators(raw);
    const out: ComponentChildren[] = [];
    let lastIndex = 0;
    RICH_TOKEN_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    let keyIdx = 0;

    while ((match = RICH_TOKEN_REGEX.exec(text)) !== null) {
        const token = match[1]!;
        const start = match.index;
        if (start > lastIndex) {
            out.push(text.slice(lastIndex, start));
        }
        if (CODE_TOKENS.has(token)) {
            out.push(
                <code key={`c-${keyIdx++}`} class="cf-code cf-inline-code">
                    {token}
                </code>,
            );
        } else {
            const sym = MATH_TOKEN_TO_SYMBOL[token] ?? token;
            out.push(<MathSym key={`m-${keyIdx++}`} symbol={sym} />);
        }
        lastIndex = start + token.length;
    }

    if (lastIndex < text.length) {
        out.push(text.slice(lastIndex));
    }
    return out.length === 1 ? out[0]! : <Fragment>{out}</Fragment>;
}

export function RichBiProse(props: { readonly text: BilingualCopy }): JSX.Element {
    return (
        <>
            <span class="lang-en" lang="en">
                {renderRichPhysicsProse(props.text.en)}
            </span>
            <span class="lang-zh" lang="zh-CN">
                {renderRichPhysicsProse(props.text.zh)}
            </span>
        </>
    );
}
