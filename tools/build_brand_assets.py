"""
Kinnest brand asset generator.

Builds every logo variant (SVG) and the raster favicons / app icons (PNG, ICO)
from ONE shared geometry, so the mark never drifts between files.

    python tools/build_brand_assets.py

Requires: Python 3.9+ and Pillow (for PNG/ICO output).
Output:   assets/brand/
"""

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "brand"

# ---------------------------------------------------------------------------
# Brand colours (keep in sync with css/tokens.css)
# ---------------------------------------------------------------------------
TERRACOTTA = "#B86F52"      # primary mark colour on light backgrounds
CLAY = "#D99A7B"            # the "kin" dot on light backgrounds
TERRACOTTA_DARK_UI = "#D98B6C"  # mark colour on dark backgrounds
CLAY_LIGHT = "#F0C2A8"      # kin dot on dark backgrounds
INK = "#44352E"             # wordmark on light
CREAM = "#FFFCF8"           # wordmark / mark on dark & on the app tile
LINEN = "#F3EBE3"           # wordmark on dark
TILE_DOT = "#F2CDB8"        # kin dot on the terracotta app tile

# ---------------------------------------------------------------------------
# Geometry: the mark is drawn on a 48 x 48 grid.
#   roof  – a rounded chevron: shelter, the home
#   nest  – a half-bowl: the nest the family builds
#   kin   – a single dot resting in the nest: the family member at its centre
# ---------------------------------------------------------------------------
ROOF = "M8 22.5 L24 9 L40 22.5"
ROOF_W = 4.6
NEST = "M9.5 28 H38.5 A14.5 14.5 0 0 1 9.5 28 Z"
KIN = (24, 22.4, 3.6)  # cx, cy, r

# Wordmark: custom monoline lowercase "kinnest" drawn as strokes
# (x-height 20 → 40, ascender 10, stroke 4.2, round caps).
WORD_W = 4.2
WORD_STROKES = [
    "M2 10 V40", "M16 20 L4 31.5", "M9.2 26.8 L17 40",            # k
    "M25 20 V40",                                                 # i (stem)
    "M33 20 V40", "M33 28 A8 8 0 0 1 49 28 V40",                  # n
    "M57 20 V40", "M57 28 A8 8 0 0 1 73 28 V40",                  # n
    "M81 30 H101 A10 10 0 1 0 98.1 37.1",                         # e
    "M118.3 22.5 A5 5 0 1 0 114 30 A5 5 0 1 1 109.7 37.5",        # s
    "M128 12 V35.5 Q128 40 132.5 40 H134", "M123 20 H133",        # t
]
I_DOT = (25, 12.2, 2.6)


def mark(roof: str, nest: str, dot: str) -> str:
    cx, cy, r = KIN
    return (
        f'<path d="{ROOF}" fill="none" stroke="{roof}" stroke-width="{ROOF_W}" '
        f'stroke-linecap="round" stroke-linejoin="round"/>'
        f'<path d="{NEST}" fill="{nest}"/>'
        f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{dot}"/>'
    )


def wordmark(ink: str, dot: str) -> str:
    paths = "".join(f'<path d="{d}"/>' for d in WORD_STROKES)
    cx, cy, r = I_DOT
    return (
        f'<g fill="none" stroke="{ink}" stroke-width="{WORD_W}" '
        f'stroke-linecap="round" stroke-linejoin="round">{paths}</g>'
        f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{dot}"/>'
    )


# Mark placement inside the tile: (translate_x, translate_y, scale).
# The favicon uses a larger mark so it stays legible at 16 px.
TILE_APP = (7.2, 6.8, 0.7)
TILE_FAV = (4.3, 3.6, 0.82)


def tile(placement=TILE_APP, fill: str = TERRACOTTA, inner: str = CREAM, dot: str = TILE_DOT) -> str:
    """App-icon tile on the 48 grid: rounded square with the mark in cream."""
    tx, ty, sc = placement
    return (
        f'<rect width="48" height="48" rx="13" fill="{fill}"/>'
        f'<g transform="translate({tx} {ty}) scale({sc})">{mark(inner, inner, dot)}</g>'
    )


def svg(view_box: str, body: str, title: str, w: int | None = None, h: int | None = None) -> str:
    size = f' width="{w}" height="{h}"' if w and h else ""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view_box}"{size} '
        f'role="img" aria-labelledby="t">'
        f'<title id="t">{title}</title>{body}</svg>\n'
    )


