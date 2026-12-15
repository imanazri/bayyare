import { LandingFeatures } from "./LandingFeatures";
import { LandingFooter } from "./LandingFooter";
import { LandingHero } from "./LandingHero";

// Public page for signed-out visitors (AuthRoot, loaded as its own chunk): hero, features (with
// supported coins as their first, full-width card), footer. Layout from the Figma wireframe (hakatun, Frame 32), Katagami Text
// only. GSAP and three.js live in this chunk and the tablet scene's, never in the app's.
export function LandingPage() {
  return (
    <div className="bg-white text-ink">
      <LandingHero />
      <LandingFeatures />
      <LandingFooter />
    </div>
  );
}
