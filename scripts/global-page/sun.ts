// Where it is daytime, from the clock alone. Accurate to about a degree, which
// is finer than the map draws.
export function project(lat: number, lng: number): [number, number] {
  const l = (lng * Math.PI) / 180, p = (lat * Math.PI) / 180, k = (1000 / (2 * Math.PI)) * 1.132, p2 = p * p, p4 = p2 * p2;
  const x = l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)));
  const y = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
  return [500 + k * x, 250 - k * y];
}
export function sunPosition(now: Date) {
  const day = (now.getTime() - Date.UTC(now.getUTCFullYear(), 0, 1)) / 86400000;
  const g = (2 * Math.PI * day) / 365.25;
  const declination = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g);
  const equation = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const minutes = now.getUTCHours() * 60 + now.getUTCMinutes() + equation;
  return { lat: (declination * 180) / Math.PI, lng: 180 - minutes / 4 };
}
export function isDay(lat: number, lng: number, now: Date) {
  const s = sunPosition(now), r = Math.PI / 180;
  return Math.sin(lat * r) * Math.sin(s.lat * r) + Math.cos(lat * r) * Math.cos(s.lat * r) * Math.cos((lng - s.lng) * r) > 0;
}
