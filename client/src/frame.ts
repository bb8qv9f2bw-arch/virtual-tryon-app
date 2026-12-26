// Measure a silhouette at analysis resolution. Ignore isolated marks and
// use row percentiles so one floor shadow cannot shift the rotation axis.
export function subjectBounds(data: Uint8ClampedArray, w: number, h: number, bg: number[]) {
  const rows: number[] = [], left: number[] = [], right: number[] = [];
  for (let y = 0; y < h; y++) {
    let lo = w, hi = -1, count = 0;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (Math.max(
        Math.abs(data[i]! - bg[0]!), Math.abs(data[i+1]! - bg[1]!),
        Math.abs(data[i+2]! - bg[2]!),
      ) <= 30) continue;
      lo = Math.min(lo, x);
      hi = x;
      count++;
    }
    if (count < Math.max(3, w * 0.025) || hi < w * 0.23 || lo > w * 0.77 || hi - lo > w * 0.85) continue;
    rows.push(y);
    left.push(lo);
    right.push(hi);
  }
  if (rows.length < h * 0.32) return null;
  const trim = Math.floor(rows.length * 0.01);
  const y0 = rows[trim]! - trim, y1 = rows[rows.length - trim - 1]! + trim + 1;
  if (y1 - y0 < h * 0.55 || y1 - y0 > h * 1.01) return null;
  left.sort((a,b)=>a-b);
  right.sort((a,b)=>a-b);
  const x0 = left[Math.floor(left.length * 0.08)]!;
  const x1 = right[Math.floor(right.length * 0.92)]! + 1;
  if (Math.abs((x0+x1)/2 - w/2) > w * 0.2) return null;
  return { x0, x1, y0, y1 };
}

// Only replace background-like pixels reachable from the canvas boundary.
// The mask is computed at quarter resolution to limit memory on phones.
export function exteriorMask(pixels: Uint8ClampedArray, w: number, h: number,
  top: number[], bottom: number[]) {
  const stride = 4, width = Math.ceil(w / stride), height = Math.ceil(h / stride);
  const mask = new Uint8Array(width * height);
  const queue = new Int32Array(mask.length);
  let end = 0;
  function visit(index: number) {
    if (mask[index]) return;
    mask[index] = 1;
    const x = (index % width) * stride, y = Math.floor(index / width) * stride;
    const i = (y * w + x) * 4;
    let distance = 0;
    for (let c = 0; c < 3; c++) {
      const expected = top[c]! + (bottom[c]! - top[c]!) * y / h;
      distance += (pixels[i+c]! - expected) ** 2;
    }
    if (distance >= 38 ** 2) return;
    mask[index] = 2;
    queue[end++] = index;
  }
  for (let x=0; x<width; x++) { visit(x); visit(mask.length-width+x); }
  for (let y=0; y<height; y++) { visit(y*width); visit((y+1)*width-1); }
  for (let i=0; i<end; i++) {
    const p = queue[i]!;
    if (p % width) visit(p-1);
    if (p % width < width-1) visit(p+1);
    if (p >= width) visit(p-width);
    if (p+width < mask.length) visit(p+width);
  }
  return (x: number,y: number) => mask[Math.floor(y/stride)*width+Math.floor(x/stride)] === 2;
}
