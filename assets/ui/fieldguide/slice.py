import sys, json
from PIL import Image, ImageFilter, ImageDraw
import numpy as np
from scipy import ndimage

src = sys.argv[1] if len(sys.argv)>1 else 'mockup.png'
out = sys.argv[2] if len(sys.argv)>2 else 'out'
im = Image.open(src).convert('RGB')
W,H = im.size
# coordinates measured on a 768x1376 mockup; scale if the file is bigger
sx, sy = W/768, H/1376
A = np.array(im).astype(int)
paper = np.array([244,229,198])

def cut(name, cx, cy, bw, bh, th=60, wood=False):
    x0,y0 = int((cx-bw/2)*sx), int((cy-bh/2)*sy)
    x1,y1 = int((cx+bw/2)*sx), int((cy+bh/2)*sy)
    sub = A[y0:y1, x0:x1]
    if wood:
        m = (sub[:,:,0]-sub[:,:,2]) > 64
        m = ndimage.binary_closing(m, iterations=3)
        m = ndimage.binary_fill_holes(m)
        m = ndimage.binary_opening(m, iterations=7)
        ys,xs = np.where(m)
        rr = Image.new('L', (m.shape[1], m.shape[0]), 0)
        ImageDraw.Draw(rr).rounded_rectangle((xs.min()+4, ys.min()+1, xs.max()-1, ys.max()-3), radius=int(17*sx), fill=255)
        m = np.array(rr) > 127
    else:
        m = np.abs(sub-paper).sum(2) > th
        m = ndimage.binary_closing(m, iterations=2)
    lab,_ = ndimage.label(m)
    c = lab[(y1-y0)//2, (x1-x0)//2]
    m = ndimage.binary_fill_holes(lab==c)
    m = ndimage.binary_erosion(m, iterations=1)
    ys,xs = np.where(m)
    bx0,by0,bx1,by1 = xs.min(), ys.min(), xs.max()+1, ys.max()+1
    alpha = Image.fromarray((m*255).astype('uint8')).filter(ImageFilter.GaussianBlur(0.8))
    rgba = im.crop((x0,y0,x1,y1)).convert('RGBA'); rgba.putalpha(alpha)
    rgba = rgba.crop((bx0,by0,bx1,by1))
    rgba.save(f'{out}/{name}.png')
    return dict(x=(x0+bx0)/W, y=(y0+by0)/H, w=(bx1-bx0)/W, h=(by1-by0)/H)

layout = {}
cols = [193, 378, 561]; rows = [456, 702, 940]
names = [['elephant','gaur','tiger'],['hornbill','deer','macaque'],['takong','locked_a','locked_b']]
for r,cy in enumerate(rows):
    for c,cx in enumerate(cols):
        layout[names[r][c]] = cut('card_'+names[r][c], cx, cy, 190, 220, wood=True)
x0,y0,x1,y1 = [int(v) for v in (70*sx,212*sy,200*sx,366*sy)]
sub = A[y0:y1,x0:x1]
white = (sub.min(2) > 238) & ((sub[:,:,0]-sub[:,:,2]) < 22)
m = ndimage.binary_closing(white, iterations=2)
lab,_ = ndimage.label(m); sizes = ndimage.sum(m, lab, range(1,lab.max()+1))
m = ndimage.binary_fill_holes(lab == (np.argmax(sizes)+1))
ys,xs = np.where(m)
st = im.crop((x0,y0,x1,y1)).convert('RGBA'); st.putalpha(Image.fromarray((m*255).astype('uint8')).filter(ImageFilter.GaussianBlur(0.7)))
st = st.crop((xs.min(),ys.min(),xs.max()+1,ys.max()+1)); st.save(f'{out}/sticker_hekzgo.png')
layout['sticker'] = dict(x=(x0+xs.min())/W, y=(y0+ys.min())/H, w=st.width/W, h=st.height/H)

# progress bar: branch without its green fill
bx0,by0,bx1,by1 = [int(v) for v in (148*sx, 236*sy, 632*sx, 322*sy)]
bar = im.crop((bx0,by0,bx1,by1)).convert('RGBA')
b = np.array(bar).astype(int)
groove = np.median(A[int(276*sy):int(279*sy), int(360*sx):int(420*sx)].reshape(-1,3),0)
g = (b[:,:,1] > b[:,:,0]+15) & (b[:,:,1] > b[:,:,2]+15)
yy = np.arange(b.shape[0])[:,None]; xx = np.arange(b.shape[1])[None,:]
band = (yy > (264-236)*sy) & (yy < (290-236)*sy) & (xx < (320-148)*sx)
fill = g & band
fill = ndimage.binary_dilation(fill, iterations=2) & band
b[fill,:3] = groove
R,G,B_ = b[:,:,0],b[:,:,1],b[:,:,2]
m = ((R-B_) > 64) & (R < 215) | ((G > R+10) & (G > B_+30))
beak = (R > 190) & (B_ < 120) & (xx < (205-148)*sx) & (yy < (272-236)*sy)
m = ndimage.binary_closing(m, iterations=2); m = ndimage.binary_fill_holes(m)
m = ndimage.binary_opening(m, iterations=1) & ~ndimage.binary_dilation(beak, iterations=3)
lab,_ = ndimage.label(m); sizes = ndimage.sum(m, lab, range(1,lab.max()+1))
keep = np.isin(lab, [i+1 for i,s in enumerate(sizes) if s > 60])
b[:,:,3] = (ndimage.binary_erosion(keep)*255)
Image.fromarray(b.astype('uint8')).filter(ImageFilter.SMOOTH).save(f'{out}/progress_branch.png')
layout['progress_branch'] = dict(x=bx0/W, y=by0/H, w=(bx1-bx0)/W, h=(by1-by0)/H)
# groove (where the fill goes), relative to the branch image
layout['progress_groove'] = dict(x=(156-148)/(632-148), y=(268-236)/(322-236), w=(612-156)/(632-148), h=(285-268)/(322-236))

# star (from tiger card) and back button
x0,y0,x1,y1 = [int(v) for v in (550*sx,508*sy,585*sx,542*sy)]
sub = A[y0:y1,x0:x1]
m = (sub[:,:,0] > 175) & (sub[:,:,2] < 100) & (sub[:,:,1] > 110)
lab,_ = ndimage.label(m); sizes = ndimage.sum(m, lab, range(1,lab.max()+1))
m = ndimage.binary_dilation(ndimage.binary_fill_holes(lab == (np.argmax(sizes)+1)), iterations=1)
ys,xs = np.where(m)
st = im.crop((x0,y0,x1,y1)).convert('RGBA'); st.putalpha(Image.fromarray((m*255).astype('uint8')).filter(ImageFilter.GaussianBlur(0.6)))
st = st.crop((xs.min(),ys.min(),xs.max()+1,ys.max()+1)); st.save(f'{out}/star.png')
layout['star'] = dict(x=(x0+xs.min())/W, y=(y0+ys.min())/H, w=st.width/W, h=st.height/H)
x0,y0,x1,y1 = [int(v) for v in (40*sx,1228*sy,146*sx,1334*sy)]
btn = im.crop((x0,y0,x1,y1)).convert('RGBA')
mk = Image.new('L', btn.size, 0); ImageDraw.Draw(mk).ellipse((1,1,btn.size[0]-2,btn.size[1]-2), fill=255)
btn.putalpha(mk.filter(ImageFilter.GaussianBlur(0.8))); btn.save(f'{out}/btn_back.png')
layout['btn_back'] = dict(x=x0/W, y=y0/H, w=(x1-x0)/W, h=(y1-y0)/H)
json.dump(layout, open(f'{out}/layout.json','w'), indent=1)
print(json.dumps(layout, indent=1))

# ---- extra cards built from the slices ----
star = Image.open(f'{out}/star.png')
def window_box(card):
    a = np.array(card).astype(int)
    h,w = a.shape[:2]
    inner = (a[:,:,0]-a[:,:,2]) < 45
    inner[:, :int(w*0.08)] = False; inner[:, int(w*0.92):] = False
    inner[:int(h*0.04)] = False; inner[int(h*0.80):] = False
    inner = ndimage.binary_opening(inner, iterations=3)
    ys,xs = np.where(inner)
    return xs.min(), ys.min(), xs.max()+1, ys.max()+1
ref = Image.open(f'{out}/card_tiger.png')
sbx = layout['star']; tg = layout['tiger']
star_pos = (int((sbx['x']-tg['x'])*W), int((sbx['y']-tg['y'])*H))
layout['star_in_card'] = dict(x=star_pos[0]/ref.width, y=star_pos[1]/ref.height, w=star.width/ref.width, h=star.height/ref.height)
# elephant card had no star: add one at the same spot as the others
el = Image.open(f'{out}/card_elephant.png'); el.alpha_composite(star, star_pos); el.save(f'{out}/card_elephant.png')
# gibbon card = elephant frame + new portrait in the window
if len(sys.argv) > 3:
    por = Image.open(sys.argv[3]).convert('RGBA')
    pw,ph = por.size; por = por.crop((int(pw*.12), int(ph*.1), int(pw*.88), int(ph*.86)))
    card = Image.open(f'{out}/card_elephant.png')
    wx0,wy0,wx1,wy1 = window_box(Image.open(f'{out}/card_hornbill.png'))
    ww,wh = wx1-wx0, wy1-wy0
    s_ = max(ww/por.width, wh/por.height)
    p = por.resize((int(por.width*s_)+1, int(por.height*s_)+1), Image.LANCZOS)
    p = p.crop(((p.width-ww)//2, (p.height-wh)//2, (p.width-ww)//2+ww, (p.height-wh)//2+wh))
    mk = Image.new('L', (ww,wh), 0); ImageDraw.Draw(mk).rounded_rectangle((0,0,ww-1,wh-1), radius=int(12*sx), fill=255)
    card.paste(p, (wx0,wy0), mk); card.save(f'{out}/card_gibbon.png')
# generic locked card: silhouette removed, lock kept
lk = Image.open(f'{out}/card_locked_a.png'); a = np.array(lk).astype(int)
wx0,wy0,wx1,wy1 = window_box(lk)
win = a[wy0:wy1, wx0:wx1, :3]
lum = win.mean(2)
gold = (win[:,:,0] > 110) & ((win[:,:,0]-win[:,:,2]) > 50)
gold = ndimage.binary_dilation(ndimage.binary_fill_holes(ndimage.binary_closing(gold, iterations=3)), iterations=2)
bg = np.median(win[(lum > np.percentile(lum, 60)) & ~gold].reshape(-1,3), 0)
dark = (lum < np.percentile(lum, 55)) & ~gold
noise = np.random.default_rng(1).normal(0, 4, win.shape)
win2 = np.where(dark[:,:,None], bg + noise, win)
from scipy.ndimage import gaussian_filter
soft = gaussian_filter(dark.astype(float), 2)[:,:,None]
win2 = win*(1-soft) + (bg+noise)*soft
win2[gold] = win[gold]
a[wy0:wy1, wx0:wx1, :3] = np.clip(win2, 0, 255)
Image.fromarray(a.astype('uint8')).save(f'{out}/card_locked.png')
json.dump(layout, open(f'{out}/layout.json','w'), indent=1)
