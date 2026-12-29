import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const MAX_REMOTE_BYTES = 8 * 1024 * 1024;
const REMOTE_TIMEOUT_MS = 4000;
const CARD_FRAME_BG = { r: 239, g: 236, b: 229, alpha: 1 };

export async function loadImageAsPngDataUri(
  thumbnailPathOrUrl: string | undefined,
  maxWidth = 440,
  maxHeight = 510
): Promise<string | null> {
  const source = (thumbnailPathOrUrl || "").trim();
  if (!source) {
    return null;
  }

  try {
    let inputBuffer: Buffer;

    if (source.startsWith("http://") || source.startsWith("https://")) {
      const response = await fetch(source, {
        signal: AbortSignal.timeout(REMOTE_TIMEOUT_MS),
      });
      if (!response.ok) {
        return null;
      }
      const arrayBuffer = await response.arrayBuffer();
      if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_REMOTE_BYTES) {
        return null;
      }
      inputBuffer = Buffer.from(arrayBuffer);
    } else {
      const publicDir = path.resolve(process.cwd(), "public");
      const relative = source.replace(/^[/\\]+/, "");
      const resolved = path.resolve(publicDir, relative);
      if (
        resolved === publicDir ||
        !resolved.startsWith(publicDir + path.sep)
      ) {
        return null;
      }
      inputBuffer = await readFile(resolved);
    }

    const pngBuffer = await sharp(inputBuffer)
      .resize(maxWidth, maxHeight, {
        fit: "contain",
        background: CARD_FRAME_BG,
      })
      .png({ compressionLevel: 8 })
      .toBuffer();

    return `data:image/png;base64,${pngBuffer.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function loadBrandLogoPngDataUri(): Promise<string | null> {
  return loadImageAsPngDataUri("/images/logoDevs.png", 96, 96);
}
