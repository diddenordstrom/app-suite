/**
 * Fartlek Wrapped's share card as a picture (docs/decisions/fartlek-wrapped.md): the same card the page shows, drawn
 * on a canvas at 1080×1350 (4:5, what feeds and stories take) so it can go to the share sheet as a file. Colours are
 * read from the design tokens as the page resolves them, so the picture matches what the runner sees.
 */
export interface ShareStat { value: string; label: string; color: string }

/** A token's colour as `rgb(...)`, resolved inside `host` (Wrapped draws in the dark scheme). */
export function tokenColor(host: Element, token: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(${token})`;
  host.appendChild(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return c;
}

/** Splits `text` into lines no wider than `max` with the context's current font. */
function lines(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > max) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}

export function drawShareImage(o: {
  host: Element; title: string; year: number; name: string; stats: ShareStat[];
}): Promise<Blob | null> {
  const W = 1080, H = 1350, pad = 72, inner = 84;
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  const color = (token: string) => tokenColor(o.host, token);
  const font = getComputedStyle(o.host).fontFamily || "system-ui, sans-serif";

  ctx.fillStyle = color("--background");
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = color("--wrapped-plum");
  ctx.beginPath();
  ctx.roundRect(pad, pad, W - 2 * pad, H - 2 * pad, 64);
  ctx.fill();

  const left = pad + inner, right = W - pad - inner;
  let y = pad + inner + 40;
  ctx.textBaseline = "alphabetic";
  ctx.font = `700 40px ${font}`;
  ctx.fillStyle = color("--foreground");
  ctx.textAlign = "left";
  ctx.fillText(o.title, left, y);
  ctx.fillStyle = color("--signature");
  ctx.textAlign = "right";
  ctx.fillText(String(o.year), right, y);

  ctx.textAlign = "left";
  ctx.fillStyle = color("--foreground");
  ctx.font = `800 96px ${font}`;
  y += 70;
  for (const l of lines(ctx, o.name, right - left)) { y += 104; ctx.fillText(l, left, y); }

  // Two columns of big numbers with their labels, from the bottom of the card upwards.
  const col = (right - left) / 2;
  const rows = Math.ceil(o.stats.length / 2), rowH = 230;
  const top = H - pad - inner - rows * rowH + 40;
  o.stats.forEach((s, i) => {
    const x = left + (i % 2) * col, base = top + Math.floor(i / 2) * rowH + 130;
    ctx.fillStyle = s.color;
    // A long number ("456,2", "19/19") shrinks to stay in its column.
    let size = 140;
    do { ctx.font = `800 ${size}px ${font}`; size -= 6; } while (ctx.measureText(s.value).width > col - 28 && size > 60);
    ctx.fillText(s.value, x, base);
    ctx.fillStyle = color("--muted-foreground");
    size = 40;
    do { ctx.font = `500 ${size}px ${font}`; size -= 2; } while (ctx.measureText(s.label).width > col - 20 && size > 26);
    ctx.fillText(s.label, x, base + 60);
  });

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
