import type { TextObject } from '../../lib/studio/designDocument';
import { fontStack, nearestWeight } from '../../lib/design/typefaces';
import { depthCss, effectsCss, readOutline, textShadowCss, textStrokeCss } from '../../lib/studio/appearance';
import { gradientLine, parsePaint, type Paint } from '../../lib/studio/paint';

const paintOf = (css: string | undefined): Exclude<Paint, { kind: 'solid' }> | null => {
  const p = parsePaint(css);
  return p && p.kind !== 'solid' ? p : null;
};

/** How a text object's words look. Shared by the drawing and by typing on the canvas. */
export function textCss(t: TextObject): React.CSSProperties {
  return {
    color: t.colour ?? '#111827',
    fontSize: `${(t.size ?? 0.05) * 100}cqw`,
    /*
     * The weight the chosen face really ships. Asking for one it does not have
     * gets a synthesised fake: smeared on screen, and different again once
     * html-to-image rasterises it.
     */
    fontWeight: nearestWeight(t.font, t.weight ?? 600),
    letterSpacing: t.tracking ? `${t.tracking}em` : undefined,
    lineHeight: t.lineHeight ?? 1.1,
    textAlign: t.justify ? 'justify' : t.align ?? 'left',
    textTransform: t.upper ? 'uppercase' : undefined,
    fontStyle: t.italic ? 'italic' : undefined,
    textDecoration: [t.underline && 'underline', t.strike && 'line-through'].filter(Boolean).join(' ') || undefined,
    fontFamily: fontStack(t.font),
    /* Line breaks the user typed are line breaks; long lines still wrap. */
    whiteSpace: 'pre-wrap',
  };
}

export function TextView({ t }: { t: TextObject }) {
  const gradient = paintOf(t.gradient);
  const h = t.highlight;
  if (!gradient && !h) return <>{t.text}</>;
  return (
    <span
      style={{
        ...(h ? { background: h.colour, padding: `${h.pad}em ${h.pad * 1.6}em`, borderRadius: `${h.radius}em`, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' } : {}),
        ...(gradient && !h ? { backgroundImage: t.gradient, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', WebkitTextFillColor: 'transparent' } : {}),
      } as React.CSSProperties}
    >
      {t.text}
    </span>
  );
}

export const textEffects = (t: TextObject): React.CSSProperties => ({
  /* A text shadow shows through letters filled with a gradient, so those get a filter. */
  ...(paintOf(t.gradient)
    ? { filter: effectsCss(t) }
    : { textShadow: [depthCss(t.depth), textShadowCss(t.shadow), ...(Array.isArray(t.shadows) ? t.shadows.slice(0, 8).map(textShadowCss) : [])].filter(Boolean).join(', ') || undefined, filter: effectsCss({ blur: t.blur }) }),
  /* Hollow letters: painting an empty fill last would lay its shadow over the outline. */
  ...textStrokeCss(t.outline, t.colour === 'transparent'),
});

export const isCurved = (t: TextObject) => !!t.ring || (!!t.curve && Math.abs(t.curve) >= 1);

/**
 * Words along an arc: real letters on an SVG path, so they stay sharp, stay
 * editable and export like any other text. One line, whatever was typed.
 */
export function CurvedText({ t, id, aspect, pageWidth, style }: { t: TextObject; id: string; aspect: number; pageWidth: number; style: React.CSSProperties }) {
  /* The page's own pixels: a face with optical sizes is drawn for the size it is really set in. */
  const W = Math.max(1, t.w * pageWidth);
  const R = W / 2;
  const H = (W * t.h * aspect) / t.w;
  const size = ((t.size ?? 0.05) / t.w) * W;
  const bend = Math.max(-100, Math.min(100, t.curve ?? 0));
  const turn = (Math.abs(bend) / 100) * Math.PI;
  const r = W / 2 / Math.sin(turn / 2);
  const rise = r * (1 - Math.cos(turn / 2));
  const y = H / 2 + size * 0.35 + (bend > 0 ? rise / 2 : -rise / 2);
  /* Round a circle: the line starts opposite the middle of the words, so they never run off its end. */
  const around = t.ring === 'inside' ? `M${R} ${H / 2 - R}A${R} ${R} 0 0 0 ${R} ${H / 2 + R}A${R} ${R} 0 0 0 ${R} ${H / 2 - R}` : `M${R} ${H / 2 + R}A${R} ${R} 0 0 1 ${R} ${H / 2 - R}A${R} ${R} 0 0 1 ${R} ${H / 2 + R}`;
  const gradient = paintOf(t.gradient);
  const line = gradient?.kind === 'linear' ? gradientLine(gradient.angle) : null;
  const outline = readOutline(t.outline);
  const stops = gradient?.stops.map((s, i) => <stop key={i} offset={s.at} stopColor={s.colour} />);
  const words = t.text.replace(/\s*\n\s*/g, ' ');
  const css = textCss(t);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ ...style, display: 'block', overflow: 'visible', filter: effectsCss(t) }} role="img" aria-label={words} data-object-id={t.id}>
      <defs>
        <path id={`${id}-arc`} d={t.ring ? around : `M0 ${y}A${r} ${r} 0 0 ${bend > 0 ? 1 : 0} ${W} ${y}`} />
        {line && <linearGradient id={`${id}-ink`} {...line}>{stops}</linearGradient>}
        {gradient?.kind === 'radial' && <radialGradient id={`${id}-ink`}>{stops}</radialGradient>}
      </defs>
      <text
        textAnchor="middle" fontSize={size} fill={gradient ? `url(#${id}-ink)` : css.color}
        stroke={outline?.colour} strokeWidth={outline ? (outline.width / t.w) * W : undefined} paintOrder="stroke"
        style={{ fontFamily: css.fontFamily, fontWeight: css.fontWeight, fontStyle: css.fontStyle, letterSpacing: css.letterSpacing, textDecoration: css.textDecoration }}
      >
        <textPath href={`#${id}-arc`} startOffset="50%">{t.upper ? words.toUpperCase() : words}</textPath>
      </text>
    </svg>
  );
}
