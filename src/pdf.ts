// Writes a simple A4 PDF on the phone: text, lines and boxes in the standard Helvetica font. Nothing is sent anywhere.

const R = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const B = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
// Curly quotes, dashes and the like, in the PDF's own numbering. Anything else it can't draw, such as emoji, is left out.
const SPECIAL: Record<string, number> = { '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '…': 133, '€': 128, '™': 153 };
const codes = (s: string) => [...s.normalize('NFC')].map((c) => SPECIAL[c] ?? c.codePointAt(0)!).filter((n) => (n >= 32 && n <= 126) || (n >= 128 && n <= 255));

export const widthOf = (s: string, size: number, bold = false) => codes(s).reduce((w, c) => w + ((bold ? B : R)[c - 32] ?? 556), 0) * (size / 1000);

/** Breaks text into lines that fit. A single word that's too long is split. */
export function wrap(text: string, width: number, size: number, bold = false): string[] {
  const out: string[] = [];
  for (const part of text.split(/\r?\n/)) {
    let line = '';
    for (let word of part.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (widthOf(next, size, bold) <= width) { line = next; continue; }
      if (line) out.push(line);
      while (widthOf(word, size, bold) > width) { let n = word.length - 1; while (n > 1 && widthOf(word.slice(0, n), size, bold) > width) n--; out.push(word.slice(0, n)); word = word.slice(n); }
      line = word;
    }
    out.push(line);
  }
  return out;
}

export const PAGE = { w: 595, h: 842 };
type Colour = [number, number, number];
export class Pdf {
  private pages: string[][] = [[]];
  private put(s: string) { this.pages.at(-1)!.push(s); }
  get count() { return this.pages.length; }
  page() { this.pages.push([]); }
  /** y is measured from the top of the page, to the bottom of the letters. */
  text(s: string, x: number, y: number, size: number, o: { bold?: boolean; colour?: Colour; right?: boolean; page?: number } = {}) {
    const hex = codes(s).map((c) => c.toString(16).padStart(2, '0')).join(''), left = o.right ? x - widthOf(s, size, o.bold) : x;
    const cmd = `BT /${o.bold ? 'B' : 'R'} ${size} Tf ${(o.colour ?? [0.18, 0.16, 0.24]).join(' ')} rg ${left.toFixed(2)} ${(PAGE.h - y).toFixed(2)} Td <${hex}> Tj ET`;
    (o.page === undefined ? this.pages.at(-1)! : this.pages[o.page]!).push(cmd);
  }
  box(x: number, y: number, w: number, h: number, c: Colour) { this.put(`${c.join(' ')} rg ${x.toFixed(2)} ${(PAGE.h - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`); }
  bytes(title: string): Uint8Array<ArrayBuffer> {
    const n = this.pages.length, esc = `<${codes(title).map((c) => c.toString(16).padStart(2, '0')).join('')}>`;
    const obj = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Count ${n} /Kids [${this.pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      `<< /Title ${esc} /Producer (MedLog) >>`,
      ...this.pages.flatMap((p, i) => { const s = p.join('\n'); return [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.w} ${PAGE.h}] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`, `<< /Length ${s.length} >>\nstream\n${s}\nendstream`]; }),
    ];
    let out = '%PDF-1.4\n'; const at: number[] = [];
    obj.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const x = out.length;
    out += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${x}\n%%EOF`;
    return Uint8Array.from(out, (c) => c.charCodeAt(0));
  }
}
