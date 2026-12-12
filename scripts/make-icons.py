#!/usr/bin/env python3
"""Gera os ícones do app (PWA) sem depender de biblioteca gráfica.

Os PNGs ficam versionados em `public/`; este script existe para poder refazer os
ícones com outro tamanho ou outra cor sem editor de imagem. Desenha as mesmas
formas do jogo (concha de escavadeira tirando terra de um canteiro) com as cores
de `src/render/palette.ts`, em polígonos e círculos com antialiasing por
supersampling.

Uso: python3 scripts/make-icons.py
"""
import struct
import zlib

# Cores da paleta do jogo (src/render/palette.ts) + neutros do ícone.
SKY = (0x3F, 0x8E, 0xD6)
SUN = (0xFF, 0xE9, 0xA8)
DIRT = (0xB9, 0x8A, 0x52)
DIRT_DARK = (0xA8, 0x7C, 0x47)
GROUND = (0x7A, 0x53, 0x30)
GROUND_TOP = (0x8F, 0x62, 0x38)
HOLE = (0x4E, 0x34, 0x21)
BODY = (0xF2, 0xA5, 0x1D)
BODY_LIGHT = (0xFF, 0xC5, 0x3D)
BLADE = (0x8E, 0x97, 0xA6)
TEETH = (0xC9, 0xD2, 0xDD)
INK = (0x2C, 0x2F, 0x33)

SS = 3  # supersampling (3x por eixo => antialiasing)


class Canvas:
    def __init__(self, size):
        self.size = size
        self.px = bytearray(size * size * 4)

    def blend(self, x, y, color, alpha=1.0):
        if x < 0 or y < 0 or x >= self.size or y >= self.size or alpha <= 0:
            return
        i = (y * self.size + x) * 4
        a = alpha if alpha < 1 else 1.0
        for k in range(3):
            old = self.px[i + k]
            self.px[i + k] = int(old + (color[k] - old) * a + 0.5)
        self.px[i + 3] = 255

    def polygon(self, points, color, outline=None, outline_width=0.0):
        if outline is not None and outline_width > 0:
            self.polygon(outline_polygon(points, outline_width), outline)
        ys = [p[1] for p in points]
        for y in range(max(0, int(min(ys))), min(self.size, int(max(ys)) + 1)):
            yc = y + 0.5
            xs = []
            n = len(points)
            for i in range(n):
                x1, y1 = points[i]
                x2, y2 = points[(i + 1) % n]
                if (y1 <= yc < y2) or (y2 <= yc < y1):
                    xs.append(x1 + (yc - y1) * (x2 - x1) / (y2 - y1))
            xs.sort()
            for i in range(0, len(xs) - 1, 2):
                x0 = max(0, int(round(xs[i])))
                x1 = min(self.size, int(round(xs[i + 1])))
                for x in range(x0, x1):
                    self.blend(x, y, color)

    def circle(self, cx, cy, r, color):
        for y in range(max(0, int(cy - r)), min(self.size, int(cy + r) + 1)):
            dy = y + 0.5 - cy
            span = r * r - dy * dy
            if span <= 0:
                continue
            w = span ** 0.5
            for x in range(max(0, int(cx - w)), min(self.size, int(cx + w) + 1)):
                dx = x + 0.5 - cx
                if dx * dx + dy * dy <= r * r:
                    self.blend(x, y, color)

    def rounded_rect(self, x, y, w, h, r, color):
        y0, y1 = int(y), int(y + h)
        for py in range(max(0, y0), min(self.size, y1)):
            dy = max(0.0, min(py + 0.5 - y, y + h - py - 0.5))
            inset = 0.0
            if dy < r:
                ox = r - dy
                inset = r - (r * r - ox * ox) ** 0.5
            x0 = int(max(0, x + inset))
            x1 = int(min(self.size, x + w - inset))
            for px in range(x0, x1):
                self.blend(px, py, color)

    def downsample(self, factor):
        size = self.size // factor
        out = bytearray(size * size * 4)
        n = factor * factor
        for y in range(size):
            for x in range(size):
                acc = [0, 0, 0, 0]
                for sy in range(factor):
                    row = ((y * factor + sy) * self.size + x * factor) * 4
                    for sx in range(factor):
                        i = row + sx * 4
                        for k in range(4):
                            acc[k] += self.px[i + k]
                o = (y * size + x) * 4
                for k in range(4):
                    out[o + k] = acc[k] // n
        return out, size


