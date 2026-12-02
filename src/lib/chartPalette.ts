const chartPalette = ["#397e74", "#a36148", "#6a72a3", "#93763e", "#657b4f", "#9d607d"];

export function chartColor(index: number) {
  return chartPalette[index % chartPalette.length];
}

export function chartColorRepeats(index: number) {
  return index >= chartPalette.length;
}

export function chartBackground(index: number) {
  const color = chartColor(index);
  return chartColorRepeats(index)
    ? `repeating-linear-gradient(45deg, ${color} 0 4px, var(--surface) 4px 6px)`
    : color;
}
