"""ตัดภาพ UI จาก assets/ui/*_sheet.png เป็นไฟล์ PNG โปร่งใสทีละชิ้น ลง public/ui/ + ทำไอคอนแอป
ใช้: python tools/slice-ui.py   (ต้องมี Pillow, numpy, scipy)

วิธีลบพื้นหลังขาว
  - ปุ่ม/แสตมป์/ไอเทมรางวัล: flood-fill จากขอบภาพ เอาเฉพาะพิกเซล "ขาว/เทาอ่อนมาก" ที่ต่อกับขอบ (ไม่แตะสีครีมด้านในปุ่ม)
  - ไอเทมโซน (มีแสงเรืองทอง): ใช้ color-to-alpha (ถอดสีขาวออก) ให้แสงเรืองจางลงโปร่งใสแทนเป็นกล่องเหลือง
แบ่งชิ้นด้วยกริด แต่ crop ตามขอบของชิ้นจริง (รวมแสงวิบวับที่อยู่ในช่องเดียวกัน)
"""
import os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'assets', 'ui')
OUT = os.path.join(ROOT, 'public', 'ui')
os.makedirs(OUT, exist_ok=True)

# (ไฟล์, แถว, คอลัมน์, วิธีลบพื้น, ชื่อชิ้นเรียงจากซ้ายบนไปขวาล่าง; None = ไม่ใช้)
SHEETS = [
    ('buttons_sheet.png', 3, 3, 'flood', [
        'btn_wood', 'btn_green', 'btn_orange',
        'icon_camera', 'icon_chest', 'icon_book',
        'icon_map', 'icon_settings', 'icon_back']),
    ('rewards_sheet.png', 3, 3, 'flood', [
        'reward_binoculars', 'reward_tent', 'reward_coffee_set',
        'reward_lantern', 'reward_hat', 'reward_paddle',
        'reward_hornbill_trophy', 'reward_medal', 'reward_journal']),
    ('zone_items_sheet.png', 2, 3, 'alpha', [
        'zone_coffee_branch', 'zone_paw_pendant', 'zone_flower_wreath',
        'zone_atv', 'zone_paddle', 'zone_feather']),
    # แสตมป์: แถว1 กาแฟ ช้าง ดอกไม้ / แถว2 (สำรอง) ATV(กลาง) / แถว3 แคนู ดาว ; ที่ซ้ำ/เกินเก็บเป็น spare_*
    # กรอบการ์ดสมุดภาคสนาม: ปกติ / ทอง (แสงเรืองถูกตัดออก) / ล็อก (ลบเงาคนออก) / ป้ายชื่อไม้
    ('card_frames.png', 2, 2, 'flood', ['card_normal', 'card_gold', 'card_locked', 'card_name']),
    ('stamps_sheet.png', 3, 3, 'flood', [
        'stamp_coffee', 'stamp_elephant', 'stamp_flower',
        'spare_flower', 'stamp_atv', 'spare_hornbill',
        'spare_atv', 'stamp_canoe', 'stamp_star']),
]


def near_white(rgb, tol, sat=22):
    # ขาว/เทาอ่อน: ทุกช่องสูง และสีไม่จัด (ต่างกันระหว่างช่องน้อย)
    mn = rgb.min(axis=2).astype(int)
    mx = rgb.max(axis=2).astype(int)
    return (mn >= 255 - tol) & ((mx - mn) <= sat)


