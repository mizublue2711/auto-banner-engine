/**
 * COSRX × ULTA Beauty — US Early Black Friday Campaign Configuration
 * URL Hash: #cosrx
 */
export const cosrxProject = {
  id: "cosrx",
  hash: "#cosrx",
  brandName: "COSRX × ULTA Beauty",
  campaignTitle: "Early Black Friday — Zero-Gravity Floating Beauty",
  category: "Derm-Skincare & Prestige Retail",
  headerTelemetry: {
    tickerKey: "cosrx.ticker_announcement",
    pills: [
      { id: "pill-a", key: "cosrx.pill_workflow_a" },
      { id: "pill-b", key: "cosrx.pill_workflow_b" },
      { id: "pill-qa", key: "cosrx.pill_qa_status" }
    ]
  },
  theme: {
    primaryColor: "#F26B1C",      // ULTA Carrot Orange
    accentColor: "#E2E8F0",       // Liquid Chrome / Silver
    surface: "#121316",          // Obsidian Black Canvas
    textWhite: "#FFFFFF",
    darkText: "#161616",
    paletteSwatches: [
      { name: "ULTA Carrot Orange", hex: "#F26B1C" },
      { name: "Liquid Chrome Silver", hex: "#E2E8F0" },
      { name: "Obsidian Canvas", hex: "#121316" },
      { name: "Pure White", hex: "#FFFFFF" }
    ]
  },
  hero: {
    eyebrowKey: "cosrx.hero_eyebrow",
    titleKey: "cosrx.hero_title",
    subtitleKey: "cosrx.hero_subtitle",
    backdropImage: "./assets/deliverables/cosrx/cosrx_master_1200x1200.png",
    enableSnowEffect: false,
    enableThreeJs: false,
    hotspots: [
      {
        id: "pin-stage",
        index: "01",
        coords: { x: 52, y: 56 },
        titleKey: "cosrx.hotspot_stage_title",
        descKey: "cosrx.hotspot_stage_desc",
        cutoutImage: "./assets/cutouts/corsx/01_complete-stage-composer.png"
      },
      {
        id: "pin-headline-chrome",
        index: "02",
        coords: { x: 50, y: 22 },
        titleKey: "cosrx.hotspot_headline_title",
        descKey: "cosrx.hotspot_headline_desc",
        cutoutImage: "./assets/cutouts/corsx/02_3d-liquid-chrome-headline.png"
      },
      {
        id: "pin-conversion-dock",
        index: "03",
        coords: { x: 50, y: 84 },
        titleKey: "cosrx.hotspot_cta_title",
        descKey: "cosrx.hotspot_cta_desc",
        cutoutImage: "./assets/cutouts/corsx/03_multi-layered-floating-product-burst.png"
      }
    ]
  },
  workflowBKeepsake: {
    sectionTitleKey: "cosrx.workflow_b_title",
    sectionDescKey: "cosrx.workflow_b_desc",
    sourceFileBadge: "FILE GỐC: COSRX_BLACKFRIDAY_MASTER_1200x1200.PSD",
    featureBullets: [
      "cosrx.bullet_layout",
      "cosrx.bullet_product_integrity",
      "cosrx.bullet_brand_safety",
      "cosrx.bullet_psd_deliverables"
    ],
    folderCover: {
      badge: "COSRX × ULTA // 4 PLACEMENTS",
      titleKey: "cosrx.folder_cover_title",
      ctaKey: "cosrx.folder_cover_cta"
    }
  },
  placements: [
    {
      id: "cosrx_master_1200x1200",
      label: "Canonical Master (Square 1:1)",
      width: 1200,
      height: 1200,
      aspectRatio: "1/1",
      staticUrl: "./assets/deliverables/cosrx/cosrx_master_1200x1200.png",
      psdUrl: "./assets/deliverables/cosrx/cosrx_master_1200x1200.psd"
    },
    {
      id: "cosrx_meta_1080x1920",
      label: "Meta Story / Reels (Vertical 9:16)",
      width: 1080,
      height: 1920,
      aspectRatio: "9/16",
      staticUrl: "./assets/deliverables/cosrx/cosrx_meta_1080x1920.png",
      psdUrl: "./assets/deliverables/cosrx/cosrx_meta_1080x1920.psd"
    },
    {
      id: "cosrx_demandgen_1200x628",
      label: "Google Demand Gen (Wide 1.91:1)",
      width: 1200,
      height: 628,
      aspectRatio: "1.91/1",
      staticUrl: "./assets/deliverables/cosrx/cosrx_demandgen_1200x628.png",
      psdUrl: "./assets/deliverables/cosrx/cosrx_demandgen_1200x628.psd"
    },
    {
      id: "cosrx_criteo_800x1200",
      label: "Criteo Display (Vertical 2:3)",
      width: 800,
      height: 1200,
      aspectRatio: "2/3",
      staticUrl: "./assets/deliverables/cosrx/cosrx_criteo_800x1200.png",
      psdUrl: "./assets/deliverables/cosrx/cosrx_criteo_800x1200.psd"
    }
  ],
  downloads: {
    packageZipUrl: "https://pub-b61e4ba5294d47b594f0d427db0aa7b5.r2.dev/TASK_COSRX.zip",
    packageZipName: "TASK_COSRX.zip",
    packageSize: "8-Group Master PSD & 4-Size Suite",
    masterPsdUrl: "https://pub-b61e4ba5294d47b594f0d427db0aa7b5.r2.dev/TASK_COSRX.zip"
  },
  telemetry: {
    totalPlacements: 4,
    psdIncluded: true,
    fontSpec: "3D Liquid Chrome Display & High-Legibility Sans",
    brandSafety: "100% Brand Identity Compliance (Carrot Orange #F26B1C & Obsidian #161616)",
    visualQuality: "Zero-Gravity Floating Cosmetics & Sandwich Depth Stacking"
  }
};
