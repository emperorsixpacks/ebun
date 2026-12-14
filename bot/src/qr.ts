import QRCode from "qrcode";

/** A QR code as a PNG: dark ink on white, with a quiet border, large enough to scan from another phone's screen. */
export const qrPng = (text: string): Promise<Buffer> =>
  QRCode.toBuffer(text, { type: "png", width: 720, margin: 3, errorCorrectionLevel: "M", color: { dark: "#0F2A22", light: "#FFFFFF" } });
