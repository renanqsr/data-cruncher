export type SourceEncoding = "utf-8" | "utf-8-bom" | "utf-16le" | "utf-16be" | "windows-1252";

export interface DecodedText {
  text: string;
  encoding: SourceEncoding;
  /** Delimitador declarado pelo Excel numa primeira linha "sep=;" (removida do texto). */
  declaredDelimiter?: string;
  /** Texto parece ter sido salvo duas vezes com codificações diferentes ("SÃ£o Paulo"). */
  possibleMojibake: boolean;
}

/** Bytes nulos frequentes em posições alternadas indicam UTF-16 sem BOM. */
function looksUtf16(bytes: Uint8Array): "utf-16le" | "utf-16be" | null {
  const sample = Math.min(bytes.length, 4096);
  if (sample < 4) return null;
  let evenZeros = 0;
  let oddZeros = 0;
  for (let i = 0; i < sample; i++) {
    if (bytes[i] !== 0) continue;
    if (i % 2 === 0) evenZeros++;
    else oddZeros++;
  }
  const half = sample / 2;
  if (oddZeros > half * 0.3 && evenZeros < half * 0.05) return "utf-16le";
  if (evenZeros > half * 0.3 && oddZeros < half * 0.05) return "utf-16be";
  return null;
}

const MOJIBAKE = /Ã[£§©¡³ºª­µ‰¢]|Â[ºª°]/g;

/**
 * Decodifica o arquivo como o Excel/sistemas brasileiros salvam: BOM → UTF-16 → UTF-8 estrito
 * → Windows-1252. Nunca falha: Windows-1252 aceita qualquer byte.
 */
export function decodeBytes(bytes: Uint8Array): DecodedText {
  let encoding: SourceEncoding;
  let text: string;

  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    encoding = "utf-8-bom";
    text = new TextDecoder("utf-8").decode(bytes.subarray(3));
  } else if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    encoding = "utf-16le";
    text = new TextDecoder("utf-16le").decode(bytes.subarray(2));
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    encoding = "utf-16be";
    text = new TextDecoder("utf-16be").decode(bytes.subarray(2));
  } else {
    const utf16 = looksUtf16(bytes);
    if (utf16) {
      encoding = utf16;
      text = new TextDecoder(utf16).decode(bytes);
    } else {
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        encoding = "utf-8";
      } catch {
        text = new TextDecoder("windows-1252").decode(bytes);
        encoding = "windows-1252";
      }
    }
  }

  let declaredDelimiter: string | undefined;
  const sep = /^sep=(.)\r?\n/i.exec(text);
  if (sep) {
    declaredDelimiter = sep[1];
    text = text.slice(sep[0].length);
  }

  const sample = text.slice(0, 200_000);
  const mojibakeHits = sample.match(MOJIBAKE)?.length ?? 0;
  return { text, encoding, declaredDelimiter, possibleMojibake: mojibakeHits >= 3 };
}

/** SHA-256 em hexadecimal (navegador e Node 20+ têm crypto.subtle). */
export async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
