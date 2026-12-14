// Fartlek Wrapped always draws dark. WebKit resolves `light-dark()` where a custom property is declared (on :root),
// not where it is used, so the page's `color-scheme: dark` alone leaves its text light-mode dark on a light-mode
// device. `.wr-dark` (ui/wrapped-dark.css) re-declares every token with its dark value; this builds that rule from
// the two token files, and darkTokens.test.ts keeps the css file in step.
export function darkTokenRule(sources: string[]): string {
  const lines: string[] = [];
  for (const src of sources) {
    for (const m of src.matchAll(/^\s*(--[a-z0-9-]+):\s*([^;]*light-dark\([^;]*);\s*(?:\/\*.*\*\/)?\s*$/gm)) {
      lines.push(`  ${m[1]}: ${pickDark(m[2])};`);
    }
  }
  return `.wr-dark {\n  color-scheme: dark;\n${lines.join("\n")}\n}\n`;
}

// Replaces each light-dark(a, b) in a value with b, splitting on the top-level comma.
function pickDark(value: string): string {
  let out = "";
  let i = 0;
  while (i < value.length) {
    const at = value.indexOf("light-dark(", i);
    if (at < 0) return out + value.slice(i);
    out += value.slice(i, at);
    let depth = 1;
    let j = at + "light-dark(".length;
    let comma = -1;
    for (; j < value.length && depth > 0; j++) {
      const c = value[j];
      if (c === "(") depth++;
      else if (c === ")") depth--;
      else if (c === "," && depth === 1 && comma < 0) comma = j;
    }
    out += value.slice(comma + 1, j - 1).trim();
    i = j;
  }
  return out;
}
