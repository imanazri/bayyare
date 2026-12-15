import { LandingCoins } from "./LandingCoins";
import { LandingFeatures } from "./LandingFeatures";
import { LandingFooter } from "./LandingFooter";
import { LandingHero } from "./LandingHero";

// Public page for signed-out visitors (AuthGate, loaded as its own chunk): hero, features,
// supported coins, footer. Layout from the Figma wireframe (hakatun, Frame 32), Katagami Text
// only. GSAP and three.js live in this chunk and the tablet scene's, never in the app's.
export function LandingPage() {
  return (
    <div className="bg-white text-ink">
      <LandingHero />
      <LandingFeatures />
      <LandingCoins />
      <LandingFooter />
    </div>
  );
}
