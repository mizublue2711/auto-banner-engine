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
  theme: {
    primaryColor: "#F26B1C",      // ULTA Carrot Orange
    accentColor: "#E2E8F0",       // Liquid Chrome / Silver
    surface: "#121316",          // Obsidian Black Canvas
    textWhite: "#FFFFFF",
    darkText: "#161616"
  },
  hero: {
    titleKey: "cosrx.hero_title",
    subtitleKey: "cosrx.hero_subtitle",
    backdropImage: "./assets/deliverables/cosrx/cosrx_master_1200x1200.png",
    enableSnowEffect: false,
    hotspots: [
      {
        id: "pin-product-burst",
        coords: { x: 52, y: 58 },
        titleKey: "cosrx.hotspot_stage_title",
        descKey: "cosrx.hotspot_stage_desc"
      },
      {
        id: "pin-headline-chrome",
        coords: { x: 50, y: 22 },
        titleKey: "cosrx.hotspot_headline_title",
        descKey: "cosrx.hotspot_headline_desc"
      },
      {
        id: "pin-conversion-dock",
        coords: { x: 50, y: 88 },
        titleKey: "cosrx.hotspot_cta_title",
        descKey: "cosrx.hotspot_cta_desc"
      }
    ]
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
  telemetry: {
    totalPlacements: 4,
    psdIncluded: true,
    fontSpec: "3D Liquid Chrome Display & High-Legibility Sans",
    brandSafety: "100% Brand Identity Compliance (Carrot Orange #F26B1C & Obsidian #161616)",
    visualQuality: "Zero-Gravity Floating Cosmetics & Sandwich Depth Stacking"
  }
};
