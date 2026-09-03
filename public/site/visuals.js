/* ============================================================================
   WAHJ — CINEMATIC VISUAL SYSTEM
   ----------------------------------------------------------------------------
   Brief §06. No generic 3D. No spheres, blobs, toruses or default primitives.

   Every visual slot in this site is a MEDIA SLOT first. When real WAHJ footage
   or stills are supplied in the data layer, the slot renders that media.
   Until then it renders a composed cinematic frame: a black reflective form
   under controlled light, built the way a product/CGI still is lit —
   near-black field, one dominant softbox, anisotropic specular running along
   a curved edge, controlled bloom, film grain, vignette.

   The specular is not decoration: highlight intensity along the edge is
   computed from the angle between the surface normal and the light, so the
   light behaves like light on a curved surface rather than a painted streak.
   ========================================================================== */

(function () {
  'use strict';

  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  /* ------------------------------------------------------------ curve math */
  const cubic = (a, b, c, d, t) => {
    const u = 1 - t;
    return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  };
  const cubicD = (a, b, c, d, t) => {
    const u = 1 - t;
    return 3 * u * u * (b - a) + 6 * u * t * (c - b) + 3 * t * t * (d - c);
  };
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  /* -------------------------------------------------------------- presets */
  /* Each preset is an art-direction recipe, not a random shape.
     p0..p3  centerline control points (normalized 0..1 of the frame)
     w0,w1   form thickness at start / end (normalized to height)
     light   softbox position + falloff
     tint    specular colour, warm/cool per service
     forms   how many stacked sheets — layering is what sells depth */
  const PRESETS = {
    /* THE BRAND KEY VISUAL — from the WAHJ brand book.
       A single luminous arc sweeping the frame over a deep electric-blue
       field. This is the one place saturated colour is allowed: everything
       else in the system stays near-monochrome so this reads as the brand
       signature rather than as decoration.

       The arc is stroked in passes — wide+dim through narrow+hot — because a
       real bloom is the sum of scattering at several radii, not one blurred
       line. The blue behind it is two radials (a broad atmospheric wash and a
       tighter core near the arc's brightest point) so the field has depth
       instead of reading as a flat gradient. */
    signature: {
      arcOnly: true,
      arc: { p: [[-0.08, 0.40], [0.30, 0.49], [0.63, 0.70], [1.08, 1.14]] },
      /* where the field is hottest — sits just under the arc's bright span */
      core: { x: 0.42, y: 0.70 },
      glow: [
        /* [x, y, radius(of max dim), r,g,b, alpha] — back to front.
           Kept tight on purpose: the brand frame is mostly black with the
           colour pooled under the arc, so the corners have to fall away. */
        [0.46, 0.84, 0.82, 10, 62, 142, 0.55],
        [0.40, 0.72, 0.46, 22, 118, 212, 0.46],
        [0.36, 0.64, 0.24, 74, 184, 246, 0.32]
      ],
      tint: [150, 214, 255],
      bloom: 0.9, vignette: 0.62
    },
    /* homepage hero — the signature form. A broad black sheet turning through
       the frame, softbox reflected across its face, hot specular on the turn. */
    brand: {
      forms: [
        { p: [[-0.12, 1.14], [0.30, 0.48], [0.52, -0.16], [1.04, 0.20]], w0: 0.08, w1: 0.70, spin: 1, sheen: 0.95 },
        { p: [[0.06, 1.18], [0.52, 0.86], [0.86, 0.44], [1.16, 0.50]], w0: 0.04, w1: 0.24, spin: -1, sheen: 0.60 }
      ],
      light: { x: 0.66, y: 0.24, r: 0.78, power: 34, boost: 1.15 },
      tint: [214, 238, 255], warm: [255, 224, 186],
      bloom: 0.55, streak: 0.9
    },
    /* video editing — anamorphic. A wide flat plane, light raked across it. */
    film: {
      forms: [
        { p: [[-0.10, 0.74], [0.26, 0.44], [0.74, 0.40], [1.10, 0.62]], w0: 0.34, w1: 0.34, spin: 1, sheen: 0.85 }
      ],
      light: { x: 0.26, y: 0.26, r: 0.86, power: 22, boost: 1.1 },
      tint: [206, 232, 255], warm: [255, 210, 166],
      bloom: 0.5, streak: 1.15, bars: true
    },
    /* motion graphics — a broad sheet cut into offset slices mid-sweep. */
    motion: {
      forms: [
        { p: [[0.00, 0.92], [0.26, 0.24], [0.78, 0.26], [1.08, 0.76]], w0: 0.14, w1: 0.44, spin: 1, sheen: 0.9 }
      ],
      light: { x: 0.68, y: 0.22, r: 0.72, power: 30, boost: 1.15 },
      tint: [196, 228, 255], warm: [255, 230, 196],
      bloom: 0.5, streak: 0.75, slices: true
    },
    /* 3D visuals — two broad sheets crossing. Deepest, most reflective. */
    cgi: {
      forms: [
        { p: [[-0.06, 0.86], [0.28, 0.06], [0.80, 0.22], [1.12, 0.74]], w0: 0.12, w1: 0.56, spin: 1, sheen: 1.0 },
        { p: [[1.10, 1.02], [0.66, 0.72], [0.24, 0.52], [-0.08, 0.70]], w0: 0.05, w1: 0.30, spin: -1, sheen: 0.6 }
      ],
      light: { x: 0.52, y: 0.10, r: 0.86, power: 44, boost: 1.35 },
      tint: [228, 244, 255], warm: [255, 218, 172],
      bloom: 0.62, streak: 1.05
    },
    /* 3D modeling — the same broad form, described by isolines. */
    model: {
      forms: [
        { p: [[0.02, 0.94], [0.28, 0.18], [0.80, 0.20], [1.08, 0.72]], w0: 0.12, w1: 0.50, spin: 1, sheen: 0.7 }
      ],
      light: { x: 0.62, y: 0.16, r: 0.74, power: 30, boost: 1.05 },
      tint: [200, 234, 255], warm: [255, 222, 182],
      bloom: 0.45, streak: 0.6, contour: true
    },
    /* events — wide, low, warm. A lit stage volume, beams from the rig. */
    stage: {
      forms: [
        { p: [[-0.12, 1.02], [0.28, 0.68], [0.76, 0.70], [1.12, 1.00]], w0: 0.26, w1: 0.26, spin: 1, sheen: 0.8 }
      ],
      light: { x: 0.50, y: 0.30, r: 0.95, power: 16, boost: 1.2 },
      tint: [255, 208, 160], warm: [255, 176, 108],
      bloom: 0.8, streak: 0.85, beams: true
    },
    /* booths — an architectural threshold: mass, opening, lit interior. */
    booth: {
      forms: [
        { p: [[-0.06, 1.00], [0.22, 0.70], [0.78, 0.70], [1.06, 1.00]], w0: 0.22, w1: 0.22, spin: 1, sheen: 0.6 }
      ],
      light: { x: 0.50, y: 0.40, r: 0.60, power: 20, boost: 1.0 },
      tint: [224, 240, 255], warm: [255, 228, 198],
      bloom: 0.42, streak: 0.5, portal: true
    },
    /* real estate — mass, horizon and a long low sun. */
    architecture: {
      forms: [
        { p: [[-0.10, 1.04], [0.30, 0.94], [0.72, 0.94], [1.10, 1.04]], w0: 0.16, w1: 0.16, spin: 1, sheen: 0.5 }
      ],
      light: { x: 0.74, y: 0.52, r: 0.92, power: 18, boost: 1.25 },
      tint: [255, 214, 172], warm: [255, 180, 116],
      bloom: 0.72, streak: 1.0, skyline: true
    }
  };

  /* --------------------------------------------------------- grain texture */
  let grainTile = null;
  function getGrain() {
    if (grainTile) return grainTile;
    const s = 128;
    const c = document.createElement('canvas');
    c.width = c.height = s;
    const x = c.getContext('2d');
    const img = x.createImageData(s, s);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 118 + Math.random() * 74;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    grainTile = c;
    return c;
  }

  /* ------------------------------------------------------------- painting */
  /* grain + vignette. What makes a composed frame read as a photographed one
     rather than as a gradient. Shared by every preset. */
  function finish(ctx, W, H, vigStrength) {
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = 0.055;
    ctx.fillStyle = ctx.createPattern(getGrain(), 'repeat');
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    const vig = ctx.createRadialGradient(
      W * 0.5, H * 0.48, Math.min(W, H) * 0.22,
      W * 0.5, H * 0.5, Math.max(W, H) * 0.78
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,' + (vigStrength == null ? 0.48 : vigStrength) + ')');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  }

  /* ------------------------------------------------- the brand key visual */
  function paintSignature(ctx, W, H, P, time, seed) {
    const M = Math.max(W, H);
    /* the whole field breathes very slowly — the arc never travels, it only
       brightens and eases, so the composition stays exactly as art-directed */
    const pulse = 0.5 + 0.5 * Math.sin(time * 0.24 + seed);
    const sway = Math.sin(time * 0.13 + seed) * 0.006;

    /* The composition is authored against the wide brand frame (~1.7:1).
       Dropped into a narrow slot unchanged, the same normalised curve spans
       far more height than width and the serene sweep turns into a steep
       slash — so vertical spread is compressed back toward the arc's midline
       in proportion to how narrow the frame is. That holds the brand's
       shallow angle everywhere it appears, and the blue pools ride with it. */
    const AR_REF = 1.7, MID = 0.62;
    const flat = clamp((W / H) / AR_REF, 0.42, 1);
    const yAt = (v) => MID + (v - MID) * flat;

    ctx.clearRect(0, 0, W, H);

    /* 1 — near-black base. Everything else is additive on top. */
    ctx.fillStyle = '#04050a';
    ctx.fillRect(0, 0, W, H);

    ctx.globalCompositeOperation = 'lighter';

    /* 2 — the blue field, back to front */
    P.glow.forEach(function (g, i) {
      const gx = g[0] * W;
      const gy = (yAt(g[1]) + sway * (i + 1)) * H;
      const gr = g[2] * M;
      const a = g[6] * (0.90 + pulse * 0.16);
      const rad = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
      rad.addColorStop(0.00, 'rgba(' + g[3] + ',' + g[4] + ',' + g[5] + ',' + a + ')');
      rad.addColorStop(0.34, 'rgba(' + g[3] + ',' + g[4] + ',' + g[5] + ',' + (a * 0.24) + ')');
      rad.addColorStop(0.62, 'rgba(' + g[3] + ',' + g[4] + ',' + g[5] + ',' + (a * 0.05) + ')');
      rad.addColorStop(1.00, 'rgba(0,0,0,0)');
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, W, H);
    });

    /* 3 — the arc. Stroked wide-and-dim through narrow-and-hot: a real bloom
       is scattering at several radii, so one blurred line never sells it. */
    const [a0, b0, c0, d0] = P.arc.p;
    const ay = (v) => (yAt(v) + sway * 0.6) * H;
    const trace = function () {
      ctx.beginPath();
      ctx.moveTo(a0[0] * W, ay(a0[1]));
      ctx.bezierCurveTo(b0[0] * W, ay(b0[1]), c0[0] * W, ay(c0[1]), d0[0] * W, ay(d0[1]));
    };

    /* the arc fades in from the left edge and runs bright off the right —
       a segment of something much larger than the frame */
    const T = P.tint;
    const passes = [
      { w: 0.150, c: '38,142,232',  a: 0.16, b: 0.075 },
      { w: 0.068, c: '64,178,250',  a: 0.22, b: 0.034 },
      { w: 0.026, c: T[0] + ',' + T[1] + ',' + T[2], a: 0.34, b: 0.014 },
      { w: 0.009, c: '214,242,255', a: 0.60, b: 0.005 },
      { w: 0.0024, c: '255,255,255', a: 0.98, b: 0 }
    ];

    passes.forEach(function (p) {
      const alpha = p.a * P.bloom * (0.88 + pulse * 0.20);
      const g = ctx.createLinearGradient(0, 0, W, 0);
      g.addColorStop(0.00, 'rgba(' + p.c + ',0)');
      g.addColorStop(0.16, 'rgba(' + p.c + ',' + (alpha * 0.45) + ')');
      g.addColorStop(0.44, 'rgba(' + p.c + ',' + alpha + ')');
      g.addColorStop(0.78, 'rgba(' + p.c + ',' + (alpha * 0.86) + ')');
      g.addColorStop(1.00, 'rgba(' + p.c + ',' + (alpha * 0.55) + ')');
      ctx.strokeStyle = g;
      ctx.lineWidth = Math.max(0.75, p.w * H);
      ctx.lineCap = 'round';
      ctx.filter = p.b ? 'blur(' + (p.b * H).toFixed(1) + 'px)' : 'none';
      trace();
      ctx.stroke();
    });
    ctx.filter = 'none';

    /* 4 — the hot spot where the eye lands: a tight bloom sitting on the arc */
    const hx = P.core.x * W, hy = ay(P.core.y);
    const hot = ctx.createRadialGradient(hx, hy, 0, hx, hy, M * 0.30);
    hot.addColorStop(0.00, 'rgba(190,232,255,' + (0.20 * (0.85 + pulse * 0.3)) + ')');
    hot.addColorStop(0.40, 'rgba(90,186,246,' + (0.07 * (0.85 + pulse * 0.3)) + ')');
    hot.addColorStop(1.00, 'rgba(0,0,0,0)');
    ctx.fillStyle = hot;
    ctx.fillRect(0, 0, W, H);

    ctx.globalCompositeOperation = 'source-over';
  }

  function paint(ctx, W, H, preset, time, seed) {
    const P = PRESETS[preset] || PRESETS.brand;

    if (P.arcOnly) {
      paintSignature(ctx, W, H, P, time, seed);
      finish(ctx, W, H, P.vignette);
      return;
    }

    const L = P.light;
    /* light drifts slowly along a small arc — the frame breathes, the
       composition does not move. */
    const drift = Math.sin(time * 0.16 + seed) * 0.5 + 0.5;
    const lx = (L.x + Math.sin(time * 0.11 + seed) * 0.035) * W;
    const ly = (L.y + Math.cos(time * 0.09 + seed) * 0.022) * H;

    ctx.clearRect(0, 0, W, H);

    /* 1 — field. Not flat black: a graded volume so the frame has air. */
    const field = ctx.createRadialGradient(lx, ly, 0, lx, ly, Math.max(W, H) * 1.05);
    field.addColorStop(0, 'rgba(26,30,38,1)');
    field.addColorStop(0.32, 'rgba(15,17,22,1)');
    field.addColorStop(1, 'rgba(6,6,8,1)');
    ctx.fillStyle = field;
    ctx.fillRect(0, 0, W, H);

    ctx.globalCompositeOperation = 'lighter';

    /* 2 — softbox bloom. The key light itself, well outside the form. */
    const br = Math.max(W, H) * L.r;
    const bloom = ctx.createRadialGradient(lx, ly, 0, lx, ly, br);
    const t0 = P.tint;
    bloom.addColorStop(0.00, `rgba(${t0[0]},${t0[1]},${t0[2]},${0.15 * P.bloom})`);
    bloom.addColorStop(0.16, `rgba(${t0[0]},${t0[1]},${t0[2]},${0.07 * P.bloom})`);
    bloom.addColorStop(0.45, `rgba(${t0[0]},${t0[1]},${t0[2]},${0.018 * P.bloom})`);
    bloom.addColorStop(1.00, 'rgba(0,0,0,0)');
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, W, H);

    /* optional atmosphere ------------------------------------------------ */
    if (P.beams) paintBeams(ctx, W, H, lx, ly, P, time);
    if (P.skyline) paintSkyline(ctx, W, H, P, time);
    if (P.bars) paintBars(ctx, W, H, P, drift);
    if (P.portal) paintPortal(ctx, W, H, P, drift);

    ctx.globalCompositeOperation = 'source-over';

    /* 3 — the forms. Drawn back to front. */
    P.forms.forEach((form, fi) => {
      drawForm(ctx, W, H, form, P, lx, ly, time, fi, seed);
    });

    /* 4 — specular streak across the whole frame: the reflection of the
       softbox in the surface, not a glow. Long, thin, anisotropic. */
    if (P.streak > 0) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.save();
      ctx.translate(lx, ly + H * 0.04);
      ctx.rotate(-0.19 + Math.sin(time * 0.13 + seed) * 0.03);
      const len = W * 0.95;
      const g = ctx.createLinearGradient(-len / 2, 0, len / 2, 0);
      g.addColorStop(0.00, 'rgba(0,0,0,0)');
      g.addColorStop(0.42, `rgba(${t0[0]},${t0[1]},${t0[2]},${0.10 * P.streak})`);
      g.addColorStop(0.52, `rgba(255,255,255,${0.20 * P.streak})`);
      g.addColorStop(0.62, `rgba(${t0[0]},${t0[1]},${t0[2]},${0.09 * P.streak})`);
      g.addColorStop(1.00, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      const th = H * 0.020 * (0.85 + drift * 0.3);
      ctx.filter = 'blur(' + (H * 0.008).toFixed(1) + 'px)';
      ctx.fillRect(-len / 2, -th / 2, len, th);
      ctx.filter = 'none';
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
    }

    /* 5 — grain + vignette. What makes it read as a photographed frame. */
    finish(ctx, W, H, P.vignette);
  }

  /* --------------------------------------------------- the reflective form */
  function drawForm(ctx, W, H, form, P, lx, ly, time, fi, seed) {
    const N = 132;
    const [a, b, c, d] = form.p;
    const sway = Math.sin(time * 0.10 + fi * 1.7 + seed) * 0.012;

    const top = [], bot = [], norm = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = cubic(a[0], b[0], c[0], d[0], t) * W;
      const y = (cubic(a[1], b[1], c[1], d[1], t) + sway * Math.sin(t * Math.PI)) * H;
      let dx = cubicD(a[0], b[0], c[0], d[0], t) * W;
      let dy = cubicD(a[1], b[1], c[1], d[1], t) * H;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      /* normal, flipped per sheet so stacked sheets face apart */
      const nx = -dy * form.spin, ny = dx * form.spin;
      /* thickness eases along the sweep — a ribbon turning in space */
      const w = lerp(form.w0, form.w1, t * t * (3 - 2 * t)) * H;
      top.push([x + nx * w * 0.5, y + ny * w * 0.5]);
      bot.push([x - nx * w * 0.5, y - ny * w * 0.5]);
      norm.push([nx, ny, x, y]);
    }

    /* --- the surface -------------------------------------------------- */
    ctx.beginPath();
    ctx.moveTo(top[0][0], top[0][1]);
    for (let i = 1; i <= N; i++) ctx.lineTo(top[i][0], top[i][1]);
    for (let i = N; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
    ctx.closePath();

    /* base material: polished near-black, slightly lifted at the top so the
       sheet separates from the field instead of dissolving into it */
    const bodyG = ctx.createLinearGradient(0, 0, 0, H);
    bodyG.addColorStop(0, 'rgba(26,29,35,1)');
    bodyG.addColorStop(0.5, 'rgba(13,14,18,1)');
    bodyG.addColorStop(1, 'rgba(6,6,8,1)');
    ctx.fillStyle = bodyG;
    ctx.fill();

    /* the reflection. Clip to the surface, then paint the softbox INTO the
       material: a broad diffuse sheen plus a tighter reflected core. This is
       what makes it read as a wide glossy face rather than an outlined wire. */
    const sheen = form.sheen == null ? 0.8 : form.sheen;
    if (sheen > 0) {
      ctx.save();
      ctx.clip();
      ctx.globalCompositeOperation = 'lighter';
      const cool = P.tint, warm = P.warm;

      /* broad sheen — the whole surface tilts toward the light */
      const R1 = Math.max(W, H) * 0.95;
      const g1 = ctx.createRadialGradient(lx, ly + H * 0.10, 0, lx, ly + H * 0.10, R1);
      g1.addColorStop(0.00, `rgba(${cool[0]},${cool[1]},${cool[2]},${0.20 * sheen})`);
      g1.addColorStop(0.28, `rgba(${cool[0]},${cool[1]},${cool[2]},${0.085 * sheen})`);
      g1.addColorStop(0.66, `rgba(${warm[0]},${warm[1]},${warm[2]},${0.028 * sheen})`);
      g1.addColorStop(1.00, 'rgba(0,0,0,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, W, H);

      /* reflected core of the softbox — tight, bright, offset from the key */
      const R2 = Math.max(W, H) * 0.30;
      const rx = lx + W * 0.04, ry = ly + H * 0.20;
      const g2 = ctx.createRadialGradient(rx, ry, 0, rx, ry, R2);
      g2.addColorStop(0.00, `rgba(255,255,255,${0.16 * sheen})`);
      g2.addColorStop(0.35, `rgba(${cool[0]},${cool[1]},${cool[2]},${0.06 * sheen})`);
      g2.addColorStop(1.00, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, W, H);

      /* grazing falloff at the far edge — keeps the surface from going flat */
      const g3 = ctx.createLinearGradient(0, H * 0.2, 0, H);
      g3.addColorStop(0, 'rgba(0,0,0,0)');
      g3.addColorStop(1, `rgba(${warm[0]},${warm[1]},${warm[2]},${0.030 * sheen})`);
      ctx.fillStyle = g3;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    /* contour read for the 3D-modeling preset: the surface described by
       isolines instead of a solid — a modeller's view of the same form. */
    if (P.contour) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(top[0][0], top[0][1]);
      for (let i = 1; i <= N; i++) ctx.lineTo(top[i][0], top[i][1]);
      for (let i = N; i >= 0; i--) ctx.lineTo(bot[i][0], bot[i][1]);
      ctx.closePath();
      ctx.clip();
      ctx.strokeStyle = `rgba(${P.tint[0]},${P.tint[1]},${P.tint[2]},0.16)`;
      ctx.lineWidth = 1;
      for (let i = 0; i <= N; i += 4) {
        ctx.beginPath();
        ctx.moveTo(top[i][0], top[i][1]);
        ctx.lineTo(bot[i][0], bot[i][1]);
        ctx.stroke();
      }
      for (let k = 1; k < 5; k++) {
        ctx.beginPath();
        for (let i = 0; i <= N; i++) {
          const x = lerp(top[i][0], bot[i][0], k / 5);
          const y = lerp(top[i][1], bot[i][1], k / 5);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    /* slice break for motion graphics: the sheet offsets mid-sweep, the way
       a motion system cuts and recombines. */
    if (P.slices) {
      /* Motion graphics reads as motion trails, not as a broken form: the
         lit edge leaves echoes behind it, each further back and fainter —
         the shutter trail of a fast move. */
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const t = P.tint;
      const sweep = (Math.sin(time * 0.5 + seed) * 0.5 + 0.5);
      for (let e = 1; e <= 4; e++) {
        const off = e * H * 0.030 * (0.6 + sweep * 0.6);
        const a = 0.20 / (e * 1.35);
        ctx.beginPath();
        for (let i = 0; i <= N; i++) {
          const [nx, ny] = norm[Math.min(i, N - 1)];
          const x = top[i][0] - nx * form.spin * off;
          const y = top[i][1] - ny * form.spin * off;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.strokeStyle = `rgba(${t[0]},${t[1]},${t[2]},${a.toFixed(3)})`;
        ctx.lineWidth = Math.max(1, H * 0.0018);
        ctx.filter = 'blur(' + (H * 0.0035 * e).toFixed(1) + 'px)';
        ctx.stroke();
        ctx.filter = 'none';
      }
      ctx.restore();
    }

    /* SPECULAR — the part that matters.
       Highlight intensity per segment = (n · l)^power. The edge lights only
       where it actually faces the softbox, so the form reads as curved and
       reflective instead of outlined. */
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const power = P.light.power;
    const boost = P.light.boost;
    const cool = P.tint, warm = P.warm;

    for (const edge of [top, bot]) {
      const sgn = edge === top ? 1 : -1;
      /* per-vertex light response */
      const spec = new Float32Array(N + 1);
      const wide = new Float32Array(N + 1);
      let peak = 0, peakI = 0;
      for (let i = 0; i <= N; i++) {
        const [nx, ny, cx, cy] = norm[Math.min(i, N - 1)];
        let ldx = lx - cx, ldy = ly - cy;
        const ll = Math.hypot(ldx, ldy) || 1;
        ldx /= ll; ldy /= ll;
        const ndl = (nx * sgn) * ldx + (ny * sgn) * ldy;
        if (ndl <= 0) continue;
        const fall = clamp(1 - ll / (Math.max(W, H) * 1.15), 0, 1);
        spec[i] = Math.pow(ndl, power) * fall * boost;
        wide[i] = Math.pow(ndl, power * 0.16) * fall * boost;
        if (spec[i] > peak) { peak = spec[i]; peakI = i; }
      }
      if (peak < 0.004) continue;

      /* Continuous tapered ribbon rather than per-segment strokes — stroking
         each segment with round caps beads the highlight where the caps
         overlap in additive mode. A single filled polygon whose half-width
         follows the light response stays smooth. */
      const ribbon = (amp, widthPx, style, blurPx) => {
        ctx.beginPath();
        for (let i = 0; i <= N; i++) {
          const [nx, ny] = norm[Math.min(i, N - 1)];
          const w = amp[i] * widthPx;
          const x = edge[i][0] + nx * sgn * w, y = edge[i][1] + ny * sgn * w;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        for (let i = N; i >= 0; i--) {
          const [nx, ny] = norm[Math.min(i, N - 1)];
          const w = amp[i] * widthPx * 0.35;
          ctx.lineTo(edge[i][0] - nx * sgn * w, edge[i][1] - ny * sgn * w);
        }
        ctx.closePath();
        if (blurPx) ctx.filter = 'blur(' + blurPx.toFixed(1) + 'px)';
        ctx.fillStyle = style;
        ctx.fill();
        if (blurPx) ctx.filter = 'none';
      };

      /* soft shoulder — the surface turning away from the key */
      const px = edge[peakI][0], py = edge[peakI][1];
      const sg = ctx.createRadialGradient(px, py, 0, px, py, Math.max(W, H) * 0.55);
      sg.addColorStop(0, `rgba(${cool[0]},${cool[1]},${cool[2]},0.20)`);
      sg.addColorStop(1, `rgba(${warm[0]},${warm[1]},${warm[2]},0.02)`);
      ribbon(wide, H * 0.020, sg, H * 0.010);

      /* specular core — hot white at the peak, tinted through the falloff */
      const cg = ctx.createRadialGradient(px, py, 0, px, py, Math.max(W, H) * 0.34);
      cg.addColorStop(0.00, 'rgba(255,255,255,0.95)');
      cg.addColorStop(0.30, `rgba(${cool[0]},${cool[1]},${cool[2]},0.55)`);
      cg.addColorStop(1.00, `rgba(${warm[0]},${warm[1]},${warm[2]},0.10)`);
      ribbon(spec, H * 0.0075, cg, H * 0.0016);
    }
    ctx.restore();
  }

  /* ------------------------------------------------------ atmosphere bits */
  function paintBeams(ctx, W, H, lx, ly, P, time) {
    /* event lighting: soft volumetric beams from above the stage */
    ctx.save();
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.30 + Math.sin(time * 0.14 + i) * 0.035;
      const ox = W * (0.20 + i * 0.15);
      ctx.save();
      ctx.translate(ox, -H * 0.05);
      ctx.rotate(a + Math.PI / 2);
      const g = ctx.createLinearGradient(0, 0, 0, H * 1.25);
      g.addColorStop(0, `rgba(${P.tint[0]},${P.tint[1]},${P.tint[2]},0.085)`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-W * 0.012, 0);
      ctx.lineTo(W * 0.012, 0);
      ctx.lineTo(W * 0.14, H * 1.25);
      ctx.lineTo(-W * 0.14, H * 1.25);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function paintSkyline(ctx, W, H, P, time) {
    /* real estate: a development read as massing against a low sun.
       Few, well-proportioned masses — a masterplan silhouette, not a
       cartoon city. Depth comes from two receding planes. */
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    const base = H * 0.94;
    /* atmospheric haze sitting on the horizon — reads as distance */
    const haze = ctx.createLinearGradient(0, base - H * 0.44, 0, base);
    haze.addColorStop(0, 'rgba(0,0,0,0)');
    haze.addColorStop(1, `rgba(${P.warm[0]},${P.warm[1]},${P.warm[2]},0.075)`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, base - H * 0.44, W, H * 0.44);

    /* One development, read as massing: a tight cluster with real proportion
       and a clear tallest element, rather than an even row of boxes. */
    /* Drawn far → near, deliberately overlapping, with widely varied
       proportion and a single dominant tower — a development seen from
       across the site, not a row of equal bars. */
    const masses = [
      /* x,     height, width, depth(0 far → 1 near), sun face */
      [0.010, 0.26, 0.150, 0.06, false],
      [0.120, 0.40, 0.105, 0.14, false],
      [0.255, 0.31, 0.185, 0.10, false],
      [0.430, 0.47, 0.120, 0.20, false],
      [0.600, 0.35, 0.165, 0.12, false],
      [0.790, 0.44, 0.135, 0.18, false],
      /* mid ground */
      [0.055, 0.55, 0.090, 0.48, true],
      [0.300, 0.72, 0.078, 0.55, true],
      [0.520, 0.61, 0.104, 0.50, true],
      [0.735, 0.83, 0.070, 0.60, true],
      /* foreground — the tallest element sits off-centre */
      [0.155, 0.96, 0.086, 0.92, true],
      [0.395, 1.18, 0.096, 1.00, true],
      [0.640, 0.78, 0.128, 0.88, true],
      [0.870, 1.02, 0.082, 0.95, true]
    ];
    masses.forEach(([x, h, w, depth, sun], idx) => {
      const bx = x * W, bw = w * W, bh = h * H * 0.52;
      const ty = base - bh;
      const v = Math.round(lerp(21, 4, depth));
      ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
      ctx.fillRect(bx, ty, bw, bh + H * 0.12);

      if (sun) {
        /* the sun is off right: only right-hand faces take it */
        const g = ctx.createLinearGradient(bx + bw, 0, bx + bw - bw * 0.42, 0);
        g.addColorStop(0, `rgba(${P.warm[0]},${P.warm[1]},${P.warm[2]},${(0.06 + depth * 0.20).toFixed(3)})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(bx + bw - bw * 0.42, ty, bw * 0.42, bh);
        ctx.fillStyle = `rgba(${P.warm[0]},${P.warm[1]},${P.warm[2]},${(0.10 + depth * 0.22).toFixed(3)})`;
        ctx.fillRect(bx, ty, bw, Math.max(1, H * 0.0018));
        /* floor striations on the nearest masses give the massing scale */
        if (depth > 0.7) {
          ctx.fillStyle = `rgba(${P.warm[0]},${P.warm[1]},${P.warm[2]},0.045)`;
          const rows = Math.round(bh / (H * 0.028));
          for (let r = 1; r < rows; r++) {
            ctx.fillRect(bx, ty + r * (bh / rows), bw, Math.max(1, H * 0.0011));
          }
        }
      }
    });

    /* ground plane catching the sun — a wet-tarmac reflection band */
    const gl = ctx.createLinearGradient(0, base, 0, H);
    gl.addColorStop(0, `rgba(${P.warm[0]},${P.warm[1]},${P.warm[2]},0.10)`);
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(0, base, W, H - base);
    ctx.restore();
  }

  function paintBars(ctx, W, H, P, drift) {
    /* video: light through a shutter — editorial, rhythmic */
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const y = H * (0.10 + i * 0.125) + drift * H * 0.012;
      const g = ctx.createLinearGradient(0, y, W, y);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.35, `rgba(${P.tint[0]},${P.tint[1]},${P.tint[2]},${0.030 + (i % 3) * 0.010})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y, W, Math.max(1, H * 0.004));
    }
    ctx.restore();
  }

  function paintPortal(ctx, W, H, P, drift) {
    /* booths: a threshold you walk into — two flanking masses, a lit
       opening between them, light spilling onto the floor. */
    const t = P.tint, floor = H * 0.90;
    const openL = W * 0.40, openR = W * 0.60, openTop = H * 0.24;

    /* light inside the opening */
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const inner = ctx.createLinearGradient(0, openTop, 0, floor);
    inner.addColorStop(0, `rgba(${t[0]},${t[1]},${t[2]},${0.05 + drift * 0.015})`);
    inner.addColorStop(0.55, `rgba(${t[0]},${t[1]},${t[2]},${0.17 + drift * 0.04})`);
    inner.addColorStop(1, `rgba(${t[0]},${t[1]},${t[2]},0.03)`);
    ctx.fillStyle = inner;
    ctx.fillRect(openL, openTop, openR - openL, floor - openTop);

    /* spill on the floor, widening as it comes forward */
    ctx.beginPath();
    ctx.moveTo(openL, floor);
    ctx.lineTo(openR, floor);
    ctx.lineTo(openR + W * 0.16, H * 1.02);
    ctx.lineTo(openL - W * 0.16, H * 1.02);
    ctx.closePath();
    const spill = ctx.createLinearGradient(0, floor, 0, H * 1.02);
    spill.addColorStop(0, `rgba(${t[0]},${t[1]},${t[2]},0.13)`);
    spill.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = spill;
    ctx.fill();
    ctx.restore();

    /* flanking masses, in front of the light */
    ctx.save();
    ctx.fillStyle = 'rgba(7,7,9,0.99)';
    ctx.fillRect(W * 0.14, H * 0.16, openL - W * 0.14, floor - H * 0.16);
    ctx.fillRect(openR, H * 0.16, W * 0.86 - openR, floor - H * 0.16);
    /* lit inner reveals — the edges facing the opening */
    [[openL, -1], [openR, 1]].forEach(([x, dir]) => {
      const g = ctx.createLinearGradient(x, 0, x + dir * W * 0.02, 0);
      g.addColorStop(0, `rgba(${t[0]},${t[1]},${t[2]},0.30)`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(Math.min(x, x + dir * W * 0.02), H * 0.16, W * 0.02, floor - H * 0.16);
    });
    /* header beam over the opening */
    ctx.fillStyle = 'rgba(7,7,9,0.99)';
    ctx.fillRect(openL, H * 0.16, openR - openL, openTop - H * 0.16);
    ctx.fillStyle = `rgba(${t[0]},${t[1]},${t[2]},0.22)`;
    ctx.fillRect(openL, openTop - Math.max(1, H * 0.002), openR - openL, Math.max(1, H * 0.002));
    ctx.restore();
  }

  /* ------------------------------------------------------------- instance */
  const instances = new Set();

  function mountCanvas(host, presetName, opts) {
    opts = opts || {};
    const canvas = document.createElement('canvas');
    canvas.className = 'cine-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    const ctx = canvas.getContext('2d', { alpha: false });
    const seed = opts.seed != null ? opts.seed : Math.abs(hash(presetName + (host.dataset.k || ''))) % 100 / 10;

    let W = 0, H = 0, raf = 0, visible = false, t0 = null;

    function size() {
      const r = host.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width));
      const h = Math.max(1, Math.round(r.height));
      if (w === W && h === H) return false;
      W = w; H = h;
      canvas.width = Math.round(W * DPR);
      canvas.height = Math.round(H * DPR);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      return true;
    }

    function still() {
      if (!W) size();
      paint(ctx, W, H, presetName, opts.stillTime != null ? opts.stillTime : 2.2, seed);
    }

    function frame(ts) {
      if (t0 === null) t0 = ts;
      paint(ctx, W, H, presetName, (ts - t0) / 1000, seed);
      raf = visible ? requestAnimationFrame(frame) : 0;
    }

    function start() {
      if (raf || REDUCED) return;
      visible = true;
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      visible = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    size();
    still();

    const io = new IntersectionObserver((e) => {
      e.forEach((en) => (en.isIntersecting ? start() : stop()));
    }, { rootMargin: '120px' });
    io.observe(host);

    const onVis = () => (document.hidden ? stop() : null);
    document.addEventListener('visibilitychange', onVis);

    const inst = {
      host, canvas,
      resize() { if (size()) still(); },
      destroy() {
        stop();
        io.disconnect();
        document.removeEventListener('visibilitychange', onVis);
        instances.delete(inst);
        canvas.remove();
      }
    };
    instances.add(inst);
    return inst;
  }

  function hash(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h | 0;
  }

  let rt = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => instances.forEach((i) => i.resize()), 160);
  }, { passive: true });

  /* ------------------------------------------------------------ media API */
  /*  Every visual slot goes through here.
      media supplied  -> real image / video, lazily loaded
      media empty     -> composed cinematic frame                            */
  function renderVisual(host, config) {
    if (!host) return null;
    const { visual = 'brand', media = {}, alt = '', poster = '', k = '' } = config || {};
    host.dataset.k = k;
    host.innerHTML = '';
    host.classList.add('cine');

    const src = media.src || media.hero || media.thumbnail || '';
    const video = media.video || '';

    if (video) {
      const v = document.createElement('video');
      v.src = video;
      if (poster) v.poster = poster;
      v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'metadata';
      v.setAttribute('aria-label', alt || '');
      host.appendChild(v);
      const io = new IntersectionObserver((e) => {
        e.forEach((en) => (en.isIntersecting && !REDUCED ? v.play().catch(() => {}) : v.pause()));
      }, { rootMargin: '100px' });
      io.observe(host);
      return { type: 'video', el: v };
    }

    if (src) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = alt || '';
      img.loading = 'lazy';
      img.decoding = 'async';
      host.appendChild(img);
      return { type: 'image', el: img };
    }

    return mountCanvas(host, visual, { k });
  }

  window.WAHJ_VISUALS = { renderVisual, PRESETS, REDUCED };
})();
