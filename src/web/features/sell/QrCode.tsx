import QRCodeStyling, { type Options } from "qr-code-styling";
import { useEffect, useRef } from "react";

// Rounded modules with round finder eyes, ink on white, the token's logo in the middle. Error
// correction is "Q" (25%): enough to read past the logo (under 6% of the area) without making
// the long Solana Pay URL as dense as "H" would.
const STYLE: Options = {
  type: "svg",
  width: 320,
  height: 320,
  margin: 8,
  qrOptions: { errorCorrectionLevel: "Q" },
  dotsOptions: { type: "rounded", color: "#0b0b0b", roundSize: true },
  cornersSquareOptions: { type: "extra-rounded", color: "#0b0b0b" },
  cornersDotOptions: { type: "dot", color: "#0b0b0b" },
  backgroundOptions: { color: "#ffffff" },
  imageOptions: { hideBackgroundDots: true, imageSize: 0.24, margin: 4 },
};

/**
 * A Solana Pay QR (qr-code-styling, SVG): crisp at any size, it fills its box. `image` is a
 * same-origin logo (the token being asked for) drawn in the middle on a cleared patch.
 */
export function QrCode({ value, label, image }: { value: string; label: string; image?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const qr = useRef<QRCodeStyling | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const options: Options = { ...STYLE, data: value, ...(image ? { image } : {}) };
    if (qr.current) qr.current.update(options);
    else {
      qr.current = new QRCodeStyling(options);
      qr.current.append(el);
    }
  }, [value, image]);

  return (
    <div
      ref={box}
      role="img"
      aria-label={label}
      className="size-full overflow-hidden rounded-lg bg-white [&>svg]:size-full"
    />
  );
}
