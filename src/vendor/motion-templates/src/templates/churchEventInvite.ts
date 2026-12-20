import { type MotionTemplate, SERIF, SIZE, cover, ease, fitSize, font, mix, onColor, rgba, roundRect, seg, text } from '../engine.ts';
import { type Box, brandMark, paragraph } from './videoKit.ts';
import { ctaPill, drawIcon, safeArea } from './adKit.ts';

// Church event invitation: an admission ticket slides up over your photo,
// "You're invited" is written in, the event name and a large date stub
// appear on either side of a perforated line, then the time, venue and guest
// minister, and the stub tears off as the invitation to bring a friend.
// Portrait, vertical story and stage screen.

export const churchEventInvite: MotionTemplate = {
  id: 'church-event-invitation',
  name: 'Church Event Invitation',
  description: 'An admission ticket slides up over your photo with “You’re invited”, the event name and a large date stub either side of a perforated line, then the time, venue and guest minister, and the stub tears off as the invitation to bring a friend. For harvests, crusades, conferences, concerts and church picnics. Portrait, vertical story and stage screen. Choose 10, 15 or 20 seconds.',
  deliverableId: 'faith.church-and-ministry.church-event-invitation',
  alsoFits: [],
  specId: 'social-feed-4x5',
  width: 1080,
  height: 1350,
  sizes: [SIZE.portrait('social-feed-4x5'), SIZE.vertical('ig-story'), SIZE.landscape('stage-led-16x9')],
  fps: 30,
  duration: 15,
  durations: [10, 15, 20],
  loop: false,
  posterTime: 6,
  fields: [
    { key: 'photo', label: 'Photo', type: 'image' },
    { key: 'logo', label: 'Logo (optional)', type: 'image' },
    { key: 'church', label: 'Church name', type: 'text', default: 'Grace Assembly International', maxLength: 50 },
    { key: 'invited', label: 'Invitation line', type: 'text', default: 'You’re invited', maxLength: 24 },
    { key: 'event', label: 'Event', type: 'text', default: 'Harvest Thanksgiving', maxLength: 40 },
    { key: 'day', label: 'Day of the month', type: 'text', default: '29', maxLength: 2 },
    { key: 'month', label: 'Month', type: 'text', default: 'June', maxLength: 10 },
    { key: 'time', label: 'Day and time', type: 'text', default: 'Sunday, 9am', maxLength: 30 },
    { key: 'venue', label: 'Venue', type: 'text', default: 'Main Auditorium, 14 Church Street, Ikeja', maxLength: 60 },
    { key: 'guest', label: 'Guest minister (optional)', type: 'text', default: 'Guest minister: Rev. Dr. Paul Adeyemi', maxLength: 60 },
    { key: 'cta', label: 'Closing line', type: 'text', default: 'Bring a friend', maxLength: 24 },
    { key: 'accent', label: 'Accent colour', type: 'color', default: '#C8963E' },
    { key: 'paper', label: 'Ticket colour', type: 'color', default: '#FBF6EC' },
  ],
  render({ ctx, w, h, t, d, shape, v, img }) {
    const { accent, paper } = v;
    const ink = onColor(paper);
    const S = safeArea(shape, w, h);
    const land = shape === 'landscape';
    const vert = shape === 'vertical';
    const endAt = d - 2.6;

    // Photo, darkened.
    if (img.photo) cover(ctx, img.photo, 0, 0, w, h, 1.12 - 0.1 * seg(t, 0, d));
    else {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, mix(accent, '#2a1a3a', 0.4));
      g.addColorStop(1, '#120c1c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = 'rgba(10,6,16,0.45)';
    ctx.fillRect(0, 0, w, h);

    brandMark(ctx, img.logo, v.church, w / 2, S.y + 30, S.w, land ? 50 : 56, '#FFFFFF', 'center', ease.outCubic(seg(t, 0.1, 0.6)));

    // The ticket.
    const T: Box = land ? { x: S.x + 120, y: S.y + 150, w: S.w - 240, h: S.h - 260 } : vert ? { x: S.x - 10, y: S.y + 140, w: S.w + 100, h: 1120 } : { x: S.x, y: S.y + 130, w: S.w, h: S.h - 300 };
    const stubW = land ? T.w * 0.28 : T.w;
    const stubH = land ? T.h : T.h * 0.3;
    const mainB: Box = land ? { x: T.x, y: T.y, w: T.w - stubW, h: T.h } : { x: T.x, y: T.y, w: T.w, h: T.h - stubH };
    const stubB: Box = land ? { x: T.x + T.w - stubW, y: T.y, w: stubW, h: T.h } : { x: T.x, y: T.y + T.h - stubH, w: T.w, h: stubH };
    const tp = ease.outCubic(seg(t, 0.3, 0.9));
    const tear = ease.inOutCubic(seg(t, endAt, 0.8));
    const notch = 28;
    const piece = (b: Box, isStub: boolean) => {
      // Clip out the notches where the perforation is (a big rectangle with
      // the notch circles as holes), then fill the ticket inside that clip.
      ctx.save();
      ctx.beginPath();
      ctx.rect(-w, -h, w * 3, h * 3);
      const hole = (x: number, y: number) => {
        ctx.moveTo(x + notch, y);
        ctx.arc(x, y, notch, 0, Math.PI * 2);
      };
      if (land) {
        const x = isStub ? b.x : b.x + b.w;
        hole(x, b.y);
        hole(x, b.y + b.h);
      } else {
        const y = isStub ? b.y : b.y + b.h;
        hole(b.x, y);
        hole(b.x + b.w, y);
      }
      ctx.clip('evenodd');
      roundRect(ctx, b.x, b.y, b.w, b.h, 22);
      ctx.fillStyle = paper;
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetY = 16;
      ctx.fill();
      ctx.restore();
      // Inner border.
      ctx.strokeStyle = rgba(accent, 0.7);
      ctx.lineWidth = 2;
      roundRect(ctx, b.x + 18, b.y + 18, b.w - 36, b.h - 36, 12);
      ctx.stroke();
    };

    if (tp > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, tp * 1.4);
      ctx.translate(0, (1 - tp) * h * 0.5);

      // Main part.
      piece(mainB, false);
      const mp = (at: number, dur = 0.6) => ease.outCubic(seg(t, at, dur));
      const mx = mainB.x + mainB.w / 2;
      const inv = v.invited;
      const ip = mp(1.0, 0.9);
      ctx.save();
      ctx.beginPath();
      const iw = fitSize(ctx, inv, mainB.w - 120, land ? 72 : vert ? 88 : 70, 400, SERIF);
      ctx.rect(mainB.x, mainB.y, 60 + (mainB.w - 120) * ip + 60, mainB.h);
      ctx.clip();
      text(ctx, inv, mx, mainB.y + mainB.h * (land ? 0.2 : 0.17), { size: iw, weight: 400, family: SERIF, color: accent });
      ctx.restore();
      const ep = mp(1.6);
      text(ctx, 'TO OUR', mx, mainB.y + mainB.h * (land ? 0.34 : 0.3), { size: land ? 26 : 28, weight: 700, color: rgba(ink, 0.6), alpha: ep, spacing: 8 });
      paragraph(ctx, v.event.toUpperCase(), mx, mainB.y + mainB.h * (land ? 0.4 : 0.36), mainB.w - 100, mainB.h * 0.28, { max: land ? 86 : vert ? 96 : 76, weight: 900, color: ink, align: 'center', alpha: ep, lineH: 1.0 });
      const lp = mp(2.4);
      const rows: [Parameters<typeof drawIcon>[1], string][] = [['clock', v.time], ['pin', v.venue]];
      rows.forEach(([ic, s], i) => {
        const y = mainB.y + mainB.h * (land ? 0.7 : 0.66) + i * (land ? 56 : 62);
        ctx.save();
        ctx.globalAlpha *= mp(2.4 + i * 0.25);
        const fs = fitSize(ctx, s, mainB.w - 200, land ? 34 : 36, 600);
        ctx.font = font(fs, 600);
        const tw = ctx.measureText(s).width;
        drawIcon(ctx, ic, mx - tw / 2 - 30, y, 34, accent);
        text(ctx, s, mx - tw / 2 + 2, y, { size: fs, weight: 600, color: ink, align: 'left' });
        ctx.restore();
      });
      if (v.guest) text(ctx, v.guest, mx, mainB.y + mainB.h - (land ? 56 : 50), { size: fitSize(ctx, v.guest, mainB.w - 120, land ? 28 : 28, 500, SERIF), weight: 500, family: SERIF, color: rgba(ink, 0.8), alpha: lp * mp(3) });

      // Perforation.
      ctx.save();
      ctx.strokeStyle = rgba(ink, 0.35 * (1 - tear));
      ctx.setLineDash([10, 10]);
      ctx.lineWidth = 3;
      ctx.beginPath();
      if (land) {
        ctx.moveTo(stubB.x, stubB.y + notch);
        ctx.lineTo(stubB.x, stubB.y + stubB.h - notch);
      } else {
        ctx.moveTo(stubB.x + notch, stubB.y);
        ctx.lineTo(stubB.x + stubB.w - notch, stubB.y);
      }
      ctx.stroke();
      ctx.restore();

      // Stub: big date, then it tears away to reveal the closing line.
      ctx.save();
      const off = tear * (land ? 420 : 520);
      ctx.translate(land ? off : 0, land ? off * 0.3 : off);
      ctx.rotate(tear * (land ? 0.12 : 0.06));
      ctx.globalAlpha *= 1 - tear;
      piece(stubB, true);
      const sp = mp(1.9);
      const scx = stubB.x + stubB.w / 2;
      const scy = stubB.y + stubB.h / 2;
      if (land) {
        text(ctx, v.month.toUpperCase(), scx, scy - 150, { size: fitSize(ctx, v.month.toUpperCase(), stubB.w - 60, 44, 800), weight: 800, color: accent, alpha: sp, spacing: 6 });
        text(ctx, v.day, scx, scy + 10, { size: 220, weight: 900, color: ink, alpha: sp });
        text(ctx, 'ADMIT ALL', scx, scy + 160, { size: 26, weight: 700, color: rgba(ink, 0.55), alpha: sp, spacing: 6 });
      } else {
        text(ctx, v.day, stubB.x + stubB.w * 0.3, scy + 6, { size: vert ? 200 : 150, weight: 900, color: ink, alpha: sp });
        text(ctx, v.month.toUpperCase(), stubB.x + stubB.w * 0.52, scy - 26, { size: fitSize(ctx, v.month.toUpperCase(), stubB.w * 0.42, vert ? 56 : 44, 800), weight: 800, color: accent, align: 'left', alpha: sp, spacing: 6 });
        text(ctx, 'ADMIT ALL', stubB.x + stubB.w * 0.52, scy + 36, { size: vert ? 28 : 24, weight: 700, color: rgba(ink, 0.55), align: 'left', alpha: sp, spacing: 6 });
      }
      ctx.restore();
      ctx.restore();
    }

    // Closing line where the stub was.
    const cp = ease.outBack(seg(t, endAt + 0.5, 0.6));
    if (cp > 0) {
      const cx = land ? stubB.x + stubB.w / 2 : w / 2;
      const cy = land ? stubB.y + stubB.h / 2 : stubB.y + stubB.h / 2;
      ctaPill(ctx, v.cta, cx, cy, land ? stubB.w : S.w, accent, cp, { align: 'center', size: vert ? 54 : 42, height: vert ? 120 : 96 });
    }
  },
};
