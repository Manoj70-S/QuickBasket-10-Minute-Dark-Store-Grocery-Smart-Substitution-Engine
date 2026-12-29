import os, json
import pymupdf

out_dir = r'd:\Prem\report\assets'
os.makedirs(out_dir, exist_ok=True)
pdf_path = r'C:\Users\manum\.gemini\antigravity\brain\2ec67194-e862-4d91-a35e-fc6ed6d22351\.user_uploaded\media_1798172886202_c5765f33.pdf'
doc = pymupdf.open(pdf_path)
p = doc[0]
print('Page 0 rect:', p.rect)
print('Total pages:', len(doc))

# Extract images from page 0
imgs = p.get_images(full=True)
print('Images on page 0:', len(imgs))
for i, im in enumerate(imgs):
    xref = im[0]
    base = doc.extract_image(xref)
    ext = base['ext']
    fn = os.path.join(out_dir, f'dsi_logo_{i}.{ext}')
    with open(fn, 'wb') as f:
        f.write(base['image'])
    rects = p.get_image_rects(xref)
    print(f'  img {i}: xref={xref}, {base["width"]}x{base["height"]} -> {fn}, rects={rects}')

# Extract page 0 drawings (borders, lines, table rects)
print('\nDrawings on page 0:')
for d in p.get_drawings():
    r = d['rect']
    print(f'  rect=({r.x0:.2f}, {r.y0:.2f}, {r.x1:.2f}, {r.y1:.2f}) width={d.get("width")} color={d.get("color")} fill={d.get("fill")}')

# Extract text spans with exact font, size, color, bbox
print('\nText spans on page 0:')
blocks = p.get_text('dict')['blocks']
for b in blocks:
    if b['type'] != 0:
        continue
    for line in b['lines']:
        for s in line['spans']:
            txt = s['text']
            if not txt.strip():
                continue
            print(f'  bbox=({s["bbox"][0]:.1f},{s["bbox"][1]:.1f},{s["bbox"][2]:.1f},{s["bbox"][3]:.1f}) font={s["font"]} size={s["size"]:.1f} color=#{s["color"]:06x} text={txt!r}')

# Check if page 1 (TOC) uses same border
print('\nPage 1 large border rects:')
for d in doc[1].get_drawings():
    r = d['rect']
    if r.width > 400 and r.height > 600:
        print(f'  rect=({r.x0:.2f}, {r.y0:.2f}, {r.x1:.2f}, {r.y1:.2f}) width={d.get("width")} color={d.get("color")}')

# Check fonts available on Windows
print('\nWindows Times New Roman files:')
for fn in ['times.ttf', 'timesbd.ttf', 'timesi.ttf', 'timesbi.ttf', 'georgia.ttf']:
    full = os.path.join(r'C:\Windows\Fonts', fn)
    print(f'  {fn}: {os.path.exists(full)}')