def remove_flood(im, tol=34, sat=22):
    rgb = np.array(im.convert('RGB'))
    bg = near_white(rgb, tol, sat)
    lab, _ = ndi.label(bg)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    sizes = ndi.sum(bg, lab, range(1, lab.max() + 1))
    big = [i + 1 for i, sz in enumerate(sizes) if sz > 1500]       # ช่องขาวก้อนใหญ่ที่ถูกล้อมไว้ (เช่น ในสายกล้องส่องทางไกล) ก็ลบด้วย
    bgc = np.isin(lab, list(border) + big)
    bgc = ndi.binary_dilation(bgc, iterations=1) & near_white(rgb, tol + 26, max(sat, 22))   # กินขอบเทาจางๆ รอบชิ้น 1px
    fg = ~bgc
    fg = ndi.binary_opening(fg, iterations=1) | ndi.binary_erosion(fg, iterations=2)  # ตัดเศษเงาเส้นบาง
    alpha = ndi.gaussian_filter(fg.astype(float), 0.8)                                # ขอบนุ่ม
    a = (np.clip(alpha, 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(np.dstack([rgb, a]), 'RGBA')


def remove_alpha(im):
    rgb = np.array(im.convert('RGB')).astype(float)
    d = (255 - rgb.min(axis=2)) / 255.0          # ยิ่งเข้มยิ่งทึบ
    a = np.clip((d - 0.03) * 1.8, 0, 1)
    a_safe = np.maximum(a, 1e-3)[..., None]
    out = np.clip((rgb - 255 * (1 - a[..., None])) / a_safe, 0, 255)   # ถอดสีขาวที่ผสมอยู่ออก
    return Image.fromarray(np.dstack([out.astype(np.uint8), (a * 255).astype(np.uint8)]), 'RGBA')


def clean_locked(rgba):
    # การ์ดล็อกต้นฉบับมีเงาคนวาดมาด้วย → ลบเงาให้เหลือพื้นไม้เรียบ (ใส่เงาสัตว์ตัวนั้นด้วย CSS แทน) เก็บกุญแจไว้
    a = np.array(rgba)
    rgb = a[..., :3].astype(int)
    lum = rgb.sum(axis=2) / 3
    win = np.zeros(lum.shape, bool); win[585:895, 120:410] = True            # ช่องภาพของการ์ดล็อกในชีต
    dark = win & (lum < 62)                                                    # เงาคือส่วนที่เข้มกว่าพื้นช่อง
    dark = ndi.binary_dilation(dark, iterations=3) & win                       # กินขอบเงาที่เป็นไล่สีด้วย
    bright = (lum > 105) & win
    holes = ndi.binary_fill_holes(bright) & ~bright                            # ช่องเล็กๆ ในตัวกุญแจ = รูกุญแจ (เข้มเหมือนเงา) ต้องเก็บไว้
    hl, hn = ndi.label(holes)
    for k in range(1, hn + 1):
        if (hl == k).sum() < 1200:
            dark[hl == k] = False
    bgcol = np.median(rgb[win & (lum >= 62) & (lum < 95)].reshape(-1, 3), axis=0)
    a[..., :3][dark] = bgcol.astype(np.uint8)
    return Image.fromarray(a, 'RGBA')


def crop_cell(rgba, r, c, rows, cols):
    h, w = rgba.size[1], rgba.size[0]
    y0, y1, x0, x1 = r * h // rows, (r + 1) * h // rows, c * w // cols, (c + 1) * w // cols
    cell = rgba.crop((x0, y0, x1, y1))
    a = np.array(cell)[..., 3]
    # ตัดเศษแสงจางๆ ที่ไม่ใช่ตัวชิ้น: เอากลุ่มก้อนที่ใหญ่ที่สุด + ก้อนที่อยู่ใกล้ (แสงวิบวับ)
    solid = a > 40
    solid = ndi.binary_dilation(solid, iterations=14)
    lab, n = ndi.label(solid)
    if n == 0:
        return None
    sizes = ndi.sum(solid, lab, range(1, n + 1))
    keep = lab == (1 + int(np.argmax(sizes)))
    keep = ndi.binary_dilation(keep, iterations=10)
    arr = np.array(cell)
    arr[..., 3] = np.where(keep, arr[..., 3], 0)
    ys, xs = np.where(arr[..., 3] > 8)
    pad = 4
    box = (max(xs.min() - pad, 0), max(ys.min() - pad, 0), min(xs.max() + pad + 1, arr.shape[1]), min(ys.max() + pad + 1, arr.shape[0]))
    return Image.fromarray(arr).crop(box)


def main():
    count = 0
    for fname, rows, cols, mode, names in SHEETS:
        im = Image.open(os.path.join(SRC, fname))
        rgba = remove_flood(im) if mode == 'flood' else remove_alpha(im)
        if fname == 'card_frames.png':
            rgba = clean_locked(rgba)
            gold = remove_flood(im, 56, 255)                       # การ์ดทอง: ตัดแสงเรืองจางๆ รอบกรอบทิ้งด้วย (ใช้เกณฑ์หลวมกว่า)
            gx = im.size[0] // 2
            rgba.paste(gold.crop((gx, 0, im.size[0], im.size[1] // 2)), (gx, 0))
        for i, name in enumerate(names):
            r, c = divmod(i, cols)
            piece = crop_cell(rgba, r, c, rows, cols)
            if piece is None:
                print('! ว่าง:', name); continue
            piece.save(os.path.join(OUT, name + '.png'), optimize=True)
            count += 1
            print(f'{name:26s} {piece.size[0]}x{piece.size[1]}')
    print('ชิ้นทั้งหมด', count)

    # หน้าปก + โลโก้ (โลโก้ลบพื้นขาวด้วย flood)
    cover = Image.open(os.path.join(SRC, 'cover.png')).convert('RGB')
    cover.save(os.path.join(OUT, 'cover.jpg'), quality=86, optimize=True)   # ภาพถ่ายไม่ต้องโปร่งใส → jpg เบากว่า png มาก
    logo = remove_flood(Image.open(os.path.join(SRC, 'logo.png')))
    logo = crop_cell(logo, 0, 0, 1, 1)
    logo.thumbnail((768, 768), Image.LANCZOS)
    logo.save(os.path.join(OUT, 'logo.png'), optimize=True)
    print('logo', logo.size)

    # ไอคอนแอป: icon.png (1024) ย่อเป็น 180 / 192 / 512 (พื้นทึบ ไม่โปร่งใส — iOS ไม่รองรับโปร่งใสในไอคอน)
    icon = Image.open(os.path.join(SRC, 'icon.png')).convert('RGB')
    for s in (180, 192, 512):
        icon.resize((s, s), Image.LANCZOS).save(os.path.join(OUT, f'icon-{s}.png'), optimize=True)
    print('icons 180/192/512')


if __name__ == '__main__':
    main()
