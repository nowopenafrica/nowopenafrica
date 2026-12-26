import { createElement, forwardRef, memo, useId } from 'react';

import type { DesignObject, DesignPage, IconObject, ImageObject, TextObject, VectorObject } from '../../lib/studio/designDocument';
import { sanitiseIconElements } from '../../lib/studio/icons';
import { safeColour } from '../../lib/studio/appearance';
import { inPaintOrder, readDuotone } from '../../lib/studio/designDocument';
import { assetUrl, STUDIO_BUCKET } from '../../lib/studio/designAssets';
import { inherited } from '../../lib/studio/hierarchy';
import { glowAttributes, gradientLine, parsePaint } from '../../lib/studio/paint';
import { readParts, type VectorPart } from '../../lib/studio/vectors';
import { CurvedText, isCurved, textCss, textEffects, TextView } from './textDrawing';
import { clampDim, mediaStyle } from '../../lib/studio/pageBackground';
import { patternZoneBox } from '../../lib/design/patterns';
import { duotoneMatrix } from '../../lib/design/look';
import { supabase } from '../../lib/supabase';
import {
  adjustmentsCss, blendCss, cropCss, cutCss, effectsCss, maskCss, outlineBorderCss, pictureFx, readAdjustments, transformCss,
} from '../../lib/studio/appearance';

/**
 * A design page, drawn. Nothing else.
 *
 * ── WHY THE EDITOR AND THE EXPORT SHARE THIS ─────────────────────────────
 *
 * The export is a rasterised DOM node, so the only way to guarantee that the
 * file matches the screen is for both to be THE SAME COMPONENT. A second
 * renderer written for export is a promise that two pieces of code will stay
 * in step; this is a guarantee that they cannot drift.
 *
 * Editing chrome — selection box, handles, snap guides — is passed in as
 * children by the editor and simply not passed by the exporter, so the
 * downloaded file cannot contain a stray blue handle.
 *
 * ── WHY THIS ELEMENT IS THE CONTAINER ────────────────────────────────────
 *
 * Text sizes are `cqw`: a fraction of the page's own width, so a document
 * holds together as a thumbnail and as an A3 poster. That resolves against
 * the nearest container ancestor — which was a wrapper in the editor, with
 * the right width today purely by coincidence. One day's padding on that
 * wrapper would have rescaled every word on the page, on screen and in every
 * file customers downloaded, with nothing to see in the code that did it.
 * Declaring it here makes `cqw` mean "of this page" by construction.
 */

interface Props {
  page: DesignPage;
  accent: string;
  /** The id currently selected, so the object can mark itself. Export passes none. */
  selectedId?: string | null;
  className?: string;
  /** Editing chrome. Absent in an export. */
  children?: React.ReactNode;
  /**
   * Draw only the objects: no page colour, background picture, pattern or
   * duotone. For the transparent PNG export (a logo or cut-out to place
   * somewhere else).
   */
  transparent?: boolean;
  /** An object being typed into on the canvas; its editor is drawn in its place. */
  hideId?: string | null;
}

