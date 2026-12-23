const base = import.meta.env.BASE_URL;

export const STORE_CURRENCY = 'GBP';

export function formatStorePriceGbp(pricePence, isFree) {
  if (isFree || !pricePence) return 'Free';
  return `£${(pricePence / 100).toFixed(2)}`;
}

export const storeCategories = [
  { id: 'all', label: 'All Products' },
  { id: 'overlays', label: 'iRacing Overlays' },
  { id: 'tools', label: 'Telemetry & Strategy Tools' },
  { id: 'apps', label: 'Desktop Applications' }
];

/**
 * DEVELOPMENT / DEMO STOREFRONT CATALOGUE
 * Authoritative currency: GBP (pricePence in integer minor units).
 * Independent BiZaRe digital products (demo/development data).
 * GRiD UP is showcased strictly as a portfolio case study, not a store dependency.
 * Live Stripe payments and protected downloads are disabled in Phase 4A.
 */
export const storeProducts = [
  {
    id: 'bizare-race-telemetry-suite',
    slug: 'bizare-race-telemetry-suite',
    title: 'BiZaRe Race Telemetry Suite (Demo)',
    category: 'apps',
    categoryLabel: 'Desktop Application',
    published: true,
    isFree: true,
    currency: 'GBP',
    pricePence: 0,
    requiresLicence: false,
    badge: 'Free / Demo Entry',
    latestVersion: 'v1.4.0',
    minSupportedVersion: 'v1.2.0',
    fileMeta: { fileName: 'BiZaRe-Telemetry-Suite-v1.4.0-win64.zip', sizeLabel: 'Demo placeholder' },
    summary:
      'Independent endurance race engineering, fuel strategy, stint manager, and live telemetry desktop suite.',
    description:
      'Built with Electron and React. Centralises live race control, global fuel tracking, dynamic relatives, car health monitoring, and setup management.',
    heroImage: `${base}images/iracing_portal.png`,
    screenshots: [
      `${base}images/iracing_portal.png`,
      `${base}images/aerobyte_platform.png`
    ],
    systemRequirements: [
      'Windows 10 / 11 (64-bit)',
      'iRacing Desktop Client running locally',
      '8 GB RAM minimum (16 GB recommended)',
      '150 MB free disk space'
    ],
    changelog: [
      {
        version: 'v1.4.0',
        date: 'Demo Changelog',
        notes: 'Added Setup Centre comparison view, Fuel Strategy stint calculator, and improved telemetry bridge stability.'
      },
      {
        version: 'v1.3.0',
        date: 'Demo Changelog',
        notes: 'Introduced Team Lobby sync and Car Health damage alerts.'
      }
    ],
    downloadInfo: 'Placeholder download flow — protected signed downloads will activate via dedicated BiZaRe Firebase Storage.',
    isDemoData: true
  },
  {
    id: 'bizare-iracing-overlay-v2',
    slug: 'bizare-iracing-overlay-v2',
    title: 'BiZaRe iRacing Overlay V2 (Demo)',
    category: 'overlays',
    categoryLabel: 'iRacing Overlay',
    published: true,
    isFree: false,
    currency: 'GBP',
    pricePence: 1200,
    requiresLicence: true,
    badge: 'Paid Product (Demo)',
    latestVersion: 'v2.0.0-beta',
    minSupportedVersion: 'v2.0.0-beta',
    fileMeta: { fileName: 'BiZaRe-Overlay-V2-Setup.exe', sizeLabel: 'Demo placeholder' },
    summary:
      'Modular, low-latency Canvas/Electron telemetry overlay suite for iRacing: relatives, standings, inputs, radar, and fuel.',
    description:
      'High-contrast motorsport HUD built for single-screen and triple-monitor setups. Features drag-and-drop widget positioning, customisable opacity, and minimal CPU/GPU overhead.',
    heroImage: `${base}images/aerobyte_platform.png`,
    screenshots: [
      `${base}images/aerobyte_platform.png`,
      `${base}images/iracing_portal.png`
    ],
    systemRequirements: [
      'Windows 10 / 11 (64-bit)',
      'iRacing (Windowed or Borderless Windowed mode)',
      'Active BiZaRe Store account & licence (when live)'
    ],
    changelog: [
      {
        version: 'v2.0.0-beta',
        date: 'Demo Changelog',
        notes: 'Rebuilt Canvas rendering pipeline, added modular grid snapping and dark/lime motorsport theme.'
      }
    ],
    downloadInfo: 'Demo GBP pricing & licensing — live Stripe Checkout and licence keys are disabled in Phase 4A.',
    isDemoData: true
  },
  {
    id: 'bizare-stint-logger',
    slug: 'bizare-stint-logger',
    title: 'BiZaRe Telemetry & Stint Logger (Demo)',
    category: 'tools',
    categoryLabel: 'Telemetry & Strategy Tool',
    published: true,
    isFree: true,
    currency: 'GBP',
    pricePence: 0,
    requiresLicence: false,
    badge: 'Free Tool (Demo)',
    latestVersion: 'v1.1.2',
    minSupportedVersion: 'v1.0.0',
    fileMeta: { fileName: 'BiZaRe-Stint-Logger-v1.1.2.zip', sizeLabel: 'Demo placeholder' },
    summary:
      'Lightweight background utility for capturing lap-by-lap fuel burn, tyre wear estimates, and stint summaries.',
    description:
      'Designed for drivers who want clean CSV/JSON stint logs without running a full team command centre.',
    heroImage: `${base}images/aerobyte_shop.png`,
    screenshots: [`${base}images/aerobyte_shop.png`],
    systemRequirements: [
      'Windows 10 / 11 (64-bit)',
      'iRacing SDK compatible'
    ],
    changelog: [
      {
        version: 'v1.1.2',
        date: 'Demo Changelog',
        notes: 'Reduced memory footprint and improved wet-track lap time logging.'
      }
    ],
    downloadInfo: 'Placeholder download flow — requires dedicated BiZaRe Firebase Storage before live release.',
    isDemoData: true
  },
  {
    id: 'bizare-rl-bot-trainer',
    slug: 'bizare-rl-bot-trainer',
    title: 'BiZaRe AI Rocket League Bot Trainer GUI (Demo)',
    category: 'apps',
    categoryLabel: 'Desktop Application',
    published: true,
    isFree: false,
    currency: 'GBP',
    pricePence: 2000,
    requiresLicence: true,
    badge: 'Paid Product (Demo)',
    latestVersion: 'v1.0.5',
    minSupportedVersion: 'v1.0.0',
    fileMeta: { fileName: 'BiZaRe-RL-Trainer-v1.0.5.zip', sizeLabel: 'Demo placeholder' },
    summary:
      'WPF dark-themed training dashboard for RLGym & RocketSim PPO models with live reward/value telemetry.',
    description:
      'Desktop trainer interface featuring multi-tier engine core modes, integrated terminal logs, and live RLBot deployment.',
    heroImage: `${base}images/rl_bot.png`,
    screenshots: [`${base}images/rl_bot.png`],
    systemRequirements: [
      'Windows 10 / 11 (64-bit)',
      'Python 3.10+ & .NET Desktop Runtime',
      'CUDA-compatible GPU recommended for training'
    ],
    changelog: [
      {
        version: 'v1.0.5',
        date: 'Demo Changelog',
        notes: 'Added live step-rate telemetry graph and checkpoint auto-save.'
      }
    ],
    downloadInfo: 'Demo GBP pricing & licensing — live Stripe Checkout and protected downloads are disabled in Phase 4A.',
    isDemoData: true
  }
];
