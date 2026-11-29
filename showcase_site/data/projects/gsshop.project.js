export const gsshopProject = {
  id: "gsshop",
  hash: "#gsshop",
  brandName: "GS SHOP (GS Retail)",
  campaignTitle: "모바일라이브 겨울 혜택",
  category: "Mobile Live Commerce",
  theme: {
    primaryColor: "#0F78FF",
    accentColor: "#ED0777",
    surface: "#0A111E",
    textWhite: "#FFFFFF",
    darkText: "#191923"
  },
  hero: {
    titleKey: "gsshop.hero_title",
    subtitleKey: "gsshop.hero_subtitle",
    backdropImage: "./assets/deliverables/gsshop/gsshop_master_1080x1080.png",
    enableSnowEffect: true,
    hotspots: [
      {
        id: "pin-giftbox",
        coords: { x: 50, y: 56 },
        titleKey: "gsshop.hotspot_stage_title",
        descKey: "gsshop.hotspot_stage_desc"
      },
      {
        id: "pin-live-badge",
        coords: { x: 22, y: 18 },
        titleKey: "gsshop.hotspot_live_title",
        descKey: "gsshop.hotspot_live_desc"
      },
      {
        id: "pin-cta-btn",
        coords: { x: 50, y: 88 },
        titleKey: "gsshop.hotspot_cta_title",
        descKey: "gsshop.hotspot_cta_desc"
      }
    ]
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
  telemetry: {
    totalPlacements: 4,
    psdIncluded: true,
    fontSpec: "Pretendard Official Typeface",
    brandSafety: "100% Brand Book Compliance (Azure Blue #0F78FF)",
    visualQuality: "Christmas Seasonal Live Giftbox Atmosphere"
  }
};