const DesignSurface = forwardRef<HTMLDivElement, Props & React.HTMLAttributes<HTMLDivElement>>(
  function DesignSurface({ page: given, accent, selectedId = null, className = '', children, transparent = false, hideId = null, ...rest }, ref) {
    const page: DesignPage = transparent
      ? { ...given, background: 'transparent', backgroundMedia: undefined, pattern: undefined, duotone: undefined }
      : given;
    /*
     * The look's duotone, as TemplateSurface draws it: one inline SVG filter
     * on the background media. Inline rather than a CSS filter function so
     * html-to-image clones it into the same foreignObject as the photo and the
     * exported file is toned too. url(#...) needs a plain id; useId's colons
     * would end the reference early.
     */
    const filterId = `duo-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
    const duotone = page.backgroundMedia?.assetId && page.duotone ? page.duotone : null;
    const mediaFilter = duotone ? `url(#${filterId})` : undefined;
    return (
      <div
        ref={ref}
        className={`relative w-full overflow-hidden ${className}`}
        style={{
          aspectRatio: `${page.width} / ${page.height}`,
          background: page.background ?? '#ffffff',
          containerType: 'inline-size',
          /*
           * Blend modes mix with the PAGE, never with the editor's grey desk
           * or the white of an export wrapper: the page is its own stacking
           * group, so multiply looks the same on screen and in the file.
           */
          isolation: 'isolate',
        }}
        {...rest}
      >
        {/*
          * The background layer, drawn before anything else and unclickable.
          *
          * A video is rendered muted, looping and inline because a background
          * that asks for sound or opens a player is not a background. It also
          * cannot be exported — the editor says so before you try.
          */}
        {duotone && (
          <svg width={0} height={0} aria-hidden="true" style={{ position: 'absolute' }}>
            <filter id={filterId} colorInterpolationFilters="sRGB">
              <feColorMatrix type="matrix" values={duotoneMatrix(duotone[0], duotone[1])} />
            </filter>
          </svg>
        )}
        {page.backgroundMedia?.assetId && (
          page.backgroundMedia.kind === 'video' ? (
            <video
              key={page.backgroundMedia.assetId}
              src={assetUrl(page.backgroundMedia.assetId, publicUrlFor)}
              style={{ ...mediaStyle(page.backgroundMedia), filter: mediaFilter }}
              autoPlay
              muted
              loop
              playsInline
              aria-hidden
            />
          ) : (
            <img
              src={assetUrl(page.backgroundMedia.assetId, publicUrlFor)}
              style={{ ...mediaStyle(page.backgroundMedia), filter: mediaFilter }}
              alt=""
              crossOrigin="anonymous"
              draggable={false}
            />
          )
        )}
        {page.backgroundMedia?.assetId && (page.backgroundMedia.dim ?? 0) > 0 && (
          <div
            aria-hidden
            style={{
              position: 'absolute', inset: 0, pointerEvents: 'none',
              background: `rgba(0,0,0,${clampDim(page.backgroundMedia.dim ?? 0)})`,
            }}
          />
        )}

        {page.pattern && <PatternLayer page={page} pattern={page.pattern} />}

        {inPaintOrder(inherited(page)).filter((o) => o.visible && o.id !== hideId).map((o) => (
          <ObjectView key={o.id} object={o} accent={accent} selected={o.id === selectedId} aspect={page.height / page.width} pageWidth={page.width} />
        ))}
        {children}
      </div>
    );
  },
);

export default DesignSurface;

/** A stored path becomes a URL only at render time — see designAssets.ts. */
const publicUrlFor = (path: string) =>
  supabase.storage.from(STUDIO_BUCKET).getPublicUrl(path).data.publicUrl;

/**
 * The look's pattern: over the ground (and any background media), under every
 * object. The same technique as TemplateSurface — an encodeURIComponent SVG
 * data URL on a div sized to the pattern's zone, opacity on the div — so the
 * PNG/PDF export, which rasterises this very node, carries it too.
 *
 * TemplateSurface works in pixels; this page is fluid (w-full plus an aspect
 * ratio), so the zone and the image are placed in percentages of the page.
 * The SVG was drawn at page.width x page.height, and background-size makes it
 * exactly the page again, positioned so the zone's slice lines up.
 */
function PatternLayer({ page, pattern }: { page: DesignPage; pattern: NonNullable<DesignPage['pattern']> }) {
  const W = page.width;
  const H = page.height;
  const z = patternZoneBox(pattern.zone, W, H);
  if (z.w <= 0 || z.h <= 0) return null;
  /* A percentage position p puts p% of the image on p% of the box: solve for the zone's offset. */
  const pos = (offset: number, box: number, full: number) => (full > box ? (offset / (full - box)) * 100 : 0);
  return (
    <div
      aria-hidden
      data-look-pattern=""
      style={{
        position: 'absolute',
        left: `${(z.x / W) * 100}%`,
        top: `${(z.y / H) * 100}%`,
        width: `${(z.w / W) * 100}%`,
        height: `${(z.h / H) * 100}%`,
        backgroundImage: `url("data:image/svg+xml;utf8,${encodeURIComponent(pattern.svg)}")`,
        backgroundSize: `${(W / z.w) * 100}% ${(H / z.h) * 100}%`,
        backgroundPosition: `${pos(z.x, z.w, W)}% ${pos(z.y, z.h, H)}%`,
        backgroundRepeat: 'no-repeat',
        opacity: pattern.opacity,
        pointerEvents: 'none',
      }}
    />
  );
}

/**
 * One object.
 *
 * Sizes are a fraction of the page, exactly as the template slots are, so the
 * same document renders correctly at any output size.
 */
const ObjectView = memo(function ObjectView({ object, accent, selected, aspect, pageWidth }: { object: DesignObject; accent: string; selected: boolean; aspect: number; pageWidth: number }) {
  const uid = `o${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  const common: React.CSSProperties = {
    position: 'absolute',
    left: `${object.x * 100}%`,
    top: `${object.y * 100}%`,
    width: `${object.w * 100}%`,
    height: `${object.h * 100}%`,
    opacity: object.opacity,
    /* Text is never mirrored: a flipped word is a mistake, not a design. */
    transform: object.type === 'text'
      ? transformCss(object.rotation, false, false, object.skew)
      : transformCss(object.rotation, object.flipX, object.flipY, object.skew),
    clipPath: cutCss(object.cut),
    mixBlendMode: blendCss(object.blend),
    pointerEvents: 'none',
  };

  if (object.type === 'text') {
    const t = object as TextObject;
    /* Stretched letters: set in a box as much narrower, then widened with it. */
    const wide = Math.min(4, Math.max(0.25, t.stretch || 1));
    if (isCurved(t)) return <CurvedText t={t} id={uid} aspect={aspect} pageWidth={pageWidth} style={common} />;
    return (
      <div
        style={{ ...common, ...(wide !== 1 ? { left: `${(t.x + (t.w - t.w / wide) / 2) * 100}%`, width: `${(t.w / wide) * 100}%`, transform: `${common.transform ?? ''} scaleX(${wide})` } : {}), ...textCss(t), overflow: t.highlight || t.depth || t.shadow ? 'visible' : 'hidden', ...textEffects(t) }}
        data-object-id={object.id}
        data-selected={selected || undefined}
      >
        <TextView t={t} />
      </div>
    );
  }

  if (object.type === 'shape') {
    const s = object as Extract<DesignObject, { type: 'shape' }>;
    /* A clip-path would cut away half of an outline, so an outlined polygon is drawn as a path. */
    if (s.shape === 'polygon' && s.points?.length && s.stroke && s.strokeWidth) {
      /* Drawn at its real proportions, so the outline is one even width all round. */
      const tall = (100 * s.h * aspect) / s.w;
      const d = `M${s.points.map(([px, py]) => `${px * 100} ${py * tall}`).join('L')}Z`;
      return (
        <Artwork
          id={uid} objectId={s.id} name={s.name} box={[100, tall]} parts={[{ d, fill: s.fill ?? accent, stroke: s.stroke, strokeWidth: (s.strokeWidth / s.w) * 100 }]}
          style={{ ...common, filter: effectsCss(s) }}
        />
      );
    }
    return (
      <div
        data-object-id={object.id}
        style={{
          ...common,
          background: s.fill ?? accent,
          borderRadius: s.shape === 'ellipse' ? '50%'
            : s.cornerRadius ? `${s.cornerRadius * 100}cqw`
            : `${(s.radius ?? 0) * 100}%`,
          border: s.stroke ? `${(s.strokeWidth ?? 0.002) * 100}cqw solid ${s.stroke}` : undefined,
          filter: effectsCss(s),
          /*
            A polygon is a filled box with its corners cut away. Percentages
            are of the object's own box, which is why the converter stores the
            points that way — the shape then survives being moved or resized
            like any other object.
          */
          clipPath: s.shape === 'polygon' && s.points?.length
            ? `polygon(${s.points.map(([px, py]) => `${px * 100}% ${py * 100}%`).join(', ')})`
            : common.clipPath,
        }}
      />
    );
  }

  if (object.type === 'image') {
    const i = object as ImageObject;
    /*
     * Three layers, each with one job, because CSS clips a filter with the
     * element it sits on:
     *   1. the frame's place on the page — position, rotation, flip, blend,
     *      opacity and the drop shadow, which must sit OUTSIDE the mask or a
     *      circle-masked photo would have its own shadow cut away;
     *   2. the frame itself — mask, rounding, outline, and the overflow that
     *      hides the part of a zoomed picture outside the frame;
     *   3. the picture — fit, crop and adjustments.
     */
    const mask = maskCss(i.mask, i.w / (i.h * aspect));
    const fx = pictureFx(i.adjust);
    const { vignette } = readAdjustments(i.adjust);
    const tones = readDuotone(i.duotone);
    const filter = [adjustmentsCss(i.adjust), fx && `url(#${uid}-fx)`, tones && `url(#${uid}-duo)`].filter(Boolean).join(' ') || undefined;
    const crop = cropCss(i.crop);
    return (
      <div data-object-id={object.id} style={{ ...common, filter: effectsCss(i) }}>
        <div
          style={{
            position: 'absolute', inset: 0, overflow: 'hidden',
            borderRadius: mask.borderRadius ?? (i.cornerRadius ? `${i.cornerRadius * 100}cqw` : `${(i.radius ?? 0) * 100}%`),
            border: outlineBorderCss(i.outline),
            boxSizing: 'border-box',
            ...mask,
          }}
        >
          {tones && (
            <svg width={0} height={0} aria-hidden="true" style={{ position: 'absolute' }}>
              <filter id={`${uid}-duo`} colorInterpolationFilters="sRGB">
                <feColorMatrix type="matrix" values={duotoneMatrix(tones[0], tones[1])} />
              </filter>
            </svg>
          )}
          {fx && (
            <svg width={0} height={0} aria-hidden="true" style={{ position: 'absolute' }}>
              <filter id={`${uid}-fx`} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
                <feColorMatrix type="matrix" values={fx.matrix} />
                <feComponentTransfer>
                  <feFuncR type="table" tableValues={fx.curve} /><feFuncG type="table" tableValues={fx.curve} /><feFuncB type="table" tableValues={fx.curve} />
                </feComponentTransfer>
                {fx.kernel && <feConvolveMatrix order="3" preserveAlpha="true" kernelMatrix={fx.kernel} />}
              </filter>
            </svg>
          )}
          <img
            src={assetUrl(i.assetId, publicUrlFor)}
            /*
             * The object's name, so a screen reader and a search engine get
             * something. Keeping designs out of canvas was justified by exactly
             * this; drawing a picture with no description would give it back.
             */
            alt={object.name || ''}
            /*
             * Required for export. html-to-image re-fetches every image to inline
             * it, and without the CORS request the capture comes back with the
             * picture missing — the one export failure that looks like a design
             * problem rather than a code one.
             */
            crossOrigin="anonymous"
            draggable={false}
            style={{
              display: 'block', width: '100%', height: '100%',
              objectFit: i.fit ?? 'cover',
              filter,
              ...crop,
            }}
          />
          {vignette > 0 && <div aria-hidden style={{ position: 'absolute', inset: 0, background: `radial-gradient(ellipse at 50% 50%, transparent 45%, rgba(0,0,0,${vignette * 0.85}) 120%)` }} />}
        </div>
      </div>
    );
  }

  if (object.type === 'vector') {
    const v = object as VectorObject;
    return <Artwork id={uid} objectId={v.id} name={v.name} box={Array.isArray(v.box) && v.box[0] > 0 && v.box[1] > 0 ? v.box : [100, 100]} parts={readParts(v.parts)} style={{ ...common, filter: effectsCss(v) }} />;
  }

  if (object.type === 'icon') {
    const ic = object as IconObject;
    const colour = safeColour(ic.colour, '#111827');
    const weight = Math.min(4, Math.max(0.5, typeof ic.strokeWidth === 'number' ? ic.strokeWidth : 2));
    return (
      <svg
        data-object-id={object.id}
        viewBox="0 0 24 24"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={object.name || ic.icon}
        fill={ic.filled ? colour : 'none'}
        stroke={colour}
        strokeWidth={weight}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ ...common, display: 'block', overflow: 'visible', filter: effectsCss(ic) }}
      >
        {sanitiseIconElements(ic.elements).map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs }))}
      </svg>
    );
  }

  /*
   * A group draws nothing. Its members draw themselves, and the group only
   * remembers which they are — so painting its bounds would put a grey slab
   * across the design and into every exported file.
   */
  if (object.type === 'group') return null;

  /*
   * Every object type in the schema is drawn above, and the compiler enforces
   * it: `object` is `never` here, so adding a type to the union without
   * teaching this component to draw it fails the build rather than shipping
   * an object that silently renders as nothing.
   *
   * A document from a NEWER schema cannot reach this point either —
   * readDocument refuses it outright rather than half-rendering it.
   */
  const unreachable: never = object;
  void unreachable;
  return null;
});