def build_svgs() -> dict[str, str]:
    light_mark = mark(TERRACOTTA, TERRACOTTA, CLAY)
    dark_mark = mark(TERRACOTTA_DARK_UI, TERRACOTTA_DARK_UI, CLAY_LIGHT)

    files = {
        # Icon-only marks
        "kinnest-mark.svg": svg("4 4 40 40", light_mark, "Kinnest"),
        "kinnest-mark-dark.svg": svg("4 4 40 40", dark_mark, "Kinnest"),
        # App icon tile & favicon
        "kinnest-app-icon.svg": svg("0 0 48 48", tile(), "Kinnest"),
        "favicon.svg": svg("0 0 48 48", tile(TILE_FAV), "Kinnest"),
        # Wordmark alone
        "kinnest-wordmark.svg": svg("-3.5 7 143 37", wordmark(INK, TERRACOTTA), "Kinnest"),
        # Primary horizontal lockup — light and dark backgrounds
        "kinnest-logo.svg": svg(
            "4 4 193 41",
            light_mark + f'<g transform="translate(58 0)">{wordmark(INK, TERRACOTTA)}</g>',
            "Kinnest",
        ),
        "kinnest-logo-dark.svg": svg(
            "4 4 193 41",
            dark_mark + f'<g transform="translate(58 0)">{wordmark(LINEN, TERRACOTTA_DARK_UI)}</g>',
            "Kinnest",
        ),
        # Stacked lockup — splash screens, README hero, presentations
        "kinnest-logo-stacked.svg": svg(
            "-6 4 150 112",
            f'<g transform="translate(32 0) scale(1.5)">{light_mark}</g>'
            f'<g transform="translate(0 70)">{wordmark(INK, TERRACOTTA)}</g>',
            "Kinnest",
        ),
        "kinnest-logo-stacked-dark.svg": svg(
            "-6 4 150 112",
            f'<g transform="translate(32 0) scale(1.5)">{dark_mark}</g>'
            f'<g transform="translate(0 70)">{wordmark(LINEN, TERRACOTTA_DARK_UI)}</g>',
            "Kinnest",
        ),
        # Compact sidebar lockup — app tile + wordmark
        "kinnest-sidebar.svg": svg(
            "0 0 152 40",
            f'<g transform="scale(0.8333)">{tile()}</g>'
            f'<g transform="translate(52 2) scale(0.72)">{wordmark(INK, TERRACOTTA)}</g>',
            "Kinnest",
        ),
        "kinnest-sidebar-dark.svg": svg(
            "0 0 152 40",
            f'<g transform="scale(0.8333)">{tile()}</g>'
            f'<g transform="translate(52 2) scale(0.72)">{wordmark(LINEN, TERRACOTTA_DARK_UI)}</g>',
            "Kinnest",
        ),
    }
    return files


# ---------------------------------------------------------------------------
# Raster icons (PNG / ICO) drawn with Pillow from the same geometry.
# Rendered at 4x and downsampled for smooth anti-aliased edges.
# ---------------------------------------------------------------------------
def render_tile_png(size: int, placement=TILE_APP):
    from PIL import Image, ImageDraw

    ss = 4
    S = size * ss
    k = S / 48  # grid → pixels
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=13 * k, fill=TERRACOTTA)

    # mark placed exactly as in tile()
    tx, ty, sc = placement

    def p(x, y):
        return (tx + sc * x) * k, (ty + sc * y) * k

    w = ROOF_W * sc * k
    pts = [p(8, 22.5), p(24, 9), p(40, 22.5)]
    d.line(pts, fill=CREAM, width=round(w), joint="curve")
    for x, y in pts:  # round caps / join
        d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=CREAM)

    cx, cy = p(24, 28)
    r = 14.5 * sc * k
    d.pieslice([cx - r, cy - r, cx + r, cy + r], 0, 180, fill=CREAM)

    kx, ky = p(KIN[0], KIN[1])
    kr = KIN[2] * sc * k
    d.ellipse([kx - kr, ky - kr, kx + kr, ky + kr], fill=TILE_DOT)

    return img.resize((size, size), getattr(Image, "Resampling", Image).LANCZOS)


def build_rasters() -> list[str]:
    try:
        from PIL import Image  # noqa: F401
    except ImportError:
        print("Pillow not installed: skipping PNG/ICO output.")
        return []

    written = []
    for name, size in [
        ("apple-touch-icon.png", 180),
        ("icon-192.png", 192),
        ("icon-512.png", 512),
    ]:
        render_tile_png(size).save(OUT / name)
        written.append(name)

    for name, size in [("favicon-32.png", 32), ("favicon-16.png", 16)]:
        render_tile_png(size, TILE_FAV).save(OUT / name)
        written.append(name)

    big = render_tile_png(256, TILE_FAV)
    big.save(OUT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
    written.append("favicon.ico")
    return written


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, content in build_svgs().items():
        (OUT / name).write_text(content, encoding="utf-8")
        print("  svg ", name)
    for name in build_rasters():
        print("  png ", name)
    print(f"Done -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