def outline_polygon(points, width):
    """Expande um polígono para fora (aproximação pelo centroide)."""
    cx = sum(p[0] for p in points) / len(points)
    cy = sum(p[1] for p in points) / len(points)
    out = []
    for x, y in points:
        dx, dy = x - cx, y - cy
        d = (dx * dx + dy * dy) ** 0.5 or 1
        out.append((x + dx / d * width, y + dy / d * width))
    return out


def rotate(points, cx, cy, deg):
    rad = deg * 3.141592653589793 / 180
    c, s = __import__("math").cos(rad), __import__("math").sin(rad)
    return [(cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c) for x, y in points]


def draw(size, inset=0.0):
    """Desenha o ícone em `size` px com a arte ocupando (1 - inset) do quadro.

    Quadrado inteiro e opaco: iOS e Android aplicam a própria máscara (canto
    arredondado/disco), então o ícone não deve ter transparência nem canto
    arredondado próprio.
    """
    big = size * SS
    c = Canvas(big)
    scale = big / 512.0 * (1.0 - inset)
    off = big * inset / 2.0

    def P(pts):
        return [(x * scale + off, y * scale + off) for x, y in pts]

    c.rounded_rect(0, 0, big, big, 0, SKY)
    c.circle(96 * scale + off, 84 * scale + off, 40 * scale, SUN)
    # terreno
    c.rounded_rect(0, 356 * scale + off, big, big, 0, GROUND)
    c.rounded_rect(0, 356 * scale + off, big, 18 * scale, 0, GROUND_TOP)
    # monte de terra à esquerda
    c.polygon(P([(28, 356), (150, 268), (286, 356)]), DIRT)
    c.polygon(P([(96, 356), (154, 300), (224, 356)]), DIRT_DARK)
    # buraco onde a concha está trabalhando
    for i in range(22):
        t = i / 21.0
        w = 78 * (1 - (t - 0.5) ** 2 * 3.2)
        c.polygon(P([(350 - w, 358 + i * 0.8), (350 + w, 358 + i * 0.8), (350 + w, 359 + i * 0.8), (350 - w, 359 + i * 0.8)]), HOLE)

    # concha: reduzida, subida e girada, com os dentes dentro do buraco
    def R(pts):
        moved = [((x - 300) * 0.8 + 312, (y - 236) * 0.8 + 232) for x, y in pts]
        return P(rotate(moved, 312, 232, -16))

    c.polygon(R([(196, 150), (372, 150), (402, 246), (372, 286), (196, 286), (170, 218)]), BODY, INK, 9)
    c.polygon(R([(212, 168), (362, 168), (380, 226), (204, 226)]), BODY_LIGHT)
    c.polygon(R([(176, 286), (402, 286), (386, 320), (192, 320)]), BLADE, INK, 8)
    for x0 in (202, 268, 334):
        c.polygon(R([(x0, 320), (x0 + 34, 320), (x0 + 26, 350), (x0 - 2, 350)]), TEETH, INK, 5)
    return c.downsample(SS)


def write_png(path, pixels, size):
    raw = bytearray()
    stride = size * 4
    for y in range(size):
        raw.append(0)
        raw += pixels[y * stride:(y + 1) * stride]

    def chunk(kind, data):
        return (
            struct.pack(">I", len(data))
            + kind
            + data
            + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
        )

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(bytes(raw), 9))
    png += chunk(b"IEND", b"")
    with open(path, "wb") as fh:
        fh.write(png)


def main():
    import os

    out = os.path.join(os.path.dirname(__file__), "..", "public")
    for name, size, inset in [
        ("icon-512.png", 512, 0.0),
        ("icon-192.png", 192, 0.0),
        ("icon-180.png", 180, 0.0),
        ("icon-512-maskable.png", 512, 0.22),
    ]:
        pixels, real = draw(size, inset)
        write_png(os.path.join(out, name), pixels, real)
        print(f"public/{name}: {real}x{real}")


if __name__ == "__main__":
    main()
