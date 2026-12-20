"""Generates the Barrierless logo concepts as SVG files in this folder.

Run:  python3 make_logos.py
Concepts:
  1. wordmark-punctured  - concrete letters, a beam of light bursts through them, rubble flies out
  2. wordmark-dissolve   - letters start as solid concrete and dissolve into light toward the end
  3. icon-b-beam         - app icon: a concrete "B" with a beam punched through it
  4. icon-b-dissolve     - app icon: a "B" that crumbles into light
"""
import math
import random
from pathlib import Path

HERE = Path(__file__).parent
FONT = "'Arial Black', 'Helvetica Neue', Arial, sans-serif"

CONCRETE_FILTER = """
  <filter id="concrete" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="4" result="grain"/>
    <feColorMatrix in="grain" type="saturate" values="0" result="gray"/>
    <feBlend in="SourceGraphic" in2="gray" mode="multiply" result="tex"/>
    <feComposite in="tex" in2="SourceGraphic" operator="in"/>
  </filter>
  <filter id="glow" x="-20%" y="-200%" width="140%" height="500%">
    <feGaussianBlur stdDeviation="9"/>
  </filter>
  <filter id="softglow" x="-50%" y="-50%" width="200%" height="200%">
    <feGaussianBlur stdDeviation="4"/>
  </filter>
"""


def jagged_band(x0, x1, yc, half, rng, step=14, jitter=8):
    """Polygon of a ragged horizontal tear from x0 to x1 around yc."""
    top, bot = [], []
    x = x0
    while x <= x1:
        top.append((x, yc - half - rng.uniform(0, jitter)))
        bot.append((x, yc + half + rng.uniform(0, jitter)))
        x += step
    pts = top + bot[::-1]
    return " ".join(f"{px:.1f},{py:.1f}" for px, py in pts)


def rock(cx, cy, r, rng):
    n = rng.randint(4, 6)
    pts = []
    for i in range(n):
        a = i / n * 2 * math.pi + rng.uniform(-.3, .3)
        rr = r * rng.uniform(.6, 1.1)
        pts.append(f"{cx + math.cos(a) * rr:.1f},{cy + math.sin(a) * rr:.1f}")
    shade = rng.choice(["#8a8a86", "#9c9b96", "#76756f", "#b1afa8"])
    return f'<polygon points="{" ".join(pts)}" fill="{shade}" filter="url(#concrete)"/>'


def cracks(x0, x1, yc, rng, count=26):
    out = []
    for _ in range(count):
        x = rng.uniform(x0, x1)
        side = rng.choice([-1, 1])
        y = yc + side * 20
        d = f"M{x:.1f},{y:.1f}"
        for _ in range(rng.randint(2, 4)):
            x += rng.uniform(-14, 14)
            y += side * rng.uniform(8, 22)
            d += f" L{x:.1f},{y:.1f}"
        out.append(f'<path d="{d}" stroke="#3b3a36" stroke-width="{rng.uniform(1.2, 2.6):.1f}" fill="none"/>')
    return "\n    ".join(out)


def wordmark_punctured():
    rng = random.Random(3)
    W, H, yc = 1300, 380, 172
    band = jagged_band(40, 1190, yc, 9, rng, jitter=6)
    debris = "\n  ".join(
        rock(1180 + rng.uniform(0, 90), yc + rng.gauss(0, 28) * (1 + i / 30), rng.uniform(3, 11), rng)
        for i in range(34))
    dust = "\n  ".join(
        f'<circle cx="{1170 + rng.uniform(0, 120):.1f}" cy="{yc + rng.gauss(0, 32):.1f}" r="{rng.uniform(1, 2.6):.1f}" fill="#c9c6bd" opacity="{rng.uniform(.4, .9):.2f}"/>'
        for _ in range(50))
    text = f'<text x="60" y="230" font-family="{FONT}" font-weight="900" font-size="150" textLength="1120" lengthAdjust="spacingAndGlyphs">BARRIERLESS</text>'
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
<defs>{CONCRETE_FILTER}
  <mask id="hole"><rect width="{W}" height="{H}" fill="#fff"/><polygon points="{band}" fill="#000"/></mask>
  <clipPath id="letters">{text}</clipPath>
  <linearGradient id="beam" x1="0" x2="1">
    <stop offset="0" stop-color="#fff6c8" stop-opacity="0"/>
    <stop offset=".08" stop-color="#ffe680" stop-opacity=".9"/>
    <stop offset=".85" stop-color="#fffbe6"/>
    <stop offset="1" stop-color="#ffffff"/>
  </linearGradient>
