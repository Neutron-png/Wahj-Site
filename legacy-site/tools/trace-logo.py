#!/usr/bin/env python3
"""
WAHJ — brand mark vectoriser.

The supplied logo is a 182x150 raster holding only ~118px of artwork. As an
<img> it softens above ~50px and can take neither currentColor nor a clean CSS
glow, so it is rebuilt as SVG. The mark is two different kinds of shape and
each is handled the way it deserves:

  * the starburst is a REGULAR 16-point figure (confirmed by the dominant
    angular frequency of its outer contour). Tracing it from a 118px bitmap
    bakes in wobble that no smoothing recovers, so it is regenerated exactly
    from measured radii instead — and as a STROKE, not a filled ring, because
    the source stroke is ~0.9 units in a 100 viewBox: a 0.3px hairline at nav
    size, which renders patchy. A stroke can be optically corrected per size.

  * the وهج lettering is real logotype with no formula, so it IS traced —
    upscaled 8x and blurred before contouring, since findContours on the raw
    bitmap returns pixel-stepped polygons that stay faceted no matter how
    they are simplified afterwards.

Counters in the lettering come back from RETR_CCOMP alongside their outers and
are emitted as subpaths under fill-rule:evenodd, which is what knocks them out
properly rather than stacking filled blobs.
"""
import numpy as np, cv2
from PIL import Image

SRC = "/root/.claude/uploads/68939a1e-9e97-5eae-9fc2-156c7a13e368/e36f2517-image.png"
UP, VB, SPIKES, EPS = 8, 100.0, 16, 0.10

img = np.array(Image.open(SRC).convert("RGBA")).astype(np.float32)
ink = 255.0 - img[..., :3].min(axis=2)
ink[img[..., 3] < 128] = 0
m = (ink > 40).astype(np.uint8) * 255
ys, xs = np.nonzero(m)
m = m[ys.min():ys.max() + 1, xs.min():xs.max() + 1]

big = cv2.resize(m, None, fx=UP, fy=UP, interpolation=cv2.INTER_CUBIC)
big = cv2.GaussianBlur(big, (0, 0), UP * 0.42)
_, big = cv2.threshold(big, 127, 255, cv2.THRESH_BINARY)
cnts, _ = cv2.findContours(big, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)

H, W = big.shape
S = VB / max(W, H)
ox, oy = (VB - W * S) / 2, (VB - H * S) / 2
# The ring is identified by BOUNDING BOX, not by area rank: blur can merge the
# lettering into one contour large enough to outrank the ring's inner boundary,
# and an area-ranked guess then silently drops the word instead of the star.
def is_ring(c):
    x, y, w, h = cv2.boundingRect(c)
    return w > 0.85 * W and h > 0.85 * H

# ---- the lettering: traced ------------------------------------------------
subs = []
for i, c in enumerate(cnts):
    if is_ring(c) or cv2.contourArea(c) < (UP * UP) * 1.2:
        continue
    p = cv2.approxPolyDP(c, UP * EPS, True).reshape(-1, 2)
    if len(p) < 3:
        continue
    pts = [(x * S + ox, y * S + oy) for x, y in p]
    subs.append((cv2.contourArea(c),
                 "M%.2f %.2f" % pts[0] + "".join("L%.2f %.2f" % q for q in pts[1:]) + "Z",
                 len(p)))
subs.sort(key=lambda s: -s[0])
TEXT = "".join(s[1] for s in subs)

# ---- the starburst: regenerated -------------------------------------------
# centreline of the source ring, so the stroke sits where the original ink was
R_TIP, R_VAL = (49.96 + 49.10) / 2, (42.56 + 41.61) / 2
cx = cy = VB / 2
pts = []
for k in range(SPIKES * 2):
    ang = -np.pi / 2 + k * np.pi / SPIKES        # a tip at 12 o'clock
    r = R_TIP if k % 2 == 0 else R_VAL
    pts.append((cx + r * np.cos(ang), cy + r * np.sin(ang)))
STAR = "M%.2f %.2f" % pts[0] + "".join("L%.2f %.2f" % p for p in pts[1:]) + "Z"

open("tools/mark-star.txt", "w").write(STAR)
open("tools/mark-text.txt", "w").write(TEXT)
print("lettering: %d contours, %d pts, %d chars" % (len(subs), sum(s[2] for s in subs), len(TEXT)))
print("star: %d spikes, tipR %.2f valleyR %.2f, %d chars" % (SPIKES, R_TIP, R_VAL, len(STAR)))

open("/tmp/mark.svg", "w").write(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">'
    '<path fill="none" stroke="#fff" stroke-width="2.6" stroke-linejoin="miter" d="%s"/>'
    '<path fill="#fff" fill-rule="evenodd" d="%s"/></svg>' % (STAR, TEXT))
