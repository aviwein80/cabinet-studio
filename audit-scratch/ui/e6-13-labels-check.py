"""E6-13 (python half): reads label PDFs with pdfplumber. Per page: words outside the 100 x 70 mm page, and pairs of
text lines whose boxes overlap. Prints E6-13 PASS/FAIL lines. Renders the offending pages to PNG for evidence."""
import os, subprocess, sys
import pdfplumber

SHOTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'shots')
bad_out, bad_ov, pages, sizes = [], [], 0, set()
for pdf_path in sys.argv[1:]:
    job = os.path.basename(pdf_path).split('_')[0]
    with pdfplumber.open(pdf_path) as pdf:
        for i, page in enumerate(pdf.pages):
            pages += 1
            W, H = float(page.width), float(page.height)
            sizes.add((round(W / 72 * 25.4), round(H / 72 * 25.4)))
            words = page.extract_words(keep_blank_chars=False, use_text_flow=False)
            lines = page.extract_text_lines()
            out = [w for w in words if w['x0'] < -0.5 or w['top'] < -0.5 or w['x1'] > W + 0.5 or w['bottom'] > H + 0.5]
            if out:
                bad_out.append((job, i + 1, pdf_path, '; '.join(f"{w['text']} (x1 {w['x1']:.0f} of {W:.0f}, bottom {w['bottom']:.0f} of {H:.0f})" for w in out[:4])))
            # word boxes overlapping each other by more than a sliver (word level: a line box is as tall as its biggest font)
            hits = []
            for a in range(len(words)):
                for b in range(a + 1, len(words)):
                    A, B = words[a], words[b]
                    ox = min(A['x1'], B['x1']) - max(A['x0'], B['x0'])
                    oy = min(A['bottom'], B['bottom']) - max(A['top'], B['top'])
                    hmin = min(A['bottom'] - A['top'], B['bottom'] - B['top'])
                    if ox > 1.5 and oy > 0.35 * hmin:
                        hits.append(f"\"{A['text'][:24]}\" x \"{B['text'][:24]}\" ({ox:.0f}x{oy:.1f} pt)")
            if hits:
                bad_ov.append((job, i + 1, pdf_path, '; '.join(hits[:3])))
print(f"E6-13 INFO {pages} label pages read from {len(sys.argv) - 1} PDFs; page sizes (mm): {sorted(sizes)}")
def render(tag, items):
    for job, pg, pdf_path, _ in items[:3]:
        subprocess.run(['pdftoppm', '-png', '-r', '200', '-f', str(pg), '-l', str(pg), pdf_path, os.path.join(SHOTS, f'e6-13-{tag}-{job}-p{pg}')], check=False)
print(f"E6-13a {'PASS' if sizes == {(100, 70)} else 'FAIL'} Every label page is 100 x 70 mm :: {sorted(sizes)}")
print(f"E6-13b {'PASS' if not bad_out else 'FAIL'} No label text runs off the page :: {len(bad_out)} pages" + ''.join(f" | {j} p{p}: {d}" for j, p, _, d in bad_out[:5]))
print(f"E6-13c {'PASS' if not bad_ov else 'FAIL'} No two words on a label overlap :: {len(bad_ov)} pages" + ''.join(f" | {j} p{p}: {d}" for j, p, _, d in bad_ov[:6]))
render('offpage', bad_out); render('overlap', bad_ov)
