import qrcode from "qrcode-generator";

/**
 * The module matrix of a QR code for `text` (true = dark), smallest version that fits. The
 * landing draws QRs from it for the site's own address only, never for a payment request.
 */
export function qrMatrix(text: string, level: "L" | "M" | "Q" | "H" = "M"): boolean[][] {
  const qr = qrcode(0, level);
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}
