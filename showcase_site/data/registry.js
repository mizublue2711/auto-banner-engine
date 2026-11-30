import { gsshopProject } from './projects/gsshop.project.js';
import { cosrxProject } from './projects/cosrx.project.js';

/**
 * Single Source of Truth for all Showcase Projects
 */

export const PROJECTS_REGISTRY = {
  gsshop: gsshopProject,
  cosrx: cosrxProject,
  xexymix: {
    id: "xexymix",
    hash: "#xexymix",
    brandName: "XEXYMIX Black Label",
    campaignTitle: "360N Leggings 11-Size Suite",
    category: "Athleisure E-commerce",
    theme: {
      primaryColor: "#5322FF",
      accentColor: "#EDFF57",
      surface: "#0A0A0F"
    },
    hero: {
      titleKey: "hero.title",
      subtitleKey: "hero.subtitle",
      backdropImage: "./assets/deliverables/task1_11sizes/01_meta_story_1440x2560.jpg",
      enableSnowEffect: false
    }
  },
  meritz: {
    id: "meritz",
    hash: "#meritz",
    brandName: "Meritz Partners",
    campaignTitle: "Zero-Gravity Dual Core",
    category: "Fintech & Insurance Recruiter",
    theme: {
      primaryColor: "#5322FF",
      accentColor: "#EF3B24",
      surface: "#0A0A0F"
    },
    hero: {
      titleKey: "hero.meritz_title",
      subtitleKey: "hero.meritz_subtitle",
      backdropImage: "./assets/brands/meritz/hero_opt2_backdrop.png",
      enableSnowEffect: false
    }
  }
};

export const DEFAULT_PROJECT_ID = 'cosrx';

export function getProjectByHash(hash) {
  const cleanId = (hash || '').replace(/^#/, '').toLowerCase();
  return PROJECTS_REGISTRY[cleanId] || PROJECTS_REGISTRY[DEFAULT_PROJECT_ID];
}
