#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
피클 비서실 — 아이소메트릭(2.5D) 방 SVG 생성기  (v2)

  python3 tools/build_room.py              # room.svg 생성
  python3 tools/build_room.py --inject     # index.html 의 ROOM 마커 사이에 주입

좌표계: 바닥 10x10 타일. (0,0) = 방의 안쪽 코너, (10,10) = 바깥 코너.
z 는 타일 단위 높이. 화면은 1000x610.
"""
import math
import os
import sys

U = 44.0        # 타일 한 변의 화면 폭(px)
VZ = 36.3       # 높이 1 타일당 화면 y(px)
OX, OY = 500.0, 124.0
ROOM = 10.0
WALL_H = 3.6

C = {
    'wallL': '#fdf6ea',
    'trim':  '#e9d8bd',
    'plank': 'rgba(150,112,68,0.22)',
    'rug':   '#dfeadb',
    'wood1': '#e0bf95', 'wood2': '#c8a074', 'wood3': '#d7b287',
    'paper': '#fffdf6',
    'green': '#3fa557', 'greenD': '#2f8f45', 'greenL': '#7ec98a', 'greenP': '#e4f2e6',
    'terra': '#c97b59', 'terraD': '#a9613f', 'terraL': '#e0a184',
    'navy':  '#43506b',
    'ink':   '#2b3a2f',
    'cork':  '#e8d1b0',
    'shadow': 'rgba(92,68,42,0.19)',
    'edge': 'rgba(104,78,48,0.15)',
}


def _rgb(h):
    h = h.strip().lstrip('#')
    if len(h) == 3:
        h = ''.join(c * 2 for c in h)
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def mix(color, k):
    """k<1 어둡게, k>1 밝게"""
    if not color.startswith('#'):
        return color
    r, g, b = _rgb(color)
    if k <= 1:
        r, g, b = r * k, g * k, b * k
    else:
        t = k - 1
        r, g, b = r + (255 - r) * t, g + (255 - g) * t, b + (255 - b) * t
    return '#%02x%02x%02x' % (max(0, min(255, int(round(r)))), max(0, min(255, int(round(g)))), max(0, min(255, int(round(b)))))


def f(v):
    return ('%.2f' % v).rstrip('0').rstrip('.')


def pt(x, y, z=0.0):
    return (OX + (x - y) * U, OY + (x + y) * U * 0.5 - z * VZ)


def P(x, y, z=0.0):
    sx, sy = pt(x, y, z)
    return '%s,%s' % (f(sx), f(sy))


def poly(points, fill, extra=''):
    return '<polygon points="%s" fill="%s"%s/>' % (' '.join(points), fill, (' ' + extra) if extra else '')


def path(d, fill='none', stroke='none', sw=0, extra=''):
    s = '<path d="%s" fill="%s"' % (d, fill)
    if stroke != 'none':
        s += ' stroke="%s" stroke-width="%s"' % (stroke, f(sw))
    if extra:
        s += ' ' + extra
    return s + '/>'


def sline(x1, y1, x2, y2, color, w=1.0, extra=''):
    return path('M%s,%s L%s,%s' % (f(x1), f(y1), f(x2), f(y2)), 'none', color, w, extra)


def quad(x1, y1, x2, y2, z, fill, extra=''):
    return poly([P(x1, y1, z), P(x2, y1, z), P(x2, y2, z), P(x1, y2, z)], fill, extra)


def box(x, y, z, w, d, h, top, left=None, right=None, edge=True, op=''):
    left = mix(left or top, 0.93)
    right = mix(right or top, 0.82)
    top = mix(top, 1.03)
    side = (' stroke="%s" stroke-width="0.7" stroke-linejoin="round"' % C['edge']) if edge else ''
    topst = (' stroke="rgba(255,255,255,0.42)" stroke-width="0.8"') if edge else ''
    out = []
    out.append(poly([P(x, y + d, z + h), P(x + w, y + d, z + h), P(x + w, y + d, z), P(x, y + d, z)], left, side))
    out.append(poly([P(x + w, y + d, z + h), P(x + w, y, z + h), P(x + w, y, z), P(x + w, y + d, z)], right, side))
    out.append(poly([P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], top, topst))
    return ''.join(out)


def top_band(x, y, w, d, z, color, t=0.055):
    """상판 앞쪽 두 모서리에 두르는 나무 띠"""
    out = []
    out.append(poly([P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d - t, z), P(x, y + d - t, z)], color, 'opacity="0.85"'))
    out.append(poly([P(x + w, y + d, z), P(x + w, y, z), P(x + w - t, y, z), P(x + w - t, y + d, z)], color, 'opacity="0.85"'))
    return ''.join(out)


def shadow(x, y, w, d, op=1.0, grow=0.08, blur='soft2'):
    cx, cy = pt(x + w / 2.0, y + d / 2.0, 0)
    rx = (w + d) * U * 0.42 * (1 + grow)
    ry = (w + d) * U * 0.21 * (1 + grow)
    return '<ellipse cx="%s" cy="%s" rx="%s" ry="%s" fill="%s" filter="url(#%s)" opacity="%s"/>' % (
        f(cx), f(cy), f(rx), f(ry), C['shadow'], blur, f(max(0.05, op * 0.95)))


def ell(cx, cy, rx, ry, fill, extra=''):
    return '<ellipse cx="%s" cy="%s" rx="%s" ry="%s" fill="%s"%s/>' % (
        f(cx), f(cy), f(rx), f(ry), fill, (' ' + extra) if extra else '')


def Lq(y1, y2, z1, z2, fill, extra=''):
    return poly([P(0, y1, z1), P(0, y2, z1), P(0, y2, z2), P(0, y1, z2)], fill, extra)


def Rq(x1, x2, z1, z2, fill, extra=''):
    return poly([P(x1, 0, z1), P(x2, 0, z1), P(x2, 0, z2), P(x1, 0, z2)], fill, extra)


# ── 방 구조 ───────────────────────────────────────────────────────────────

def build_floor():
    o = []
    o.append(poly([P(0, ROOM, 0), P(ROOM, ROOM, 0), P(ROOM, ROOM, -0.5), P(0, ROOM, -0.5)], '#cdb492'))
    o.append(poly([P(ROOM, ROOM, 0), P(ROOM, 0, 0), P(ROOM, 0, -0.5), P(ROOM, ROOM, -0.5)], '#c19f79'))
    o.append(quad(0, 0, ROOM, ROOM, 0, 'url(#floorG)'))
    for i in range(0, 10, 2):
        o.append(quad(0, i, ROOM, min(ROOM, i + 1), 0.001, 'rgba(186,146,96,0.13)'))
    for i in range(1, 10):
        o.append(path('M%s L%s' % (P(i, 0, 0), P(i, ROOM, 0)), 'none', C['plank'], 1.1))
        o.append(path('M%s L%s' % (P(0, i, 0), P(ROOM, i, 0)), 'none', C['plank'], 0.9))
    # 벽 밑 접지 그림자
    o.append(poly([P(0, 0, 0), P(ROOM, 0, 0), P(ROOM, 0.55, 0), P(0.55, 0.55, 0)], 'rgba(120,92,60,0.10)', 'filter="url(#blur4)"'))
    o.append(poly([P(0, 0, 0), P(0, ROOM, 0), P(0.55, ROOM, 0), P(0.55, 0.55, 0)], 'rgba(120,92,60,0.09)', 'filter="url(#blur4)"'))
    return ''.join(o)


def build_walls():
    o = []
    o.append(poly([P(0, 0, 0), P(0, ROOM, 0), P(0, ROOM, WALL_H), P(0, 0, WALL_H)], 'url(#wallLG)'))
    o.append(poly([P(0, 0, 0), P(ROOM, 0, 0), P(ROOM, 0, WALL_H), P(0, 0, WALL_H)], 'url(#wallRG)'))
    o.append(poly([P(0, 0, WALL_H), P(0, ROOM, WALL_H), P(0, ROOM, WALL_H + 0.14), P(0, 0, WALL_H + 0.14)], '#f2e4cd'))
    o.append(poly([P(0, 0, WALL_H), P(ROOM, 0, WALL_H), P(ROOM, 0, WALL_H + 0.14), P(0, 0, WALL_H + 0.14)], '#ecdbc1'))
    # 벽 윗면
    o.append(poly([P(0, 0, WALL_H + 0.14), P(0, ROOM, WALL_H + 0.14), P(0.55, ROOM, WALL_H + 0.14), P(0.55, 0, WALL_H + 0.14)], '#f7ecd8'))
    o.append(poly([P(0, 0, WALL_H + 0.14), P(ROOM, 0, WALL_H + 0.14), P(ROOM, 0.55, WALL_H + 0.14), P(0, 0.55, WALL_H + 0.14)], '#f2e3cc'))
    # 걸레받이
    o.append(Lq(0, ROOM, 0, 0.28, 'rgba(226,209,182,0.85)'))
    o.append(Rq(0, ROOM, 0, 0.28, 'rgba(216,196,166,0.8)'))
    # 모서리
    o.append(poly([P(0, 0, 0), P(0.09, 0, 0), P(0, 0.09, 0), P(0, 0.09, WALL_H), P(0.09, 0, WALL_H), P(0.09, 0, 0)], 'rgba(150,120,86,0.10)'))
    o.append(poly([P(0, 0, 0), P(0, ROOM, 0), P(0, ROOM, WALL_H), P(0, 0, WALL_H)], 'url(#wallShadeL)'))
    o.append(poly([P(0, 0, 0), P(ROOM, 0, 0), P(ROOM, 0, WALL_H), P(0, 0, WALL_H)], 'url(#wallShadeR)'))
    return ''.join(o)


def wall_decor():
    o = []
    # ── 왼쪽 벽: 창문 ────────────────────────────────
    y1, y2, z1, z2 = 3.3, 4.95, 1.0, 3.05
    o.append(Lq(y1 - 0.1, y2 + 0.1, z1 - 0.1, z2 + 0.1, '#efdfc7'))
    o.append(Lq(y1, y2, z1, z2, 'url(#glassG)'))
    o.append(Lq(y1, y2, z1 + (z2 - z1) / 2 - 0.05, z1 + (z2 - z1) / 2 + 0.05, '#f9efdd'))
    o.append(Lq(y1 + (y2 - y1) / 2 - 0.05, y1 + (y2 - y1) / 2 + 0.05, z1, z2, '#f9efdd'))
    o.append(Lq(y1, y2, z1, z1 + 0.08, '#f9efdd'))
    o.append(Lq(y1, y2, z2 - 0.08, z2, '#f9efdd'))
    o.append(Lq(y1, y2, z1, z2, 'url(#sunGlow)'))
    # 창턱
    o.append(box(0, y1 - 0.06, z1 - 0.16, 0.26, (y2 - y1) + 0.12, 0.09, '#f6ead6', '#e4d2b6', '#eee0c9'))
    # ── 왼쪽 벽: 페그보드 ────────────────────────────
    y1, y2, z1, z2 = 1.35, 2.95, 1.35, 2.95
    o.append(Lq(y1 - 0.07, y2 + 0.07, z1 - 0.07, z2 + 0.07, '#e6d2b4'))
    o.append(Lq(y1, y2, z1, z2, '#f0dfc4'))
    for i in range(4):
        for j in range(3):
            yy = y1 + 0.2 + i * 0.42
            zz = z1 + 0.3 + j * 0.52
            o.append(ell(*pt(0, yy, zz), 1.5, 1.7, 'rgba(150,116,74,0.30)'))
    o.append(Lq(1.5, 1.95, 2.3, 2.75, '#fff9e8'))
    o.append(Lq(2.05, 2.5, 2.4, 2.8, '#f8e9cb'))
    o.append(Lq(1.62, 2.0, 1.6, 1.95, '#e9f3e6'))
    # ── 왼쪽 벽: 채용 데스크 위 선반 ─────────────────
    y1, y2, zs = 5.5, 7.95, 2.2
    o.append(box(0, y1, zs, 0.46, y2 - y1, 0.1, '#f4e5cc', '#e4d0b1', '#eddbbe'))
    palette = ['#8fae90', '#d9b48a', '#b7c6d8', '#cf9a8f', '#c9c3a0', '#9fb3c8', '#a9b7a0']
    for i, col in enumerate(palette):
        yy = y1 + 0.14 + i * 0.32
        hh = 0.36 + ((i * 5) % 3) * 0.05
        o.append(box(0.04, yy, zs + 0.1, 0.32, 0.22, hh, col, col, col))
    o.append(pot(0.24, 7.55, zs + 0.1, 0.3, 40, '#d98f78'))
    # ── 오른쪽 벽: 지도 핀 보드 ─────────────────────
    x1, x2, z1, z2 = 2.95, 4.95, 1.25, 2.85
    o.append(Rq(x1 - 0.1, x2 + 0.1, z1 - 0.1, z2 + 0.1, '#ddc7a6'))
    o.append(Rq(x1, x2, z1, z2, C['cork']))
    o.append(Rq(x1 + 0.15, x1 + 0.95, z1 + 0.2, z2 - 0.55, 'rgba(122,164,128,0.55)'))
    o.append(Rq(x1 + 1.2, x1 + 1.62, z1 + 0.62, z2 - 0.25, 'rgba(122,164,128,0.5)'))
    o.append(Rq(x1 + 0.45, x1 + 0.8, z2 - 0.55, z2 - 0.15, 'rgba(122,164,128,0.42)'))
    for (px, pz, col) in [(x1 + 0.28, z1 + 0.45, '#d05a4d'), (x1 + 0.66, z1 + 0.32, '#3f7fbf'),
                          (x1 + 1.32, z1 + 0.8, '#d05a4d'), (x1 + 1.6, z1 + 1.0, '#e0a33f'),
                          (x1 + 0.55, z1 + 1.0, '#3f7fbf'), (x1 + 1.05, z1 + 1.15, '#d05a4d')]:
        o.append(ell(*pt(px, 0, pz), 2.6, 3.0, col))
    o.append(Rq(x1 + 1.7, x2 - 0.12, z2 - 0.7, z2 - 0.2, '#fff7e0'))
    # ── 오른쪽 벽: 시계 ──────────────────────────────
    cx, cy = pt(6.05, 0, 2.55)
    o.append(ell(cx, cy, 17, 19.4, '#fbf4e7', 'stroke="#d9c4a4" stroke-width="2.6"'))
    o.append(ell(cx, cy, 12.6, 14.4, '#fffdf6'))
    o.append(sline(cx, cy, cx, cy - 9.6, '#5b6b5f', 1.9))
    o.append(sline(cx, cy, cx + 6.6, cy + 3.4, '#8a9a8e', 1.7))
    o.append('<circle cx="%s" cy="%s" r="1.8" fill="#5b6b5f"/>' % (f(cx), f(cy)))
    # ── 오른쪽 벽: 달력 ──────────────────────────────
    x1, x2, z1, z2 = 7.35, 9.15, 1.3, 2.85
    o.append(Rq(x1 - 0.09, x2 + 0.09, z1 - 0.09, z2 + 0.09, '#e5d1b2'))
    o.append(Rq(x1, x2, z1, z2, '#fffdf4'))
    o.append(Rq(x1, x2, z2 - 0.26, z2, '#e5efe4'))
    for r in range(3):
        for c in range(4):
            o.append(Rq(x1 + 0.14 + c * 0.42, x1 + 0.3 + c * 0.42, z2 - 0.58 - r * 0.34, z2 - 0.45 - r * 0.34, 'rgba(120,140,125,0.26)'))
    o.append(ell(*pt(x1 + 0.62, 0, z2 - 1.0), 4.8, 3.8, 'rgba(207,111,101,0.5)'))
    # ── 오른쪽 벽: 작은 명패 ─────────────────────────
    o.append(Rq(6.4, 7.0, 1.6, 2.5, '#f4f8f1', 'stroke="#cfdccf" stroke-width="1.2"'))
    o.append(ell(*pt(6.7, 0, 2.2), 7.4, 6.6, C['greenP']))
    o.append(path('M %s,%s l 3.4,0 l -3.4,3.4 z' % (f(pt(6.7, 0, 2.2)[0] - 3), f(pt(6.7, 0, 2.2)[1] - 2)), C['green']))
    # ── 왼쪽 벽: 액자 ────────────────────────────────
    o.append(Lq(8.15, 8.95, 2.0, 2.8, '#e8d6bb'))
    o.append(Lq(8.22, 8.88, 2.07, 2.73, '#fbf3e2'))
    o.append(Lq(8.4, 8.7, 2.13, 2.45, 'rgba(126,168,132,0.5)'))
    # ── 왼쪽 벽: 코너 선반 ──────────────────────────
    o.append(box(0, 0.12, 2.1, 0.4, 1.15, 0.08, '#f2e2c9', '#e2cead', '#ecdabd'))
    o.append(box(0.02, 0.2, 2.18, 0.28, 0.26, 0.26, '#d9b48a', '#c39a6e', '#ceaa7e'))
    o.append(pot(0.2, 0.95, 2.18, 0.22, 26, '#d98f78'))
    # ── 오른쪽 벽: 스튜디오 쪽 작은 액자 ─────────────
    o.append(Rq(0.55, 1.35, 1.6, 2.6, '#e5d0b2'))
    o.append(Rq(0.63, 1.27, 1.68, 2.52, '#fbf4e4'))
    o.append(ell(*pt(0.95, 0, 2.1), 9, 8, 'rgba(214,160,120,0.35)'))
    return ''.join(o)


def window_light():
    """창문에서 바닥으로 떨어지는 빛"""
    o = []
    o.append(poly([P(0, 3.3, 0.02), P(0, 4.95, 0.02), P(2.55, 5.45, 0.02), P(2.55, 3.75, 0.02)],
                  'url(#lightBeam)', 'filter="url(#blur6)"'))
    return ''.join(o)


# ── 소품 ─────────────────────────────────────────────────────────────────

def pot(x, y, z, r, h, color='#d2886f', seed=0.0):
    o = []
    hh = h / U * 0.9
    o.append(box(x - r, y - r, z, r * 2, r * 2, hh, color, mix(color, 0.82), mix(color, 0.9)))
    o.append(box(x - r * 0.9, y - r * 0.9, z + hh, r * 1.8, r * 1.8, hh * 0.12, '#6b5a48', '#5b4c3c', '#655544', edge=False))
    tx, ty = pt(x, y, z + hh)
    leaves = [(-0.7, -9, -13, 8.5, '#4f9660'), (0.35, 6, -15, 8.5, '#5da36c'),
              (2.1, -7, -9, 7.5, '#69b078'), (1.5, 8, -8, 7, '#3f8a52')]
    for ang, dx, dy, size, col in leaves:
        ex, ey = tx + (dx + seed) * 0.9, ty + dy - 2
        o.append(sline(tx + dx * 0.35, ty, ex, ey + 2, '#4a8b5b', 1.5))
        o.append(ell(ex, ey, size, size * 0.72, col,
                     'transform="rotate(%s %s %s)"' % (f(ang * 40), f(ex), f(ey))))
    return ''.join(o)


def plant_floor(x, y, scale=1.0):
    o = []
    o.append(shadow(x - 0.3, y - 0.3, 0.6, 0.6, 0.65))
    o.append(box(x - 0.3, y - 0.3, 0, 0.6, 0.6, 0.46, '#e9dfcf', '#d6c8b4', '#e1d5c3'))
    tx, ty = pt(x, y, 0.46)
    for ang, dx, dy, size, col in [(-0.55, -10, -14, 13, '#3f8a52'), (1.35, 11, -13, 13, '#4f9660'),
                                   (2.6, -3, -22, 12, '#69b078'), (0.35, 2, -8, 12, '#579f68')]:
        ex, ey = tx + dx * scale, ty + dy * scale
        o.append(ell(ex, ey, size * scale, size * 0.8 * scale, col,
                     'transform="rotate(%s %s %s)"' % (f(ang * 45), f(ex), f(ey))))
    return ''.join(o)


def mug(x, y, z, color='#f4f7f2'):
    o = []
    px, py = pt(x, y, z)
    o.append('<rect x="%s" y="%s" width="13" height="12" rx="3.4" fill="%s" stroke="rgba(104,78,48,0.28)" stroke-width="0.9"/>' % (
        f(px), f(py - 12), color))
    o.append(path('M%s,%s a5,5 0 0 1 0,9' % (f(px + 13), f(py - 8)), 'none', 'rgba(104,78,48,0.32)', 2.2))
    return ''.join(o)


def papers(x, y, z, w=0.5, d=0.62, n=3):
    o = []
    for i in range(n):
        o.append(box(x + i * 0.02, y + i * 0.03, z + i * 0.045, w, d, 0.045,
                     '#fffdf4' if i % 2 == 0 else '#f7f2e4', '#eae2cf', '#f2ead9'))
    return ''.join(o)


def chair(x, y, facing=1, color='#c9bda6'):
    o = []
    o.append(shadow(x - 0.3, y - 0.3, 0.6, 0.6, 0.45, 0.1))
    o.append(box(x - 0.26, y - 0.26, 0.44, 0.52, 0.52, 0.11, color, '#b6a992', '#c2b5a0'))
    for (dx, dy) in [(-0.22, -0.22), (0.2, -0.22), (-0.22, 0.2), (0.2, 0.2)]:
        o.append(box(x + dx, y + dy, 0, 0.06, 0.06, 0.44, '#a89680', '#9a8871', '#a89680', edge=False))
    if facing > 0:
        o.append(box(x - 0.3, y + 0.16, 0.52, 0.1, 0.1, 0.66, color, '#b6a992', '#c2b5a0'))
    else:
        o.append(box(x + 0.2, y + 0.16, 0.52, 0.1, 0.1, 0.66, color, '#b6a992', '#c2b5a0'))
    return ''.join(o)


def deskmonitor(x, y, z, w, d, h, face='y', dark='#3f4a5c', screen='#9ecfc0'):
    o = []
    o.append(box(x + w * 0.42, y + d * 0.28, z, 0.09, 0.11, 0.13, '#c9c2b4', '#b2ab9d', '#bfb8aa'))
    o.append(box(x + w * 0.2, y + d * 0.34, z + 0.1, w * 0.55, d * 0.42, 0.3, '#8d8b86', '#7c7a75', '#87857f'))
    mz = z + 0.13
    if face == 'y':
        mw, md = w * 0.84, 0.1
        mx, my = x + w * 0.08, y + d * 0.32
        o.append(box(mx, my, mz, mw, md, h, dark, dark, dark))
        o.append(poly([P(mx + 0.05, my + md, mz + 0.06), P(mx + mw - 0.05, my + md, mz + 0.06),
                       P(mx + mw - 0.05, my + md, mz + h - 0.06), P(mx + 0.05, my + md, mz + h - 0.06)], screen))
        o.append(poly([P(mx + 0.1, my + md, mz + h * 0.55), P(mx + mw * 0.42, my + md, mz + h * 0.55),
                       P(mx + mw * 0.42, my + md, mz + h - 0.12), P(mx + 0.1, my + md, mz + h - 0.12)], 'rgba(255,255,255,0.35)'))
    else:
        mw, md = 0.1, d * 0.84
        mx, my = x + w * 0.38, y + d * 0.08
        o.append(box(mx, my, mz, mw, md, h, dark, dark, dark))
        o.append(poly([P(mx + mw, my + 0.05, mz + 0.06), P(mx + mw, my + md - 0.05, mz + 0.06),
                       P(mx + mw, my + md - 0.05, mz + h - 0.06), P(mx + mw, my + 0.05, mz + h - 0.06)], screen))
        o.append(poly([P(mx + mw, my + 0.1, mz + h * 0.55), P(mx + mw, my + md * 0.45, mz + h * 0.55),
                       P(mx + mw, my + md * 0.45, mz + h - 0.12), P(mx + mw, my + 0.1, mz + h - 0.12)], 'rgba(255,255,255,0.32)'))
    return ''.join(o)


def pickle_char(x, y, z=0.0, s=1.0, state='active'):
    cx, cy = pt(x, y, z)
    dots = {'active': '#3fa557', 'meeting': '#5b6bd6', 'away': '#d9a33c', 'waiting': '#9aa89f'}
    o = ['<g transform="translate(%s,%s) scale(%s)">' % (f(cx), f(cy), f(s))]
    o.append('<ellipse cx="0" cy="1" rx="24" ry="6" fill="rgba(80,58,34,0.22)"/>')
    # 팔
    o.append('<path d="M -25,-58 q -11,10 -10,22 q 1,9 9,8 q 7,-1 6,-11 q -1,-12 4,-19 z" fill="url(#bodyG)" stroke="#1f6f36" stroke-width="1.2"/>')
    o.append('<path d="M 25,-58 q 11,10 10,22 q -1,9 -9,8 q -7,-1 -6,-11 q 1,-12 -4,-19 z" fill="url(#bodyG)" stroke="#1f6f36" stroke-width="1.2"/>')
    o.append('<path d="M -26,-78 C -28,-40 -25,-8 0,-4 C 25,-8 28,-40 26,-78 Z" fill="url(#bodyG)"/>')
    # 몸통(피클)
    o.append('<path d="M -27,-66 C -29,-96 -22,-124 0,-124 C 22,-124 29,-96 27,-66 '
             'C 26,-46 16,-40 0,-40 C -16,-40 -26,-46 -27,-66 Z" fill="url(#bodyG)" stroke="#1f6f36" stroke-width="1.4"/>')
    o.append('<ellipse cx="-4" cy="-74" rx="16" ry="24" fill="#ffffff" opacity="0.15"/>')
    # 새싹
    o.append('<path d="M 0,-123 q -2,-13 1,-17" fill="none" stroke="#2f8f45" stroke-width="2.6" stroke-linecap="round"/>')
    o.append('<path d="M 1,-139 q -15,-3 -14,-12 q 11,-4 14,7 z" fill="#6dc07f"/>')
    o.append('<path d="M 1,-137 q 14,-4 15,-13 q -12,-3 -15,8 z" fill="#8ed49b"/>')
    o.append('<ellipse cx="-9.5" cy="-88" rx="4.4" ry="5.2" fill="#17301f"/>')
    o.append('<ellipse cx="9.5" cy="-88" rx="4.4" ry="5.2" fill="#17301f"/>')
    o.append('<circle cx="-10.8" cy="-90.4" r="1.5" fill="#fff"/>')
    o.append('<circle cx="8.2" cy="-90.4" r="1.5" fill="#fff"/>')
    o.append('<ellipse cx="-18" cy="-80" rx="5.4" ry="3.6" fill="#f09aa2" opacity="0.42"/>')
    o.append('<ellipse cx="18" cy="-80" rx="5.4" ry="3.6" fill="#f09aa2" opacity="0.42"/>')
    o.append('<path d="M -5.5,-78 q 5.5,5 11,0" fill="none" stroke="#17301f" stroke-width="2.2" stroke-linecap="round"/>')
    o.append('<path d="M -8,-58 h 16 v 3 h -6 v 3 h 6 v 3 h -16 v -3 h 6 v -3 h -6 z" fill="#ffffff" opacity="0.45"/>')
    o.append('</g>')
    o.append('<circle cx="%s" cy="%s" r="5.4" fill="%s" stroke="#ffffff" stroke-width="2.2"/>' % (
        f(cx + 33 * s), f(cy - 128 * s), dots.get(state, '#3fa557')))
    return ''.join(o)


# ── 존 ───────────────────────────────────────────────────────────────────

def zone_open(zid, label, hit, tone):
    x1, y1, x2, y2 = hit
    o = ['<g class="rzpatch" data-zone="%s">' % zid]
    o.append(poly([P(x1, y1, 0.005), P(x2, y1, 0.005), P(x2, y2, 0.005), P(x1, y2, 0.005)], tone, 'class="rzfill" fill-opacity="0"'))
    o.append(poly([P(x1, y1, 0.006), P(x2, y1, 0.006), P(x2, y2, 0.006), P(x1, y2, 0.006)], '#ffffff',
                  'class="rzedge" fill-opacity="0" stroke="rgba(63,165,87,0)" stroke-width="2"'))
    o.append(poly([P(x1, y1, 0.007), P(x2, y1, 0.007), P(x2, y2, 0.007), P(x1, y2, 0.007)],
                  'rgba(63,165,87,0.001)', 'class="rhit"'))
    o.append('</g>')
    return ''.join(o)


def zone_art_open(zid, label, lx, ly, ax, ay, nolabel=''):
    return ('<g class="rzone" data-zone="%s" data-label="%s" data-lx="%s" data-ly="%s" data-ax="%s" data-ay="%s" '
            '%stabindex="0" role="button" aria-label="%s 구역 열기">' % (zid, label, f(lx), f(ly), f(ax), f(ay), nolabel, label))


def zone_close():
    return '</g>'


def zone_career():
    o = []
    dx, dy, dw, dd, dh = 0.3, 5.55, 2.5, 1.15, 0.78
    o.append(shadow(dx, dy, dw, dd, 1.0))
    o.append(box(dx, dy, 0, dw, dd, 0.11, '#faf3e6', '#d9bd97', '#e7d3b4'))
    o.append(top_band(dx, dy, dw, dd, 0.11, '#c8a074'))
    for (px, py) in [(dx + 0.08, dy + 0.08), (dx + dw - 0.16, dy + 0.08), (dx + 0.08, dy + dd - 0.16), (dx + dw - 0.16, dy + dd - 0.16)]:
        o.append(box(px, py, 0, 0.08, 0.08, 0.7, '#c8a074', '#b08a5f', '#bd956a', edge=False))
    # 모니터 (화면 +x)
    o.append(deskmonitor(dx + 0.35, dy + 0.18, 0.78, 0.8, 0.72, 0.66, face='x', screen='#b4dccb'))
    # 서류·필통·머그
    o.append(papers(dx + 1.55, dy + 0.14, 0.78, 0.62, 0.78, 4))
    o.append(box(dx + 1.62, dy + 0.96, 0.78, 0.24, 0.1, 0.28, '#c9b7a0', '#b7a48c', '#c1af99'))
    o.append(mug(dx + 1.1, dy + 0.98, 0.78))
    o.append(box(dx + 2.05, dy + 0.3, 0.78, 0.36, 0.3, 0.06, '#f6efe1', '#e4dcc9', '#eee7d6', edge=False))
    o.append(box(dx + 2.05, dy + 0.34, 0.84, 0.36, 0.04, 0.3, '#e4ddd0', '#d0c9bc', '#dad3c6', edge=False))
    # 서류함
    o.append(shadow(0.3, 6.95, 1.15, 0.9, 0.9))
    o.append(box(0.32, 6.95, 0, 1.1, 0.86, 1.34, '#e8d9c3', '#cfbeA6'.lower(), '#decfb9'))
    for i in range(3):
        z = 0.16 + i * 0.4
        o.append(box(0.37, 7.0, z, 1.0, 0.05, 0.31, '#f2e7d4', '#d9cbb6', '#e8dbc7', edge=False))
        o.append(box(0.72, 7.03, z + 0.14, 0.24, 0.03, 0.05, '#b9a68c', '#a89478', '#b09c80', edge=False))
    # 바닥 서류 더미
    o.append(box(1.62, 7.15, 0, 0.62, 0.62, 0.18, '#fff8e8', '#e8ddc6', '#f4ebd6'))
    o.append(box(1.68, 7.2, 0.18, 0.6, 0.58, 0.15, '#fdf3e0', '#e6dac2', '#f2e7d2'))
    o.append(box(1.72, 7.24, 0.33, 0.55, 0.52, 0.06, '#f6ecd8', '#e2d6c0', '#eee2ce'))
    # 의자
    o.append(chair(3.15, 6.15, facing=1, color='#c9bda6'))
    # 화분
    o.append(plant_floor(2.7, 8.0, 0.95))
    # 작은 스탠드
    lx, ly = pt(3.35, 7.5, 0)
    o.append(sline(lx, ly, lx, ly - 40, '#b8a488', 2.2))
    o.append('<path d="M %s,%s l -9,-15 l 18,0 z" fill="#f7e3bd" stroke="#e8d2a4" stroke-width="1"/>' % (f(lx), f(ly - 40)))
    return ''.join(o)


def zone_studio():
    o = []
    dx, dy, dw, dd = 0.3, 1.45, 1.35, 1.75
    o.append(shadow(dx, dy, dw, dd, 1.0))
    o.append(box(dx, dy, 0, dw, dd, 0.11, '#faf3e6', '#d9bd97', '#e7d3b4'))
    o.append(top_band(dx, dy, dw, dd, 0.11, '#c8a074'))
    for (px, py) in [(dx + 0.07, dy + 0.07), (dx + dw - 0.15, dy + 0.07), (dx + 0.07, dy + dd - 0.15), (dx + dw - 0.15, dy + dd - 0.15)]:
        o.append(box(px, py, 0, 0.08, 0.08, 0.74, '#c8a074', '#b08a5f', '#bd956a', edge=False))
    o.append(deskmonitor(dx + 0.12, dy + 0.18, 0.8, 1.05, 0.78, 0.66, face='x', screen='#7fa9c9'))
    o.append(box(dx + 1.06, dy + 0.3, 0.8, 0.24, 0.55, 0.05, '#e3ddd0', '#cfc9bb', '#dad4c7', edge=False))
    # 헤드폰
    hx, hy = pt(dx + 1.15, dy + 1.32, 0.9)
    o.append('<path d="M %s,%s a 14,14 0 0 1 28,0" fill="none" stroke="#5b6069" stroke-width="3.6"/>' % (f(hx - 14), f(hy)))
    o.append(ell(hx - 14, hy + 2, 4.8, 6.4, '#5b6069'))
    o.append(ell(hx + 14, hy + 2, 4.8, 6.4, '#5b6069'))
    # 링 라이트
    rx, ry = pt(2.42, 3.15, 0)
    o.append(shadow(2.2, 2.9, 0.5, 0.5, 0.45, 0.1))
    o.append(box(2.34, 3.07, 0, 0.16, 0.16, 0.08, '#b8b2a6', '#a29c90', '#aea89c', edge=False))
    o.append(sline(rx, ry - 4, rx, ry - 54, '#c9c3b6', 3))
    o.append(ell(rx, ry - 74, 30, 30, 'url(#ringGlow)', 'filter="url(#blur6)"'))
    o.append('<circle cx="%s" cy="%s" r="21" fill="none" stroke="#fff8e4" stroke-width="9"/>' % (f(rx), f(ry - 74)))
    o.append('<circle cx="%s" cy="%s" r="21" fill="none" stroke="#f2ddb0" stroke-width="1.6"/>' % (f(rx), f(ry - 74)))
    o.append('<circle cx="%s" cy="%s" r="30" fill="none" stroke="#f2ddb0" stroke-width="1.6"/>' % (f(rx), f(ry - 74)))
    # 카메라 + 삼각대
    cx0, cy0 = pt(3.05, 3.9, 0)
    o.append(shadow(2.7, 3.05, 0.5, 0.5, 0.55, 0.1))
    for ang in (-0.62, 0.0, 0.62):
        ex = cx0 + math.sin(ang) * 24
        o.append(sline(cx0, cy0 - 50, ex, cy0, '#7d7a72', 2.8))
    o.append(ell(cx0, cy0 - 52, 5, 3, '#6c6960'))
    o.append(box(2.9, 3.75, 1.16, 0.3, 0.24, 0.22, '#4b4f58', '#3c4048', '#454a52'))
    o.append(ell(cx0 + 3, cy0 - 56, 8.4, 8.4, '#2f343b'))
    o.append(ell(cx0 + 3, cy0 - 56, 4.8, 4.8, '#8fbbd6'))
    # 소품 상자
    o.append(box(1.6, 3.55, 0, 0.55, 0.46, 0.36, '#e9d8c0', '#d5c1a4', '#dfcdb2'))
    o.append(box(1.67, 3.6, 0.36, 0.4, 0.34, 0.22, '#e2cfb4', '#cdb795', '#d9c5a8'))
    return ''.join(o)


def zone_archive():
    o = []
    sx, sy, sw, sd, sh = 2.95, 0.28, 2.0, 0.78, 2.24
    o.append(shadow(sx, sy, sw, sd, 1.0))
    o.append(box(sx, sy, 0, sw, sd, sh, '#e6d5bd', '#ceb99b', '#dcC8AE'.lower()))
    o.append(box(sx + 0.1, sy + 0.12, 0.1, sw - 0.2, sd - 0.18, sh - 0.2, '#c9b59a', '#b49d80', '#bfa88b', edge=False))
    palette = ['#8fae90', '#d9b48a', '#b7c6d8', '#cf9a8f', '#c9c3a0', '#9fb3c8', '#e3dcc4', '#a9b7a0']
    for row in range(3):
        z = 0.18 + row * 0.66
        o.append(box(sx + 0.08, sy + 0.1, z, sw - 0.16, sd - 0.16, 0.07, '#f0e2ca', '#dccdb2', '#e7d8bf', edge=False))
        n = 5 if row != 1 else 4
        for i in range(n):
            bx = sx + 0.17 + i * 0.36
            hh = 0.38 + ((i * 7 + row * 3) % 4) * 0.05
            col = palette[(i + row * 3) % len(palette)]
            o.append(box(bx, sy + 0.18, z + 0.07, 0.24, sd - 0.34, hh, col, col, col))
    o.append(pot(sx + 0.3, sy + 0.45, sh, 0.22, 36, '#d98f78'))
    o.append(box(sx + 1.15, sy + 0.2, sh, 0.55, 0.3, 0.14, '#f3e6cf', '#e0d0b4', '#eadcc3'))
    # 아카이브 박스
    o.append(shadow(2.95, 1.25, 1.15, 0.85, 0.9))
    o.append(box(2.95, 1.25, 0, 1.0, 0.78, 0.52, '#f0e3ca', '#dbc9ab', '#e7d7ba'))
    o.append(box(3.0, 1.3, 0.52, 0.9, 0.68, 0.07, '#f8eeda', '#e6d7bd', '#f0e3cb', edge=False))
    o.append(box(3.0, 2.05, 0, 0.95, 0.62, 0.44, '#eadAbF'.lower(), '#d5c3a5', '#e0cfb2'))
    o.append(box(3.3, 1.32, 0.24, 0.36, 0.02, 0.16, '#fffaf0', '#e8dcc4', '#f4ead4', edge=False))
    # 세워 둔 지도 롤
    o.append(box(4.15, 1.55, 0, 0.24, 0.24, 0.95, '#d3e2d6', '#bacfc0', '#c8daca'))
    o.append(ell(*pt(4.27, 1.67, 0.95), 4.8, 4.8, '#c3d6c7'))
    return ''.join(o)


def zone_beauty():
    o = []
    tx, ty, tw, td = 7.3, 0.28, 1.65, 1.1
    o.append(shadow(tx, ty, tw, td, 1.0))
    o.append(box(tx, ty, 0, tw, td, 0.12, '#f3e5d3', '#ddc8ae', '#ead8c1'))
    for (px, py) in [(tx + 0.07, ty + 0.07), (tx + tw - 0.15, ty + 0.07), (tx + 0.07, ty + td - 0.15), (tx + tw - 0.15, ty + td - 0.15)]:
        o.append(box(px, py, 0, 0.08, 0.08, 0.64, '#e6d2b8', '#d0b894', '#dcc5a6', edge=False))
    o.append(box(tx + tw * 0.52, ty + 0.12, 0.12, tw * 0.42, td - 0.24, 0.52, '#f4e6d4', '#dfcbb1', '#ead8c1', edge=False))
    for i in range(2):
        o.append(box(tx + tw * 0.57, ty + 0.18, 0.2 + i * 0.23, tw * 0.33, 0.03, 0.16, '#fcf3e6', '#e8d7bd', '#f2e4d0', edge=False))
    # 둥근 거울 + 받침
    mx, my = pt(tx + tw * 0.32, ty + 0.5, 1.68)
    o.append(ell(mx, my, 33, 36, 'rgba(120,92,60,0.16)', 'filter="url(#blur6)"'))
    o.append(ell(mx, my, 29, 32, '#c9a678'))
    o.append(ell(mx, my, 27.2, 30.2, '#e3c69b'))
    o.append(ell(mx, my, 24, 27, 'url(#mirrorG)'))
    o.append('<path d="M %s,%s a 25.5,29.5 0 0 1 14,-20" fill="none" stroke="#ffffff" stroke-width="4.4" opacity="0.55"/>' % (f(mx - 16), f(my - 3)))
    mx0, my0 = pt(tx + tw * 0.32, ty + 0.5, 0.12)
    o.append(sline(mx0, my0, mx, my + 30, '#ddc3a2', 3.4))
    # 화장품
    o.append(box(tx + 0.16, ty + 0.22, 0.12, 0.15, 0.15, 0.3, '#f2cbcb', '#dbaBab'.lower(), '#e7bdbd'))
    o.append(box(tx + 0.36, ty + 0.2, 0.12, 0.13, 0.13, 0.38, '#e8d5b9', '#ceb997', '#dcc7a8'))
    o.append(box(tx + 0.56, ty + 0.24, 0.12, 0.18, 0.18, 0.16, '#f7f0e1', '#e2d8c2', '#efe6d2'))
    bx, by = pt(tx + 1.34, ty + 0.36, 0.24)
    o.append('<rect x="%s" y="%s" width="16" height="19" rx="4" fill="#f0e7d5" stroke="rgba(104,78,48,0.24)" stroke-width="0.8"/>' % (f(bx), f(by)))
    for i, ang in enumerate((-12, 2, 14)):
        o.append(sline(bx + 4 + i * 4, by, bx + 2 + i * 5 + ang * 0.4, by - 21, '#8a7b64', 2.2))
    # 스툴
    o.append(shadow(7.95, 1.75, 0.6, 0.6, 0.55))
    o.append(box(7.7, 1.5, 0, 0.55, 0.55, 0.44, '#e2bab1', '#caa298', '#d6ada3'))
    o.append(box(7.84, 1.64, 0, 0.26, 0.26, 0.1, '#d3a89f', '#bf948b', '#ca9e95'))
    # 화분
    o.append(plant_floor(9.05, 2.2, 0.8))
    return ''.join(o)


def zone_lounge():
    o = []
    # 소파
    sx, sy = 3.15, 6.85
    o.append(shadow(sx, sy, 2.4, 1.35, 1.0))
    o.append(box(sx, sy, 0, 2.4, 0.36, 0.92, C['terraL'], C['terra'], C['terraD']))
    o.append(box(sx, sy + 0.32, 0, 2.4, 1.0, 0.44, C['terraL'], C['terra'], C['terraD']))
    o.append(box(sx + 0.16, sy + 0.36, 0.44, 0.95, 0.3, 0.4, '#faf3e6', '#e8decb', '#f2e9d9'))
    o.append(box(sx + 1.29, sy + 0.36, 0.44, 0.95, 0.3, 0.4, '#faf3e6', '#e8decb', '#f2e9d9'))
    o.append(box(sx - 0.2, sy + 0.12, 0, 0.3, 1.2, 0.66, C['terra'], C['terraD'], C['terraD']))
    o.append(box(sx + 2.3, sy + 0.12, 0, 0.3, 1.2, 0.66, C['terra'], C['terraD'], C['terraD']))
    # 담요
    o.append(box(sx + 0.35, sy + 0.36, 0.44, 0.66, 0.55, 0.06, '#e2ecdc', '#cbdac4', '#d7e3d0', edge=False))
    o.append(box(sx + 0.35, sy + 0.36, 0.44, 0.66, 0.2, 0.02, '#d8e5d2', '#c3d3bd', '#cddcc7', edge=False))
    # 커피 테이블
    o.append(shadow(3.55, 8.3, 1.25, 0.8, 0.9))
    o.append(box(3.55, 8.3, 0.36, 1.25, 0.8, 0.08, '#ead7bc', '#d3bb9a', '#dfc9ac'))
    for (px, py) in [(3.61, 8.36), (4.66, 8.36), (3.61, 8.96), (4.66, 8.96)]:
        o.append(box(px, py, 0, 0.07, 0.07, 0.36, '#d8c0a0', '#c2a988', '#cdb492', edge=False))
    o.append(mug(3.76, 8.48, 0.44, '#f7f1e6'))
    o.append(papers(4.16, 8.44, 0.44, 0.45, 0.52, 2))
    # 지구본
    gx, gy = pt(5.85, 8.85, 0)
    o.append(shadow(5.62, 8.62, 0.45, 0.45, 0.5, 0.1))
    o.append(box(5.72, 8.72, 0, 0.22, 0.22, 0.1, '#cbb89c', '#b7a184', '#c2ad91', edge=False))
    o.append(sline(gx, gy - 8, gx, gy - 48, '#b9a68c', 3))
    o.append('<circle cx="%s" cy="%s" r="23" fill="url(#globeG)"/>' % (f(gx), f(gy - 63)))
    o.append('<path d="M %s,%s a 23,7.5 0 0 0 46,0" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="1.6"/>' % (f(gx - 23), f(gy - 63)))
    o.append('<ellipse cx="%s" cy="%s" rx="23" ry="23" fill="none" stroke="rgba(70,110,135,0.28)" stroke-width="1.3"/>' % (f(gx), f(gy - 63)))
    o.append('<path d="M %s,%s q 8,-10 17,-2 q 4,8 -6,11 q -13,3 -11,-9 z" fill="rgba(108,170,128,0.9)"/>' % (f(gx - 13), f(gy - 76)))
    o.append('<path d="M %s,%s q 9,-4 13,4 q -2,8 -10,5 q -6,-3 -3,-9 z" fill="rgba(108,170,128,0.8)"/>' % (f(gx + 1), f(gy - 55)))
    o.append('<path d="M %s,%s a 23,27 0 0 0 -15,21" fill="none" stroke="rgba(255,255,255,0.5)" stroke-width="3"/>' % (f(gx - 13), f(gy - 80)))
    # 여행가방
    o.append(shadow(4.7, 9.05, 1.05, 0.55, 0.7))
    o.append(box(4.72, 9.05, 0, 0.98, 0.52, 0.64, '#d8a373', '#bd8256', '#c9945f'))
    o.append(box(4.77, 9.08, 0.64, 0.88, 0.46, 0.07, '#e3b284', '#c99262', '#d8a274', edge=False))
    o.append(box(5.12, 9.22, 0.7, 0.18, 0.07, 0.1, '#a8764d', '#91633e', '#9c6b45', edge=False))
    o.append(box(4.77, 9.09, 0.2, 0.88, 0.03, 0.05, '#a8764d', '#91633e', '#9c6b45', edge=False))
    # 저금통 (테이블 위)
    px, py = pt(4.6, 8.6, 0.55)
    o.append('<ellipse cx="%s" cy="%s" rx="12.5" ry="10.5" fill="#f4b6be" stroke="#d98d97" stroke-width="1"/>' % (f(px), f(py - 6)))
    o.append('<ellipse cx="%s" cy="%s" rx="5.4" ry="1.7" fill="#c9787f"/>' % (f(px), f(py - 12.5)))
    o.append('<circle cx="%s" cy="%s" r="1.5" fill="#8f5a60"/>' % (f(px - 4.2), f(py - 6)))
    o.append('<circle cx="%s" cy="%s" r="1.5" fill="#8f5a60"/>' % (f(px + 4.2), f(py - 6)))
    o.append('<ellipse cx="%s" cy="%s" rx="5" ry="2.2" fill="#e3b766" stroke="#c99b45" stroke-width="0.8"/>' % (f(px + 21), f(py - 3)))
    # 우산 꽂이
    o.append(box(6.15, 7.3, 0, 0.32, 0.32, 0.52, '#d2dbd0', '#b9c4b9', '#c6d0c6'))
    o.append(sline(*pt(6.31, 7.41, 0.5), *pt(6.25, 7.35, 1.15), '#8fa08f', 2.4))
    o.append(sline(*pt(6.31, 7.41, 0.5), *pt(6.4, 7.47, 1.1), '#a9b8a6', 2.2))
    return ''.join(o)


def pickle_desk():
    o = []
    dx, dy, dw, dd = 3.9, 4.0, 2.35, 1.05
    o.append(shadow(dx, dy, dw, dd + 0.5, 1.0))
    o.append(chair(5.5, 3.6, facing=1, color='#8fae90'))
    o.append(pickle_char(5.5, 4.02, 0.0, 0.58, 'active'))
    o.append(box(dx, dy, 0, dw, dd, 0.11, '#faf3e6', '#d9bd97', '#e7d3b4'))
    o.append(top_band(dx, dy, dw, dd, 0.11, '#c8a074'))
    for (px, py) in [(dx + 0.08, dy + 0.08), (dx + dw - 0.16, dy + 0.08), (dx + 0.08, dy + dd - 0.16), (dx + dw - 0.16, dy + dd - 0.16)]:
        o.append(box(px, py, 0, 0.08, 0.08, 0.68, '#c8a074', '#b08a5f', '#bd956a', edge=False))
    # 모니터 (왼쪽), 노트북 (오른쪽)
    o.append(deskmonitor(dx + 0.08, dy + 0.12, 0.76, 0.98, 0.52, 0.66, face='y', screen='#9ecfc0'))
    o.append(box(dx + 1.72, dy + 0.42, 0.76, 0.5, 0.42, 0.06, '#eee9dd', '#d5cfc1', '#e1dbce', edge=False))
    o.append(box(dx + 1.72, dy + 0.46, 0.82, 0.5, 0.05, 0.34, '#ded9cc', '#c9c4b7', '#d3cec1', edge=False))
    o.append(mug(dx + 1.38, dy + 0.16, 0.76, '#eef6ee'))
    o.append(papers(dx + 1.15, dy + 0.72, 0.76, 0.42, 0.3, 2))
    _p1 = pt(dx + 1.5, dy + 0.8, 0.78); _p2 = pt(dx + 1.72, dy + 0.72, 0.78)
    o.append(sline(_p1[0], _p1[1], _p2[0], _p2[1], '#9aa7b0', 2.4))
    o.append(box(dx + 0.1, dy + 0.3, 0.12, 0.55, 0.62, 0.3, '#e6d2b4', '#d0b894', '#dcc5a6', edge=False))
    # 스티키 노트 (책상 앞면)
    for i, col in enumerate(['#f7e6a8', '#d9ecd4', '#f6d9d4']):
        o.append(poly([P(dx + 0.4 + i * 0.35, dy + dd - 0.06, 0.44), P(dx + 0.68 + i * 0.35, dy + dd - 0.06, 0.44),
                       P(dx + 0.68 + i * 0.35, dy + dd - 0.06, 0.68), P(dx + 0.4 + i * 0.35, dy + dd - 0.06, 0.68)], col))
    return ''.join(o)


def meeting_spot():
    """회의 테이블 (회의실 탭으로 이어짐)"""
    cx, cy = pt(8.0, 5.45, 0.52)
    o = []
    o.append(shadow(7.35, 4.85, 1.3, 1.2, 0.85))
    # 테이블 다리
    o.append(box(7.9, 5.35, 0, 0.2, 0.2, 0.5, '#cbb79c', '#b7a184', '#c2ad91', edge=False))
    o.append(ell(cx, cy + 3, 34, 17, '#c9ab84'))
    o.append(ell(cx, cy, 34, 17, '#f0e2c9', 'stroke="rgba(104,78,48,0.18)" stroke-width="1"'))
    o.append(ell(cx, cy, 34, 17, 'none', 'stroke="rgba(255,255,255,0.5)" stroke-width="1"'))
    # 컵 두 개
    o.append('<rect x="%s" y="%s" width="11" height="10" rx="3" fill="#f7f2e8" stroke="rgba(104,78,48,0.25)" stroke-width="0.8"/>' % (f(cx - 16), f(cy - 12)))
    o.append('<rect x="%s" y="%s" width="11" height="10" rx="3" fill="#eef5ee" stroke="rgba(104,78,48,0.25)" stroke-width="0.8"/>' % (f(cx + 8), f(cy - 6)))
    # 노트
    o.append(ell(cx + 6, cy + 4, 9, 5, '#fffdf4', 'stroke="rgba(104,78,48,0.16)" stroke-width="0.8"'))
    # 스툴 두 개
    o.append(box(7.35, 4.6, 0, 0.52, 0.52, 0.44, '#dfd2b8', '#c8b99c', '#d6c8ab'))
    o.append(box(8.35, 5.95, 0, 0.52, 0.52, 0.44, '#dfd2b8', '#c8b99c', '#d6c8ab'))
    return ''.join(o)


def extras():
    o = []
    # 피클이 책상 아래 러그
    o.append(quad(3.3, 3.45, 7.0, 5.95, 0.002, '#cfe0c8'))
    o.append(quad(3.44, 3.59, 6.86, 5.81, 0.003, '#dfe9d7'))
    o.append(quad(3.3, 3.45, 7.0, 3.62, 0.0035, '#f6eedc'))
    o.append(quad(3.3, 5.78, 7.0, 5.95, 0.0035, '#f6eedc'))
    o.append(quad(3.3, 3.45, 3.47, 5.95, 0.0035, '#f6eedc'))
    o.append(quad(6.83, 3.45, 7.0, 5.95, 0.0035, '#f6eedc'))
    # 현관 매트
    o.append(quad(7.0, 8.0, 9.0, 9.5, 0.002, '#e5d8c4', 'opacity="0.7"'))
    o.append(quad(7.15, 8.15, 8.85, 9.35, 0.003, '#eee3d2', 'opacity="0.75"'))
    # 화분들
    o.append(plant_floor(8.65, 6.5, 1.2))
    o.append(plant_floor(2.2, 4.5, 0.85))
    o.append(plant_floor(7.05, 3.35, 0.9))
    # 스탠드 조명
    lx, ly = pt(5.55, 1.15, 0)
    o.append(shadow(5.4, 1.0, 0.32, 0.32, 0.4, 0.1))
    o.append(box(5.47, 1.07, 0, 0.16, 0.16, 0.08, '#c9b79c', '#b3a189', '#bfae95', edge=False))
    o.append(sline(lx, ly - 6, lx, ly - 66, '#b8a488', 2.6))
    o.append('<path d="M %s,%s l -15,-23 l 30,0 z" fill="#f8e5c1" stroke="#e8d2a4" stroke-width="1"/>' % (f(lx), f(ly - 66)))
    o.append('<circle cx="%s" cy="%s" r="10" fill="#ffe9b8" opacity="0.5" filter="url(#blur6)"/>' % (f(lx), f(ly - 80)))
    # 출입구 벤치
    o.append(shadow(8.2, 8.4, 1.35, 0.6, 0.75))
    o.append(box(8.2, 8.4, 0, 1.35, 0.55, 0.42, '#e6d2b4', '#d0b894', '#dcc5a6'))
    for (px, py) in [(8.27, 8.47), (9.42, 8.47), (8.27, 8.82), (9.42, 8.82)]:
        o.append(box(px, py, 0, 0.08, 0.08, 0.42, '#c8a074', '#b08a5f', '#bd956a', edge=False))
    o.append(box(8.45, 8.55, 0.42, 0.42, 0.3, 0.1, '#f7f0e1', '#e3dac7', '#eee5d3', edge=False))
    o.append(box(8.95, 8.53, 0.42, 0.38, 0.28, 0.09, '#dfe9d8', '#cbd8c4', '#d6e1ce', edge=False))
    # 택배 상자 더미
    o.append(shadow(6.7, 9.1, 0.95, 0.65, 0.6))
    o.append(box(6.7, 9.1, 0, 0.62, 0.5, 0.42, '#e8d5b6', '#d3bd99', '#dfcaa8'))
    o.append(box(6.74, 9.14, 0.42, 0.54, 0.42, 0.3, '#eddcc0', '#d8c4a3', '#e4d1b1'))
    o.append(box(6.9, 9.2, 0.72, 0.3, 0.26, 0.18, '#e2cfae', '#cdb894', '#dac5a4'))
    # 코트 랙 (출입구)
    kx, ky = pt(9.3, 7.4, 0)
    o.append(shadow(9.15, 7.25, 0.3, 0.3, 0.4, 0.1))
    o.append(sline(kx, ky, kx, ky - 74, '#b8a488', 2.8))
    o.append(sline(kx - 10, ky - 74, kx + 10, ky - 74, '#b8a488', 2.4))
    o.append('<path d="M %s,%s q -7,-14 -1,-22 q 6,-8 12,0 q 6,8 -1,22 z" fill="#cbd8cc" stroke="rgba(104,78,48,0.15)" stroke-width="0.8"/>' % (f(kx - 8), f(ky - 56)))
    return ''.join(o)


# ── 조립 ──────────────────────────────────────────────────────────────────

DEFS = '''
<defs>
  <linearGradient id="wallLG" x1="0" y1="0" x2="0.3" y2="1">
    <stop offset="0" stop-color="#fef9f0"/><stop offset="1" stop-color="#f4e7d5"/>
  </linearGradient>
  <linearGradient id="wallRG" x1="1" y1="0" x2="0.65" y2="1">
    <stop offset="0" stop-color="#fbf2e4"/><stop offset="1" stop-color="#ecddc6"/>
  </linearGradient>
  <linearGradient id="wallShadeL" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#ffffff" stop-opacity="0.30"/><stop offset="1" stop-color="#d8c2a4" stop-opacity="0.20"/>
  </linearGradient>
  <linearGradient id="wallShadeR" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#ffffff" stop-opacity="0.24"/><stop offset="1" stop-color="#c9b092" stop-opacity="0.26"/>
  </linearGradient>
  <linearGradient id="floorG" x1="0.1" y1="0" x2="0.45" y2="1">
    <stop offset="0" stop-color="#f2e0c4"/><stop offset="0.45" stop-color="#ecd6b4"/><stop offset="1" stop-color="#e2c8a2"/>
  </linearGradient>
  <linearGradient id="glassG" x1="0" y1="0" x2="0.2" y2="1">
    <stop offset="0" stop-color="#e2f2f3"/><stop offset="0.5" stop-color="#eef8f5"/><stop offset="1" stop-color="#d3e8e7"/>
  </linearGradient>
  <linearGradient id="sunGlow" x1="0.1" y1="0" x2="0.7" y2="1">
    <stop offset="0" stop-color="#fff9e4" stop-opacity="0.8"/><stop offset="1" stop-color="#fff9e4" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="lightBeam" x1="0" y1="0.2" x2="1" y2="0.7">
    <stop offset="0" stop-color="#fff6dc" stop-opacity="0.55"/><stop offset="1" stop-color="#fff6dc" stop-opacity="0"/>
  </linearGradient>
  <linearGradient id="mirrorG" x1="0.1" y1="0" x2="0.9" y2="1">
    <stop offset="0" stop-color="#f8fcfb"/><stop offset="0.45" stop-color="#e9f2f1"/><stop offset="1" stop-color="#d8e5e5"/>
  </linearGradient>
  <radialGradient id="globeG" cx="0.35" cy="0.3" r="0.75">
    <stop offset="0" stop-color="#afd6e8"/><stop offset="0.6" stop-color="#82b7d2"/><stop offset="1" stop-color="#6195b5"/>
  </radialGradient>
  <radialGradient id="ringGlow" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0" stop-color="#fff3cf" stop-opacity="0.9"/><stop offset="1" stop-color="#fff3cf" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="bodyG" x1="0.2" y1="0" x2="0.8" y2="1">
    <stop offset="0" stop-color="#8ad79d"/><stop offset="0.45" stop-color="#57b96c"/><stop offset="1" stop-color="#2f8f45"/>
  </linearGradient>
  <radialGradient id="roomLight" cx="0.5" cy="0.2" r="0.8">
    <stop offset="0" stop-color="#fffaf0" stop-opacity="0.9"/><stop offset="1" stop-color="#fffaf0" stop-opacity="0"/>
  </radialGradient>
  <filter id="soft" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="5"/></filter>
  <filter id="soft2" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="3.2"/></filter>
  <filter id="blur4" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4"/></filter>
  <filter id="blur6" x="-45%" y="-45%" width="190%" height="190%"><feGaussianBlur stdDeviation="7"/></filter>
</defs>
'''

ZONES = [
    # lxy = 라벨을 놓을 바닥 좌표, lo = 화면에서 위로 띄울 px
    dict(key='studio', label='🎬 쇼츠 스튜디오', order=1, build=zone_studio,
         hit=(0.2, 1.1, 3.4, 4.25), tone='#e8f0ea', lxy=(1.35, 2.55), lo=(0, -96)),
    dict(key='archive', label='🗺️ 지도·생활정리', order=2, build=zone_archive,
         hit=(2.85, 0.18, 5.15, 2.4), tone='#f1e9d9', lxy=(3.85, 0.85), lo=(0, -46)),
    dict(key='career', label='💼 채용·커리어', order=3, build=zone_career,
         hit=(0.18, 5.35, 3.6, 8.45), tone='#e6eee5', lxy=(1.55, 6.95), lo=(0, -84)),
    dict(key='beauty', label='💄 뷰티·일정', order=4, build=zone_beauty,
         hit=(6.9, 0.18, 9.45, 2.55), tone='#f8e9e5', lxy=(7.55, 0.85), lo=(0, -66)),
    dict(key='lounge', label='✈️ 여행·쇼핑·수익화', order=9, build=zone_lounge,
         hit=(2.9, 6.6, 6.6, 9.3), tone='#f6ece2', lxy=(4.05, 7.55), lo=(0, -58)),
    dict(key='desk', label='🟢 피클이의 데스크', order=6, build=pickle_desk, nolabel=True,
         hit=(3.75, 3.1, 6.55, 5.5), tone='#e7f0e6', lxy=(5.5, 3.7), lo=(0, -128)),
    dict(key='meeting', label='🗣️ 회의 테이블', order=5, build=meeting_spot,
         hit=(7.2, 4.5, 8.95, 6.6), tone='#ece9dc', lxy=(8.0, 5.5), lo=(0, -46), tab='meeting'),
]


def zone_center(hit):
    x1, y1, x2, y2 = hit
    return pt((x1 + x2) / 2.0, (y1 + y2) / 2.0, 0)


def build():
    body = []
    body.append('<g class="floor">%s</g>' % build_floor())
    body.append('<g class="walls">%s</g>' % build_walls())
    rt = sorted(ZONES, key=lambda z: z['order'])
    for z in rt:
        cx, cy = zone_center(z['hit'])
        z['ax'], z['ay'] = cx, cy
        lx0, ly0 = pt(z['lxy'][0], z['lxy'][1], 0)
        z['lx'], z['ly'] = lx0 + z['lo'][0], ly0 + z['lo'][1]
    # 1) 구역 바닥 패치 (모두 먼저 깔아 서로 덮지 않게)
    body.append('<g class="patches">%s</g>' % ''.join(
        zone_open(z['key'], z['label'], z['hit'], z['tone']) for z in rt))
    body.append('<g class="lightbeam">%s</g>' % window_light())
    body.append('<g class="decor">%s</g>' % wall_decor())
    body.append('<g class="extras">%s</g>' % extras())
    # 2) 실제 가구
    for z in rt:
        body.append(zone_art_open(z['key'], z['label'], z['lx'], z['ly'], z['ax'], z['ay'],
                                  'data-nolabel="1" ' if z.get('nolabel') else ''))
        body.append('<g class="rart">%s</g>' % z['build']())
        body.append(zone_close())

    svg = (
        '<svg class="room-svg" viewBox="0 0 1000 610" xmlns="http://www.w3.org/2000/svg" role="img" '
        'aria-label="피클이의 아이소메트릭 비서실 — 다섯 구역을 누르면 대시보드로 이동합니다">'
        + DEFS
        + '<ellipse cx="500" cy="330" rx="480" ry="255" fill="url(#roomLight)"/>'
        + ''.join(body)
        + '</svg>'
    )
    return svg


MARK_START = '<!-- ROOM:START -->'
MARK_END = '<!-- ROOM:END -->'


def main():
    here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    svg = build()
    with open(os.path.join(here, 'room.svg'), 'w', encoding='utf-8') as fp:
        fp.write(svg)
    print('room.svg:', len(svg), 'bytes')
    if '--inject' in sys.argv:
        idx = os.path.join(here, 'index.html')
        html = open(idx, encoding='utf-8').read()
        if MARK_START in html and MARK_END in html:
            pre, rest = html.split(MARK_START, 1)
            _, post = rest.split(MARK_END, 1)
            open(idx, 'w', encoding='utf-8').write(pre + MARK_START + '\n' + svg + '\n' + MARK_END + post)
            print('injected into index.html')
        else:
            print('!! markers not found')


if __name__ == '__main__':
    main()
