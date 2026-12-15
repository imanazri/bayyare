import { describe, expect, it } from "vitest";
import { PRODUCT_IMAGE, productImageMime } from "./product-image";

const b64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes));
const pad = (bytes: number[]) => [...bytes, ...Array(16).fill(0)];
const JPEG = pad([0xff, 0xd8, 0xff, 0xe0]);
const PNG = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = pad([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);

describe("productImageMime", () => {
  it("accepts webp, jpeg and png whose bytes match", () => {
    expect(productImageMime(`data:image/webp;base64,${b64(WEBP)}`)).toBe("image/webp");
    expect(productImageMime(`data:image/jpeg;base64,${b64(JPEG)}`)).toBe("image/jpeg");
    expect(productImageMime(`data:image/png;base64,${b64(PNG)}`)).toBe("image/png");
  });

  it("rejects a type that doesn't match the bytes", () => {
    expect(productImageMime(`data:image/png;base64,${b64(JPEG)}`)).toBeNull();
    expect(productImageMime(`data:image/webp;base64,${b64(PNG)}`)).toBeNull();
  });

  it("rejects svg, other types and malformed strings", () => {
    const svg = btoa('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(productImageMime(`data:image/svg+xml;base64,${svg}`)).toBeNull();
    expect(productImageMime(`data:image/gif;base64,${b64(JPEG)}`)).toBeNull();
    expect(productImageMime(`data:image/jpeg,${b64(JPEG)}`)).toBeNull();
    expect(productImageMime(`data:image/jpeg;base64,${b64(JPEG)}"onerror="x`)).toBeNull();
    expect(productImageMime("https://example.com/a.jpg")).toBeNull();
    expect(productImageMime(`data:image/jpeg;base64,${b64(JPEG).slice(0, -1)}`)).toBeNull();
  });

  it("rejects anything over the size cap", () => {
    const big = `data:image/jpeg;base64,${b64(JPEG)}${"A".repeat(PRODUCT_IMAGE.maxChars)}`;
    expect(productImageMime(big)).toBeNull();
  });
});
