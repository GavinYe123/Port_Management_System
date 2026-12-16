/* frontend/src/lib/wave.ts */
/** 生成一条首尾相接的波浪路径：每个半周期都回到基线，水平方向可以无缝循环。 */
export function wavePath(
  width: number,
  height: number,
  periods: number,
  baseline: number,
  amplitude: number,
): string {
  const step = width / (periods * 2);
  let d = `M 0 ${baseline}`;
  for (let i = 0; i < periods * 2; i += 1) {
    const x0 = i * step;
    const direction = i % 2 === 0 ? -1 : 1;
    const y = baseline + direction * amplitude;
    d += ` C ${x0 + step * 0.35} ${y}, ${x0 + step * 0.65} ${y}, ${x0 + step} ${baseline}`;
  }
  return `${d} L ${width} ${height} L 0 ${height} Z`;
}
