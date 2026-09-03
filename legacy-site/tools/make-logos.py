#!/usr/bin/env python3
"""
WAHJ — client logo pipeline.

Takes the supplied client logo files (mixed formats, mixed backgrounds, mixed
brand colours) and produces one consistent monochrome set for the dark trust
strip: pure white artwork on transparent, trimmed, normalised to a common
optical weight, emitted as base64 PNG data URIs in logos.js.

Two source shapes have to be handled differently:
  * transparent-background art  -> the alpha channel is already the mask
  * opaque art on a white card  -> the mask is "how far from white" a pixel is,
                                   via 255 - min(R,G,B), which keeps coloured
                                   marks solid and drops the white card

Knocked-out marks (e.g. a solid orange square with white lettering) come out
correctly under the second rule: the square goes white, the lettering stays
transparent, which is how a real monochrome logo treatment behaves.
"""

import base64
import io
import json
import os
import sys

import numpy as np
from PIL import Image, ImageFilter

SRC = "/root/.claude/uploads/68939a1e-9e97-5eae-9fc2-156c7a13e368"
OUT = "/home/claude/wahj"

# file -> (key, display name, mode)  — order is the order in the strip.
#
# mode is one of:
#   False      — auto: alpha channel if the source is a real cut-out,
#                otherwise "distance from white" (art on a white card).
#   'field'    — LIGHT lettering on a solid brand-coloured field (Orange).
#                Treating it like the others would fill the whole field white
#                and leave a blank block, so the mask is inverted: the light
#                lettering becomes the artwork and the field drops away.
#   'detail'   — fully-opaque multicolour illustrative artwork (Stoon) where
#                alpha is opaque everywhere, so using it as-is collapses the
#                whole silhouette into one undifferentiated blob and loses
#                every internal line. Using colour darkness instead — same
#                rule as the white-card case, just also cropped to the shape's
#                own alpha — keeps the strokes and lettering legible.
#   list        — a compound logo built from more than one figure/ground
#                arrangement side by side (EWC: a solid dark card with light
#                lettering on the left, ordinary dark text on a light card on
#                the right). Each item is (x0_fraction, x1_fraction, mode);
#                the fractions are of the full image width.
LOGOS = [
    ("aaf4f6e7-image.png", "stc",             "stc",                            False),
    ("7fbf92fe-image.png", "qiddiya",         "Qiddiya",                        False),
    ("2db4ef80-image.png", "alula",           "AlUla",                          False),
    ("c0ba4688-image.png", "qnb",             "QNB",                            False),
    ("8be26843-image.png", "nissan",          "Nissan",                         False),
    ("0d5740c4-image.png", "orange",          "Orange",                         'field'),
    ("31f553ff-image.png", "talabat",         "talabat",                        False),
    ("4eff0db1-image.webp", "lattafa",        "Lattafa",                        False),
    ("73ad32e6-image.png", "qandil-masr",     "Qandil Masr",                    False),
    ("ef9e63fe-image.png", "maa-althahab",    "Maa AlThahab",                   False),
    ("ae85332d-image.png", "egypt-boat-show", "Egypt International Boat Show",  False),
    ("feba2afd-image.png", "auto",            "Auto",                           False),
    ("e1d4d7f4-image.webp", "mark-4",         "Client mark",                    False),
    ("e8667095-image.png",  "saudi-tourism",  "Saudi Tourism Authority",        False),
    ("70d071eb-image.png",  "stoon",          "Stoon",                          'detail'),
    ("5d81a04b-image.png",  "ewc-foundation", "Esports World Cup Foundation",
        [(0.0, 0.46, 'field'), (0.46, 1.0, False)]),
]

TARGET_H = 120          # 2x the ~60px rendered height
MAX_W = 420             # cap very wide lockups
PAD = 2


def mask_for(img, mode=False):
    """Return a float mask 0..1 marking where the artwork is."""
    if isinstance(mode, list):
        # Compound logo: run each horizontal slice through its own mode and
        # stitch the masks back into one full-size canvas.
        w, h = img.size
        full = np.zeros((h, w), dtype=np.float32)
        for x0f, x1f, sub_mode in mode:
            x0, x1 = int(round(x0f * w)), int(round(x1f * w))
            x1 = max(x1, x0 + 1)
            full[:, x0:x1] = mask_for(img.crop((x0, 0, x1, h)), sub_mode)
        return full

    knockout = mode is True or mode == 'field'
    detail = mode == 'detail'

    a = np.array(img).astype(np.float32)
    alpha = a[..., 3]
    rgb = a[..., :3]
    transparent_share = float((alpha < 128).mean())

    if knockout:
        # Light lettering on a solid colour field. Crop to the field first
        # (everything that is not the white page around it), then keep the
        # light pixels inside it: min(R,G,B) is ~255 for the white lettering
        # and ~0 for a saturated field.
        # The coloured block: everything that is not the white page. Note the
        # lettering itself is white, so it is NOT part of this set — which is
        # exactly why the region is taken as a filled bounding box rather than
        # a per-pixel mask.
        block = (255.0 - rgb.min(axis=2)) > 12
        if alpha.min() < 128:
            block &= alpha > 128
        ys, xs = np.nonzero(block)
        m = np.zeros(rgb.shape[:2], dtype=np.float32)
        if not len(xs):
            return m

        # Inset the box so the anti-aliased border where the block meets the
        # white page is not mistaken for lettering.
        inset = max(2, int(round(min(rgb.shape[:2]) * 0.006)))
        y0 = min(ys.min() + inset, rgb.shape[0] - 1)
        y1 = max(ys.max() + 1 - inset, y0 + 1)
        x0 = min(xs.min() + inset, rgb.shape[1] - 1)
        x1 = max(xs.max() + 1 - inset, x0 + 1)

        inner = rgb[y0:y1, x0:x1].min(axis=2) / 255.0
        inner[inner < 0.35] = 0.0
        m[y0:y1, x0:x1] = inner
        return np.clip(m, 0.0, 1.0)

    if detail:
        # Colour darkness, like the white-card case below, but cropped to the
        # artwork's own alpha rather than gated on how much of the canvas is
        # transparent — for fully-opaque illustrative art the alpha channel
        # itself can't tell lettering from fill, but darkness still can.
        # The strip renders every mark small (well under 60px tall), so a
        # fill-vs-outline contrast that reads at full resolution can wash out
        # to a flat grey blob once scaled down. Stretching the darkness range
        # (most real pixels here already sit in the 0.8–1.0 band — the outline
        # strokes and the lettering, everything actually worth keeping) pushes
        # the strokes to solid white and the brighter fills toward transparent
        # so the shape still reads at strip size instead of smoothing to mush.
        m = (255.0 - rgb.min(axis=2)) / 255.0
        lo, hi = 0.82, 0.95
        m = np.clip((m - lo) / (hi - lo), 0.0, 1.0)
        m = m * (alpha > 128)
        return m

    if transparent_share > 0.12:
        # genuine cut-out artwork: alpha is the mask
        return alpha / 255.0

    # artwork sitting on a white card: distance from white
    m = 255.0 - rgb.min(axis=2)
    # anything within a hair of white is background, not faint art
    m[m < 12] = 0.0
    return np.clip(m / 255.0, 0.0, 1.0)


