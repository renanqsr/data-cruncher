import { describe, expect, it } from "vitest";
import { decodeBytes, sha256Hex } from "@/core/ingest/decode";

const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);
const utf8 = (s: string) => new TextEncoder().encode(s);
const utf16le = (s: string, bom = true) => {
  const out = new Uint8Array((bom ? 2 : 0) + s.length * 2);
  if (bom) out.set([0xff, 0xfe]);
  for (let i = 0; i < s.length; i++) {
    out[(bom ? 2 : 0) + i * 2] = s.charCodeAt(i) & 0xff;
    out[(bom ? 2 : 0) + i * 2 + 1] = s.charCodeAt(i) >> 8;
  }
  return out;
};

describe("decodeBytes", () => {
  it("BUG-01: CSV do Excel pt-BR em Windows-1252 é lido com acentos corretos", () => {
    const r = decodeBytes(latin1("regiao;valor\r\nSão Paulo;10\r\nGoiânia;não\r\n"));
    expect(r.encoding).toBe("windows-1252");
    expect(r.text).toContain("São Paulo");
    expect(r.text).toContain("Goiânia");
  });

  it("UTF-8 com e sem BOM", () => {
    expect(decodeBytes(utf8("a,b\nSão,1")).encoding).toBe("utf-8");
    const bom = decodeBytes(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("a,b\nSão,1")]));
    expect(bom.encoding).toBe("utf-8-bom");
    expect(bom.text.startsWith("a,b")).toBe(true);
  });

  it("UTF-16 do Excel ('Texto Unicode'), com e sem BOM", () => {
    expect(decodeBytes(utf16le("a\tb\nSão\t1")).text).toContain("São");
    const noBom = decodeBytes(utf16le("coluna\tvalor\nSão Paulo\t10\nRio\t20", false));
    expect(noBom.encoding).toBe("utf-16le");
    expect(noBom.text).toContain("São Paulo");
  });

  it("remove a linha sep=; do Excel e guarda o delimitador", () => {
    const r = decodeBytes(utf8("sep=;\r\na;b\r\n1;2\r\n"));
    expect(r.declaredDelimiter).toBe(";");
    expect(r.text.startsWith("a;b")).toBe(true);
  });

  it("detecta texto salvo duas vezes (mojibake)", () => {
    expect(decodeBytes(utf8("cidade\nSÃ£o Paulo\nGoiÃ¢nia\nCaÃ§ador\nMaringÃ¡")).possibleMojibake).toBe(true);
    expect(decodeBytes(utf8("cidade\nSão Paulo")).possibleMojibake).toBe(false);
  });

  it("sha256 em hexadecimal", async () => {
    expect(await sha256Hex(utf8("abc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});
