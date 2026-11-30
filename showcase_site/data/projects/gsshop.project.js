/**
 * GS SHOP (GS Retail) — Winter Live Flash Deals Campaign Configuration
 * URL Hash: #gsshop
 */
export const gsshopProject = {
  id: "gsshop",
  hash: "#gsshop",
  brandName: "GS SHOP (GS Retail)",
  campaignTitle: "모바일라이브 겨울 혜택 (Winter Live Flash Deals)",
  category: "Mobile Live Commerce",
  headerTelemetry: {
    tickerKey: "gsshop.ticker_announcement",
    pills: [
      { id: "pill-a", key: "gsshop.pill_workflow_a" },
      { id: "pill-b", key: "gsshop.pill_workflow_b" },
      { id: "pill-qa", key: "gsshop.pill_qa_status" }
    ]
  },
  theme: {
    primaryColor: "#0F78FF",      // Azure Blue
    accentColor: "#ED0777",       // Electric Rose (LIVE Badge)
    surface: "#0A111E",          // Deep Midnight Navy
    textWhite: "#FFFFFF",
    darkText: "#191923",
    paletteSwatches: [
      { name: "Azure Blue", hex: "#0F78FF" },
      { name: "Electric Rose", hex: "#ED0777" },
      { name: "Midnight Navy", hex: "#0A111E" },
      { name: "Snow White", hex: "#FFFFFF" }
    ]
  },
  hero: {
    eyebrowKey: "gsshop.hero_eyebrow",
    titleKey: "gsshop.hero_title",
    subtitleKey: "gsshop.hero_subtitle",
    backdropImage: "./assets/deliverables/gsshop/gsshop_master_1080x1080.png",
    enableSnowEffect: true,
    enableThreeJs: false,
    hotspots: [
      {
        id: "pin-stage",
        index: "01",
        coords: { x: 50, y: 56 },
        titleKey: "gsshop.hotspot_stage_title",
        descKey: "gsshop.hotspot_stage_desc",
        cutoutImage: "./assets/cutouts/gsshop/01_9_christmas_items_azure_blue.jpg"
      },
      {
        id: "pin-live-badge",
        index: "02",
        coords: { x: 22, y: 18 },
        titleKey: "gsshop.hotspot_live_title",
        descKey: "gsshop.hotspot_live_desc",
        cutoutImage: "./assets/cutouts/gsshop/02_multi-layered-winter-giftbox-burst.png"
      },
      {
        id: "pin-cta",
        index: "03",
        coords: { x: 50, y: 88 },
        titleKey: "gsshop.hotspot_cta_title",
        descKey: "gsshop.hotspot_cta_desc",
        cutoutImage: "./assets/cutouts/gsshop/03_3D-logo-CTA.png"
      }
    ]
  },
  workflowBKeepsake: {
    sectionTitleKey: "gsshop.workflow_b_title",
    sectionDescKey: "gsshop.workflow_b_desc",
    sourceFileBadge: "FILE GỐC: GSSHOP_WINTER_MASTER_1080x1080.PSD",
    featureBullets: [
      "gsshop.bullet_layout",
      "gsshop.bullet_product_integrity",
      "gsshop.bullet_brand_safety",
      "gsshop.bullet_psd_deliverables"
    ],
    folderCover: {
      badge: "GS SHOP // 4 PLACEMENTS",
      titleKey: "gsshop.folder_cover_title",
      ctaKey: "gsshop.folder_cover_cta"
    }
  },
  placements: [
    {
      id: "gsshop_master_1080x1080",
      label: "Meta DA Square 1:1 (Master)",
      width: 1080,
      height: 1080,
      aspectRatio: "1/1",
      staticUrl: "./assets/deliverables/gsshop/gsshop_master_1080x1080.png",
      psdUrl: "./assets/deliverables/gsshop/gsshop_master_1080x1080.psd"
    },
    {
      id: "gsshop_1200x600",
      label: "Display Banner (2:1)",
      width: 1200,
      height: 600,
      aspectRatio: "2/1",
      staticUrl: "./assets/deliverables/gsshop/gsshop_1200x600.png"
    },
    {
      id: "gsshop_300x250",
      label: "IAB Medium Rectangle",
      width: 300,
      height: 250,
      aspectRatio: "6/5",
      staticUrl: "./assets/deliverables/gsshop/gsshop_300x250.png"
    },
    {
      id: "gsshop_800x1500",
      label: "Vertical Half-Page",
      width: 800,
      height: 1500,
      aspectRatio: "8/15",
      staticUrl: "./assets/deliverables/gsshop/gsshop_800x1500.png"
    }
  ],
  downloads: {
    packageZipUrl: "https://pub-b61e4ba5294d47b594f0d427db0aa7b5.r2.dev/TASK_GSSHOP.zip",
    packageZipName: "TASK_GSSHOP.zip",
    packageSize: "Full Layered PSDs & High-Res PNGs",
    masterPsdUrl: "https://pub-b61e4ba5294d47b594f0d427db0aa7b5.r2.dev/TASK_GSSHOP.zip"
  },
  telemetry: {
    totalPlacements: 4,
    psdIncluded: true,
    fontSpec: "Pretendard Official Typeface",
    brandSafety: "100% Brand Book Compliance (Azure Blue #0F78FF)",
    visualQuality: "Christmas Seasonal Live Giftbox Atmosphere"
  }
};