</defs>
<rect width="{W}" height="{H}" fill="#1f2326"/>
<g mask="url(#hole)">
  <g transform="translate(7,8)" fill="#4a4844">{text}</g>
  <g fill="#a9a79f" filter="url(#concrete)">{text}</g>
  <g clip-path="url(#letters)">
    {cracks(60, 1180, yc, rng)}
  </g>
</g>
<rect x="0" y="{yc - 22}" width="{W}" height="44" fill="url(#beam)" filter="url(#glow)" opacity=".9"/>
<rect x="0" y="{yc - 6}" width="{W}" height="12" rx="6" fill="url(#beam)"/>
<circle cx="1225" cy="{yc}" r="38" fill="#fff8d8" filter="url(#glow)" opacity=".8"/>
{debris}
{dust}
</svg>
"""


def wordmark_dissolve():
    rng = random.Random(8)
    W, H = 1300, 380
    text = f'<text x="60" y="230" font-family="{FONT}" font-weight="900" font-size="150" textLength="1120" lengthAdjust="spacingAndGlyphs">BARRIERLESS</text>'
    # grid of tiles over the letters; tiles toward the right break away and turn into light
    tiles, flying = [], []
    size = 9
    for gx in range(60, 1180, size):
        t = (gx - 60) / 1120          # 0 at the left, 1 at the right
        for gy in range(110, 235, size):
            gone = rng.random() < max(0, (t - .45) * 2.0)
            if gone:
                tiles.append(f'<rect x="{gx}" y="{gy}" width="{size}" height="{size}" fill="#000"/>')
                if rng.random() < .35:
                    dx = rng.uniform(20, 140) * t
                    dy = rng.uniform(-60, 40) * t
                    s = size * rng.uniform(.35, .8)
                    op = max(.15, 1 - t * .7 + rng.uniform(-.2, .2))
                    flying.append(f'<rect x="{gx + dx:.1f}" y="{gy + dy:.1f}" width="{s:.1f}" height="{s:.1f}" fill="#ffe9a8" opacity="{op:.2f}" transform="rotate({rng.uniform(0, 45):.0f} {gx + dx:.1f} {gy + dy:.1f})"/>')
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
<defs>{CONCRETE_FILTER}
  <linearGradient id="fade" x1="0" x2="1">
    <stop offset="0" stop-color="#9f9d95"/>
    <stop offset=".5" stop-color="#b9b5a6"/>
    <stop offset=".8" stop-color="#ffe7a0"/>
    <stop offset="1" stop-color="#fffbe8"/>
  </linearGradient>
  <mask id="crumble"><rect width="{W}" height="{H}" fill="#fff"/>
    {"".join(tiles)}
  </mask>
</defs>
<rect width="{W}" height="{H}" fill="#1f2326"/>
<g mask="url(#crumble)">
  <g transform="translate(7,8)" fill="#4a4844">{text}</g>
  <g fill="url(#fade)" filter="url(#concrete)">{text}</g>
</g>
<g filter="url(#softglow)" opacity=".8">{"".join(flying)}</g>
{"".join(flying)}
</svg>
"""