/** Paths with their own paints, stretched to the object's box. */
function Artwork({ id, objectId, name, box, parts, style }: {
  id: string; objectId: string; name: string; box: [number, number]; parts: VectorPart[]; style: React.CSSProperties;
}) {
  const paints = parts.map((p) => { const g = parsePaint(p.fill); return g && g.kind !== 'solid' ? g : null; });
  return (
    <svg
      data-object-id={objectId} viewBox={`0 0 ${box[0]} ${box[1]}`} preserveAspectRatio="none" role="img" aria-label={name || 'Artwork'}
      style={{ ...style, display: 'block', overflow: 'visible' }}
    >
      {paints.some(Boolean) && (
        <defs>
          {paints.map((g, i) => {
            if (!g) return null;
            const stops = g.stops.map((s, k) => <stop key={k} offset={s.at} stopColor={s.colour} />);
            return g.kind === 'linear'
              ? <linearGradient key={i} id={`${id}-${i}`} {...gradientLine(g.angle)}>{stops}</linearGradient>
              : <radialGradient key={i} id={`${id}-${i}`} {...glowAttributes(g)}>{stops}</radialGradient>;
          })}
        </defs>
      )}
      {parts.map((p, i) => (
        <path
          key={i} d={p.d} fill={paints[i] ? `url(#${id}-${i})` : p.fill ?? 'none'} fillRule={p.evenOdd ? 'evenodd' : undefined} opacity={p.opacity}
          stroke={p.stroke} strokeLinecap={p.cap ?? 'round'} strokeLinejoin={p.join ?? 'round'} strokeWidth={p.strokeWidth} strokeDasharray={p.dash?.join(' ')}
        />
      ))}
    </svg>
  );
}
