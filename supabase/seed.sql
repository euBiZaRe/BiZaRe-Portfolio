-- ============================================================================
-- BiZaRe Unified Platform — Development Seed Data (iRacing Store & Software)
-- GBP integer minor units (price_pence). Do NOT seed production secrets or real customers.
-- ============================================================================

INSERT INTO public.product_categories (slug, name, description, sort_order)
VALUES
  ('overlays', 'OBS Overlays & Streaming Tools', 'Modular low-latency iRacing & OBS HUD overlays for streamers and racers.', 1),
  ('telemetry', 'Telemetry & Race Engineering', 'Live race engineering, stint telemetry, and setup analysis software.', 2),
  ('strategy', 'Fuel Calculators & Race Strategy', 'Precision fuel burn, pit window, and race strategy utilities.', 3),
  ('endurance', 'Endurance Racing Applications', 'Team stint scheduling, driver swap, and endurance command tools.', 4),
  ('utilities', 'Custom iRacing Utilities', 'Lightweight utilities, launchers, and custom software tools.', 5)
ON CONFLICT (slug) DO UPDATE
  SET name = EXCLUDED.name,
      description = EXCLUDED.description,
      sort_order = EXCLUDED.sort_order;

INSERT INTO public.products (
  category_id, slug, title, summary, description, currency, price_pence,
  is_free, requires_licence, published, preview_image_path, min_supported_version,
  release_status, billing_model, features, compatibility, install_instructions, trial_days
)
VALUES
  (
    (SELECT id FROM public.product_categories WHERE slug = 'endurance'),
    'bizare-race-telemetry-suite',
    'BiZaRe Race Telemetry Suite',
    'Endurance race engineering, fuel strategy, stint manager, and live telemetry desktop suite for iRacing.',
    'Built with Electron and React. Centralises live race control, global fuel tracking, dynamic relatives, car health monitoring, and setup management.',
    'GBP',
    0,
    true,
    false,
    true,
    '/images/iracing_portal.png',
    'v1.2.0',
    'in_development',
    'free',
    '["Live race control & stint overview","Global fuel burn tracking","Dynamic relatives & track intervals","Setup & car health summaries"]'::jsonb,
    '["iRacing Desktop Client (Windows 10/11 64-bit)","60Hz local telemetry SDK bridge"]'::jsonb,
    'Download the ZIP archive from your Account Library, extract to a local folder, and launch BiZaReTelemetrySuite.exe while iRacing is running.',
    0
  ),
  (
    (SELECT id FROM public.product_categories WHERE slug = 'overlays'),
    'bizare-iracing-overlay-v2',
    'BiZaRe iRacing Overlay V2',
    'Modular, low-latency Canvas/Electron HUD & OBS overlay suite for iRacing: relatives, standings, inputs, radar, and fuel.',
    'High-contrast motorsport HUD built for single-screen, triple-monitor, and OBS streaming setups. Available as a one-time licence or recurring Monthly/Annual subscription with continuous updates.',
    'GBP',
    1200,
    false,
    true,
    true,
    '/images/aerobyte_platform.png',
    'v2.0.0-beta',
    'in_development',
    'subscription',
    '["Drag-and-drop modular HUD widgets","OBS transparent browser-source mode","Low-latency input & radar overlays","Continuous iRacing season updates"]'::jsonb,
    '["iRacing (Windowed / Borderless Windowed)","OBS Studio 29+ (optional streaming mode)","Windows 10 / 11 (64-bit)"]'::jsonb,
    'Install the package from your Account Library, enter your BZR- licence key on first launch, and toggle OBS Browser Source if streaming.',
    0
  ),
  (
    (SELECT id FROM public.product_categories WHERE slug = 'strategy'),
    'bizare-stint-logger',
    'BiZaRe Fuel & Stint Logger',
    'Lightweight background utility for capturing lap-by-lap fuel burn, tyre wear estimates, and stint summaries.',
    'Designed for drivers who want clean CSV/JSON stint logs and fuel calculations without running a full team command centre.',
    'GBP',
    0,
    true,
    false,
    true,
    '/images/aerobyte_shop.png',
    'v1.0.0',
    'coming_soon',
    'free',
    '["Automatic lap-by-lap fuel burn logging","CSV & JSON stint export","Lightweight background footprint"]'::jsonb,
    '["iRacing SDK compatible","Windows 10 / 11 (64-bit)"]'::jsonb,
    'Extract the archive and run BiZaReStintLogger.exe before joining an iRacing session.',
    0
  ),
  (
    (SELECT id FROM public.product_categories WHERE slug = 'utilities'),
    'bizare-rl-bot-trainer',
    'BiZaRe AI Rocket League Bot Trainer GUI',
    'WPF dark-themed training dashboard for RLGym & RocketSim PPO models with live reward/value telemetry.',
    'Desktop trainer interface featuring multi-tier engine core modes, integrated terminal logs, and live RLBot deployment.',
    'GBP',
    2000,
    false,
    true,
    true,
    '/images/rl_bot.png',
    'v1.0.0',
    'in_development',
    'one_time',
    '["WPF Dark-Themed Trainer Dashboard","Live reward & value-loss telemetry","Multi-tier simulation engine modes"]'::jsonb,
    '["Windows 10 / 11 (64-bit)","Python 3.10+ & RocketSim runtime"]'::jsonb,
    'Download the installer from your Account Library and activate with your BZR- licence key.',
    0
  )
ON CONFLICT (slug) DO UPDATE
  SET category_id = EXCLUDED.category_id,
      title = EXCLUDED.title,
      summary = EXCLUDED.summary,
      description = EXCLUDED.description,
      preview_image_path = EXCLUDED.preview_image_path,
      release_status = EXCLUDED.release_status,
      billing_model = EXCLUDED.billing_model,
      features = EXCLUDED.features,
      compatibility = EXCLUDED.compatibility,
      install_instructions = EXCLUDED.install_instructions;

-- Seed Monthly & Annual GBP Subscription Plans for BiZaRe iRacing Overlay V2
INSERT INTO public.subscription_plans (
  product_id, slug, name, tier_label, billing_interval, currency, price_pence,
  trial_days, features, active, sort_order
)
VALUES
  (
    (SELECT id FROM public.products WHERE slug = 'bizare-iracing-overlay-v2'),
    'pro-monthly',
    'Overlay V2 Pro — Monthly',
    'Pro Monthly',
    'month',
    'GBP',
    499,
    0,
    '["All HUD & OBS overlay widgets","Automatic season updates","Cancel anytime"]'::jsonb,
    true,
    1
  ),
  (
    (SELECT id FROM public.products WHERE slug = 'bizare-iracing-overlay-v2'),
    'pro-annual',
    'Overlay V2 Pro — Annual',
    'Pro Annual (Save 33%)',
    'year',
    'GBP',
    3999,
    0,
    '["All HUD & OBS overlay widgets","Priority feature updates","2 months free vs monthly"]'::jsonb,
    true,
    2
  )
ON CONFLICT (product_id, slug) DO UPDATE
  SET name = EXCLUDED.name,
      tier_label = EXCLUDED.tier_label,
      billing_interval = EXCLUDED.billing_interval,
      price_pence = EXCLUDED.price_pence,
      features = EXCLUDED.features,
      active = EXCLUDED.active,
      sort_order = EXCLUDED.sort_order;