def icon_b_beam():
    rng = random.Random(5)
    S = 512
    hole = []
    for i in range(18):
        a = i / 18 * 2 * math.pi
        r = 58 + rng.uniform(-10, 12)
        hole.append(f"{262 + math.cos(a) * r:.1f},{262 + math.sin(a) * r:.1f}")
    debris = "\n  ".join(rock(330 + rng.uniform(0, 150), 200 + rng.uniform(-80, 40) - i * 2, rng.uniform(5, 15), rng) for i in range(16))
    b = f'<text x="256" y="372" text-anchor="middle" font-family="{FONT}" font-weight="900" font-size="340">B</text>'
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}" width="{S}" height="{S}">
<defs>{CONCRETE_FILTER}
  <mask id="hole"><rect width="{S}" height="{S}" fill="#fff"/><polygon points="{" ".join(hole)}" fill="#000"/></mask>
  <linearGradient id="ray" x1="0" y1="1" x2="1" y2="0">
    <stop offset="0" stop-color="#ffe680" stop-opacity="0"/>
    <stop offset=".45" stop-color="#ffe680" stop-opacity=".7"/>
    <stop offset="1" stop-color="#ffffff"/>
  </linearGradient>
</defs>
<rect width="{S}" height="{S}" rx="112" fill="#1f2326"/>
<g mask="url(#hole)">
  <g transform="translate(10,12)" fill="#4a4844">{b}</g>
  <g fill="#a9a79f" filter="url(#concrete)">{b}</g>
</g>
<g transform="rotate(-28 262 262)">
  <rect x="-40" y="232" width="620" height="60" fill="url(#ray)" filter="url(#glow)"/>
  <rect x="-40" y="250" width="620" height="24" rx="12" fill="url(#ray)"/>
</g>
<circle cx="262" cy="262" r="40" fill="#fffbe6" filter="url(#softglow)"/>
{debris}
</svg>
"""


def icon_b_dissolve():
    rng = random.Random(9)
    S = 512
    tiles, flying = [], []
    size = 14
    for gx in range(90, 430, size):
        t = (gx - 90) / 340
        for gy in range(110, 380, size):
            if rng.random() < max(0, (t - .5) * 2.2):
                tiles.append(f'<rect x="{gx}" y="{gy}" width="{size}" height="{size}" fill="#000"/>')
                if rng.random() < .45:
                    dx, dy = rng.uniform(10, 70) * t, rng.uniform(-50, 20) * t
                    s = size * rng.uniform(.4, .8)
                    flying.append(f'<rect x="{gx + dx:.1f}" y="{gy + dy:.1f}" width="{s:.1f}" height="{s:.1f}" fill="#ffe9a8" opacity="{rng.uniform(.4, 1):.2f}"/>')
    b = f'<text x="256" y="372" text-anchor="middle" font-family="{FONT}" font-weight="900" font-size="340">B</text>'
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}" width="{S}" height="{S}">
<defs>{CONCRETE_FILTER}
  <linearGradient id="fade" x1="0" x2="1">
    <stop offset="0" stop-color="#9f9d95"/><stop offset=".55" stop-color="#bdb8a6"/><stop offset="1" stop-color="#ffeaa8"/>
  </linearGradient>
  <mask id="crumble"><rect width="{S}" height="{S}" fill="#fff"/>{"".join(tiles)}</mask>
</defs>
<rect width="{S}" height="{S}" rx="112" fill="#1f2326"/>
<g mask="url(#crumble)">
  <g transform="translate(10,12)" fill="#4a4844">{b}</g>
  <g fill="url(#fade)" filter="url(#concrete)">{b}</g>
</g>
<g filter="url(#softglow)">{"".join(flying)}</g>
{"".join(flying)}
</svg>
"""


if __name__ == "__main__":
    for name, fn in [("wordmark-punctured", wordmark_punctured), ("wordmark-dissolve", wordmark_dissolve),
                     ("icon-b-beam", icon_b_beam), ("icon-b-dissolve", icon_b_dissolve)]:
        (HERE / f"{name}.svg").write_text(fn())
        print("wrote", name + ".svg")