def trimmed_mask(path, mode=False):
    img = Image.open(path).convert("RGBA")
    m = mask_for(img, mode)
    ys, xs = np.nonzero(m > 0.06)
    if len(xs) == 0:
        raise ValueError("empty mask for " + path)
    return m[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def render(m, target_ink):
    """Scale by optical mass, not by height.

    Matching heights makes a wide wordmark (talabat) dominate and a stacked
    lockup (Maa AlThahab) look tiny, because the eye weighs how much ink is on
    screen, not the cap height. Scaling so each mark carries a similar amount
    of ink is what evens the row out — clamped so nothing runs away.
    """
    h, w = m.shape
    ink = float(m.sum())
    scale = (target_ink / ink) ** 0.5 if ink > 0 else TARGET_H / h
    # keep every mark within a sane band of the nominal height
    scale = max(scale, (TARGET_H * 0.74) / h)
    scale = min(scale, (TARGET_H * 1.30) / h)
    if w * scale > MAX_W:
        scale = MAX_W / w

    nw, nh = max(1, int(round(w * scale))), max(1, int(round(h * scale)))
    mask_img = Image.fromarray((m * 255).astype(np.uint8), mode="L").resize(
        (nw, nh), Image.LANCZOS
    )
    out = Image.new("RGBA", (nw + PAD * 2, nh + PAD * 2), (255, 255, 255, 0))
    white = Image.new("RGBA", (nw, nh), (255, 255, 255, 255))
    out.paste(white, (PAD, PAD), mask_img)
    return out


def main():
    # pass 1 — trim everything, then find the ink budget the row should share
    masks = []
    for fname, key, label, mode in LOGOS:
        p = os.path.join(SRC, fname)
        if not os.path.exists(p):
            print("MISSING", p, file=sys.stderr)
            continue
        m = trimmed_mask(p, mode)
        h = m.shape[0]
        # ink each mark would carry if it were scaled to the nominal height
        masks.append((key, label, m, float(m.sum()) * (TARGET_H / h) ** 2))
    target_ink = float(np.median([x[3] for x in masks]))
    print("target ink %.0f px\n" % target_ink)

    # pass 2 — render each at the scale that matches that budget
    entries = []
    total = 0
    for key, label, m, _ in masks:
        im = render(m, target_ink)
        buf = io.BytesIO()
        im.save(buf, format="PNG", optimize=True)
        raw = buf.getvalue()
        total += len(raw)
        uri = "data:image/png;base64," + base64.b64encode(raw).decode("ascii")
        entries.append((key, label, im.size, uri))
        print("%-18s %-12s %5.1f kb" % (key, "%dx%d" % im.size, len(raw) / 1024))

    # `hr` is each mark's height relative to the tallest in the set. The strip
    # multiplies it by its own row height, which preserves the optical scaling
    # above — forcing every image to one CSS height would undo it.
    max_h = max(size[1] for _, _, size, _ in entries)
    body = ",\n".join(
        '  "%s": { name: %s, w: %d, h: %d, hr: %.4f, src: "%s" }'
        % (k, json.dumps(label), size[0], size[1], size[1] / max_h, uri)
        for k, label, size, uri in entries
    )
    js = (
        "/* ============================================================================\n"
        "   WAHJ — CLIENT LOGO SET (generated by tools/make-logos.py — do not hand-edit)\n"
        "   ----------------------------------------------------------------------------\n"
        "   Supplied client logos, normalised to a single monochrome treatment: pure\n"
        "   white artwork on transparent, trimmed and matched for optical weight so the\n"
        "   strip reads as one row rather than a pile of brand colours.\n"
        "   Re-run the script to regenerate after adding or replacing a logo file.\n"
        "   ========================================================================== */\n"
        "window.WAHJ_LOGOS = {\n" + body + "\n};\n"
    )
    with open(os.path.join(OUT, "logos.js"), "w") as f:
        f.write(js)
    print("\n%d logos, %.1f kb raw png, logos.js %.1f kb"
          % (len(entries), total / 1024, len(js) / 1024))


if __name__ == "__main__":
    main()
