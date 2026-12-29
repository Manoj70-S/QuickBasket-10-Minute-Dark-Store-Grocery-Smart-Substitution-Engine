import os
from PIL import Image
from reportlab.lib.colors import HexColor, white
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    Image as RLImage,
    KeepTogether,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    Flowable,
)

# --- Page & Border Geometry (exact match to uploaded reference PDF) ---
PAGE_W, PAGE_H = 595.56, 842.04
BORDER_X0, BORDER_Y0_TOP, BORDER_X1, BORDER_Y1_TOP = 15.96, 15.96, 579.72, 826.20
BORDER_THICK = 2.16
BORDER_COLOR = HexColor('#111111')

NAVY = HexColor('#1f4e79')
TITLE_BLUE = HexColor('#2e5496')
CRIMSON = HexColor('#c00000')
TEXT_DARK = HexColor('#1a1a1a')
TBL_ALT = HexColor('#f2f6fa')
TBL_GRID = HexColor('#2b2b2b')

ASSET_DIR = r'd:\Prem\report\assets'
SEL_SHOT_DIR = r'd:\Prem\selenium-tests\reports\screenshots'
OUT_PDF = r'd:\Prem\QuickBasket_Software_Testing_Report_PremkumarS_1DT25IS411.pdf'

# Register Windows Times New Roman TTF family (supports ₹ U+20B9)
pdfmetrics.registerFont(TTFont('TNR', r'C:\Windows\Fonts\times.ttf'))
pdfmetrics.registerFont(TTFont('TNR-B', r'C:\Windows\Fonts\timesbd.ttf'))
pdfmetrics.registerFont(TTFont('TNR-I', r'C:\Windows\Fonts\timesi.ttf'))
pdfmetrics.registerFont(TTFont('TNR-BI', r'C:\Windows\Fonts\timesbi.ttf'))
pdfmetrics.registerFontFamily('TNR', normal='TNR', bold='TNR-B', italic='TNR-I', boldItalic='TNR-BI')
if os.path.exists(r'C:\Windows\Fonts\calibri.ttf'):
    pdfmetrics.registerFont(TTFont('Cal', r'C:\Windows\Fonts\calibri.ttf'))
    PAGENUM_FONT = 'Cal'
else:
    PAGENUM_FONT = 'TNR'

def pdf_y(top_y):
    """Convert top-down PDF coordinate to ReportLab bottom-up coordinate."""
    return PAGE_H - top_y

def draw_page_border(canvas):
    canvas.saveState()
    canvas.setStrokeColor(BORDER_COLOR)
    canvas.setLineWidth(BORDER_THICK)
    x = BORDER_X0 + BORDER_THICK / 2.0
    y = pdf_y(BORDER_Y1_TOP) + BORDER_THICK / 2.0
    w = (BORDER_X1 - BORDER_X0) - BORDER_THICK
    h = (BORDER_Y1_TOP - BORDER_Y0_TOP) - BORDER_THICK
    canvas.rect(x, y, w, h, stroke=1, fill=0)
    canvas.restoreState()

def draw_page_number(canvas, text):
    canvas.saveState()
    canvas.setFont(PAGENUM_FONT, 10)
    canvas.setFillColor(HexColor('#000000'))
    canvas.drawRightString(542.0, pdf_y(805.0), str(text))
    canvas.restoreState()

def draw_front_sheet(canvas, doc):
    """Exact reproduction of uploaded DSATM front sheet (only student & website changed)."""
    draw_page_border(canvas)
    canvas.saveState()

    # Top-left DSI logo (exact rect: 59.15, 46.85, 118.15, 102.01)
    logo0 = os.path.join(ASSET_DIR, 'dsi_logo_0.jpeg')
    canvas.drawImage(logo0, 59.15, pdf_y(102.01), width=59.0, height=55.16, preserveAspectRatio=True, mask='auto')

    # College name block
    canvas.setFillColor(TEXT_DARK)
    canvas.setFont('TNR-B', 13.0)
    canvas.drawString(129.1, pdf_y(59.0), 'Dayananda Sagar Academy of')
    canvas.drawString(129.1, pdf_y(76.2), 'Technology & Management')
    canvas.setFont('TNR-I', 10.6)
    canvas.drawString(129.1, pdf_y(91.2), '(Autonomous Institute under VTU)')

    # Vertical divider line (x=357.85, y=41.98..111.38, width=1.44)
    canvas.setStrokeColor(BORDER_COLOR)
    canvas.setLineWidth(1.44)
    canvas.line(357.85, pdf_y(41.98), 357.85, pdf_y(111.38))

    # Accreditation lines with exact colors
    acc_lines = [
        (51.0, [('Affiliated to ', TEXT_DARK), ('VTU', NAVY)]),
        (61.9, [('Approved by ', TEXT_DARK), ('AICTE', CRIMSON)]),
        (72.9, [('Accredited by ', TEXT_DARK), ('NAAC with A+ Grade', CRIMSON)]),
        (83.8, [('6 Programs Accredited by ', TEXT_DARK), ('NBA', NAVY)]),
        (94.8, [('(CSE, ISE, ECE, EEE, MECH, CV)', TEXT_DARK)]),
    ]
    canvas.setFont('TNR', 8.5)
    for top_y, parts in acc_lines:
        cur_x = 364.9
        for txt, col in parts:
            canvas.setFillColor(col)
            canvas.drawString(cur_x, pdf_y(top_y), txt)
            cur_x += pdfmetrics.stringWidth(txt, 'TNR', 8.5)

    # Horizontal divider bar (54.00..541.30, y=142.06..143.50)
    canvas.setFillColor(BORDER_COLOR)
    canvas.rect(54.00, pdf_y(143.50), 541.30 - 54.00, 1.44, stroke=0, fill=1)

    cx = PAGE_W / 2.0

    # Main report titles
    canvas.setFillColor(TITLE_BLUE)
    canvas.setFont('TNR-B', 20.0)
    canvas.drawCentredString(cx, pdf_y(181.0), 'Software Testing Report')

    canvas.setFillColor(TEXT_DARK)
    canvas.setFont('TNR', 11.0)
    canvas.drawCentredString(cx, pdf_y(202.8), 'On')

    canvas.setFillColor(TITLE_BLUE)
    canvas.setFont('TNR-B', 21.0)
    canvas.drawCentredString(cx, pdf_y(231.0), '\u201cOpen Ended Programs\u201d')

    # Changed field 1: Website Under Test
    canvas.setFillColor(NAVY)
    canvas.setFont('TNR-B', 11.5)
    canvas.drawCentredString(cx, pdf_y(263.5), 'Website Under Test: QuickBasket')

    canvas.setFillColor(TEXT_DARK)
    canvas.setFont('TNR-B', 11.5)
    canvas.drawCentredString(cx, pdf_y(292.5), 'Submitted for the course')

    canvas.setFillColor(NAVY)
    canvas.setFont('TNR-B', 13.0)
    canvas.drawCentredString(cx, pdf_y(312.5), '\u201cSoftware Testing And Agile Methodology \u2013 BIS501\u201d')

    canvas.setFillColor(TEXT_DARK)
    canvas.setFont('TNR-B', 13.0)
    canvas.drawCentredString(cx, pdf_y(345.5), 'Information Science and Engineering')
    canvas.setFont('TNR-B', 12.0)
    canvas.drawCentredString(cx, pdf_y(364.8), 'Semester V')
    canvas.drawCentredString(cx, pdf_y(383.8), 'Section B')

    canvas.setFillColor(NAVY)
    canvas.setFont('TNR-I', 11.0)
    canvas.drawCentredString(cx, pdf_y(412.5), 'Submitted By')

    # Exact Student Name / USN Table Box (89.18, 422.83) -> (507.60, 468.19)
    canvas.setStrokeColor(HexColor('#212121'))
    canvas.setLineWidth(0.72)
    tx0, tx1, tmid = 89.18, 507.60, 298.39
    ty0, tymid, ty1 = 422.83, 445.51, 468.19
    canvas.rect(tx0, pdf_y(ty1), tx1 - tx0, ty1 - ty0, stroke=1, fill=0)
    canvas.line(tx0, pdf_y(tymid), tx1, pdf_y(tymid))
    canvas.line(tmid, pdf_y(ty0), tmid, pdf_y(ty1))

    canvas.setFillColor(TEXT_DARK)
    canvas.setFont('TNR-B', 11.0)
    canvas.drawCentredString((tx0 + tmid) / 2.0, pdf_y(437.8), 'Student Name')
    canvas.drawCentredString((tmid + tx1) / 2.0, pdf_y(437.8), 'USN')

    # Changed field 2: Student Name & USN
    canvas.drawCentredString((tx0 + tmid) / 2.0, pdf_y(460.5), 'PREMKUMAR S')
    canvas.drawCentredString((tmid + tx1) / 2.0, pdf_y(460.5), '1DT25IS411')

    # Guidance block (unchanged)
    canvas.setFillColor(NAVY)
    canvas.setFont('TNR-I', 11.0)
    canvas.drawCentredString(cx, pdf_y(494.5), 'Under the guidance of')
    canvas.setFont('TNR-B', 12.0)
    canvas.drawCentredString(cx, pdf_y(512.5), 'Mrs. Sowmya S.R')
    canvas.setFont('TNR-B', 11.0)
    canvas.drawCentredString(cx, pdf_y(530.8), 'Associate Professor')

    # Bottom-center DSI logo (exact rect: 266.85, 550.89, 325.95, 609.16)
    logo1 = os.path.join(ASSET_DIR, 'dsi_logo_1.jpeg')
    canvas.drawImage(logo1, 266.85, pdf_y(609.16), width=59.1, height=58.27, preserveAspectRatio=True, mask='auto')

    # Department & footer block (unchanged)
    canvas.setFillColor(TEXT_DARK)
    canvas.setFont('TNR-B', 14.0)
    canvas.drawCentredString(cx, pdf_y(634.5), 'Department of Information Science and Engineering')
    canvas.setFont('TNR-B', 11.5)
    canvas.drawCentredString(cx, pdf_y(654.8), 'DSATM, Bangalore')
    canvas.setFont('TNR-B', 11.0)
    canvas.drawCentredString(cx, pdf_y(673.6), '2026 \u2013 2027')

    canvas.restoreState()
    draw_page_number(canvas, '1')


# --- Styles (Standard 12 pt body & subheadings; front sheet untouched) ---
S_PROG = ParagraphStyle('Prog', fontName='TNR-B', fontSize=16, leading=20, spaceAfter=10, textColor=HexColor('#000000'))
S_H1 = ParagraphStyle('H1', fontName='TNR-B', fontSize=14, leading=18, spaceBefore=12, spaceAfter=5, textColor=HexColor('#000000'), keepWithNext=True)
S_H2 = ParagraphStyle('H2', fontName='TNR-B', fontSize=12, leading=15.5, spaceBefore=9, spaceAfter=4, textColor=HexColor('#000000'), keepWithNext=True)
S_BODY = ParagraphStyle('Body', fontName='TNR', fontSize=12, leading=16.2, spaceAfter=6, alignment=TA_JUSTIFY, textColor=TEXT_DARK)
S_BUL = ParagraphStyle('Bul', fontName='TNR', fontSize=12, leading=15.8, leftIndent=18, bulletIndent=7, spaceAfter=3.5, textColor=TEXT_DARK)
S_CAP = ParagraphStyle('Cap', fontName='TNR-BI', fontSize=10, leading=12.8, alignment=TA_CENTER, spaceBefore=3, spaceAfter=8, textColor=TEXT_DARK)
S_TOC_TITLE = ParagraphStyle('TOCTitle', fontName='TNR-B', fontSize=16, leading=20, alignment=TA_CENTER, spaceBefore=8, spaceAfter=22)
S_TH = ParagraphStyle('TH', fontName='TNR-B', fontSize=8.4, leading=10.4, textColor=white, alignment=TA_LEFT)
S_TD = ParagraphStyle('TD', fontName='TNR', fontSize=8.1, leading=10.2, textColor=TEXT_DARK, alignment=TA_LEFT)
S_TD_B = ParagraphStyle('TDB', fontName='TNR-B', fontSize=8.1, leading=10.2, textColor=TEXT_DARK, alignment=TA_LEFT)
S_TOC_TH = ParagraphStyle('TOCTH', fontName='TNR-B', fontSize=12, leading=15, textColor=white)
S_TOC_TD = ParagraphStyle('TOCTD', fontName='TNR', fontSize=12, leading=15, textColor=TEXT_DARK)
S_TOC_TD_B = ParagraphStyle('TOCTDB', fontName='TNR-B', fontSize=12, leading=15, textColor=TEXT_DARK)
S_CODE = ParagraphStyle('Code', fontName='Courier', fontSize=8.8, leading=12, spaceBefore=3, spaceAfter=6, leftIndent=8)

CONTENT_W = 595.56 - 98.0  # ~497.56 pt inside border

def make_table(headers, rows, col_widths, header_style=S_TH, body_style=S_TD, bold_first=False, pad=4.2):
    data = [[Paragraph(h, header_style) for h in headers]]
    for row in rows:
        cells = []
        for idx, val in enumerate(row):
            st = S_TD_B if (bold_first and idx == 0) else body_style
            cells.append(Paragraph(str(val), st))
        data.append(cells)
    t = Table(data, colWidths=col_widths, repeatRows=1)
    cmds = [
        ('BACKGROUND', (0, 0), (-1, 0), NAVY),
        ('TEXTCOLOR', (0, 0), (-1, 0), white),
        ('GRID', (0, 0), (-1, -1), 0.55, TBL_GRID),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('LEFTPADDING', (0, 0), (-1, -1), pad),
        ('RIGHTPADDING', (0, 0), (-1, -1), pad),
        ('TOPPADDING', (0, 0), (-1, -1), pad),
        ('BOTTOMPADDING', (0, 0), (-1, -1), pad),
    ]
    for r in range(1, len(data)):
        if r % 2 == 0:
            cmds.append(('BACKGROUND', (0, r), (-1, r), TBL_ALT))
    t.setStyle(TableStyle(cmds))
    return t

def add_img(img_path, max_w=475, max_h=245, caption=None):
    with Image.open(img_path) as im:
        iw, ih = im.size
    scale = min(max_w / iw, max_h / ih)
    inner = [Spacer(1, 2)]
    img_el = RLImage(img_path, width=iw * scale, height=ih * scale)
    img_el.hAlign = 'CENTER'
    inner.append(img_el)
    if caption:
        inner.append(Paragraph(caption, S_CAP))
    else:
        inner.append(Spacer(1, 4))
    return [KeepTogether(inner)]

def bullets(items):
    return [Paragraph(f'\u2022\u00a0\u00a0{it}', S_BUL) for it in items]

class Marker(Flowable):
    """Records exact printed section page number during pass 1."""
    def __init__(self, key, tracker):
        super().__init__()
        self.key = key
        self.tracker = tracker
        self.width = 0
        self.height = 0
    def draw(self):
        self.tracker.record(self.key)

class PageTracker:
    def __init__(self):
        self.pdf_page = 0
        self.section_pages = {}
        self.p1_start_pdf = None
    def reset(self):
        self.pdf_page = 0
        self.section_pages = {}
        self.p1_start_pdf = None
    def record(self, key):
        if key == 'P1_START':
            self.p1_start_pdf = self.pdf_page
        if self.p1_start_pdf is not None:
            printed = self.pdf_page - self.p1_start_pdf + 1
        else:
            printed = self.pdf_page
        self.section_pages[key] = printed
    def page_label(self, key_start, key_end=None):
        a = self.section_pages.get(key_start)
        if a is None:
            return '-'
        if key_end is None:
            return str(a)
        b = self.section_pages.get(key_end)
        if b is None or b == a:
            return str(a)
        return f'{a}-{b}'

class QuickBasketDoc(BaseDocTemplate):
    def __init__(self, filename, tracker, **kw):
        super().__init__(filename, pagesize=(PAGE_W, PAGE_H), **kw)
        self.tracker = tracker

        front_frame = Frame(0, 0, PAGE_W, PAGE_H, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0, id='front')
        body_frame = Frame(49, 54, CONTENT_W, PAGE_H - 98, leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0, id='body')

        self.addPageTemplates([
            PageTemplate(id='Front', frames=[front_frame], onPage=self._on_front),
            PageTemplate(id='TOC', frames=[body_frame], onPage=self._on_toc),
            PageTemplate(id='Body', frames=[body_frame], onPage=self._on_body),
        ])

    def _on_front(self, canvas, doc):
        self.tracker.pdf_page = doc.page
        draw_front_sheet(canvas, doc)

    def _on_toc(self, canvas, doc):
        self.tracker.pdf_page = doc.page
        draw_page_border(canvas)
        draw_page_number(canvas, '2')

    def _on_body(self, canvas, doc):
        self.tracker.pdf_page = doc.page
        draw_page_border(canvas)
        if self.tracker.p1_start_pdf is None:
            self.tracker.p1_start_pdf = doc.page
        printed = doc.page - self.tracker.p1_start_pdf + 1
        draw_page_number(canvas, str(printed))

def build_story(tracker, toc_labels):
    s = []
    # Page 1: Front sheet (drawn by template callback)
    s.append(NextPageTemplate('TOC'))
    s.append(Spacer(1, 10))
    s.append(PageBreak())

    # Page 2: TABLE OF CONTENTS
    s.append(Spacer(1, 10))
    s.append(Paragraph('TABLE OF CONTENTS', S_TOC_TITLE))
    toc_rows = [
        ['1.', 'Program \u2013 1: Manual Testing &amp; Data-Driven Selenium WebDriver Automation of QuickBasket', toc_labels['p1']],
        ['1.1', 'Problem Statement, Objectives, Description &amp; Testing Methodology', toc_labels['p1_1']],
        ['1.2', 'Selenium Automation Framework, Scripts &amp; App Screenshots', toc_labels['p1_2']],
        ['1.3', 'Manual Test Cases, Automated Results &amp; Defect Report', toc_labels['p1_3']],
        ['1.4', 'Program Output Screenshots &amp; Program 1 Result', toc_labels['p1_4']],
        ['2.', 'Program \u2013 2: Detailed Functional, BVA, Concurrency Testing &amp; Jira Case Study of QuickBasket', toc_labels['p2']],
        ['2.1', 'Problem Statement, Objectives, Functional / BVA / Validation / Negative Testing', toc_labels['p2_1']],
        ['2.2', 'Additional Test Cases &amp; Execution Results', toc_labels['p2_2']],
        ['2.3', 'Jira Case Study (Project QB), Defect Tracking Table &amp; Summary Report', toc_labels['p2_3']],
        ['2.4', 'Output Screenshots &amp; Program 2 Result', toc_labels['p2_4']],
    ]
    toc_tbl = Table(
        [[Paragraph(h, S_TOC_TH) for h in ['Sl.No.', 'TOPIC', 'Page No.']]] +
        [[Paragraph(r[0], S_TOC_TD_B if r[0].endswith('.') else S_TOC_TD),
          Paragraph(r[1], S_TOC_TD_B if r[0].endswith('.') else S_TOC_TD),
          Paragraph(r[2], S_TOC_TD)] for r in toc_rows],
        colWidths=[54, 368, 75]
    )
    toc_tbl.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), NAVY),
        ('TEXTCOLOR', (0, 0), (-1, 0), white),
        ('GRID', (0, 0), (-1, -1), 0.7, TBL_GRID),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('LEFTPADDING', (0, 0), (-1, -1), 8),
        ('RIGHTPADDING', (0, 0), (-1, -1), 8),
        ('TOPPADDING', (0, 0), (-1, -1), 9),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 9),
        ('BACKGROUND', (0, 1), (-1, 1), TBL_ALT),
        ('BACKGROUND', (0, 6), (-1, 6), TBL_ALT),
    ]))
    s.append(toc_tbl)
    s.append(NextPageTemplate('Body'))
    s.append(PageBreak())

    # ================= PROGRAM 1 =================
    s.append(Marker('P1_START', tracker))
    s.append(Paragraph('PROGRAM \u2013 1', S_PROG))
    s.append(Paragraph('1. Title of the Program', S_H1))
    s.append(Paragraph(
        'Manual Testing and Data-Driven Automation Testing of <b>QuickBasket</b> \u2013 10-Minute Dark-Store Grocery '
        '&amp; Smart Substitution E-Commerce Web Application (<b>http://localhost:5173</b>) using '
        '<b>Selenium WebDriver 4.27.0 (Chrome 159)</b> and <b>Vitest + Supertest</b>.', S_BODY))

    s.append(Paragraph('2. Problem Statement', S_H1))
    s.append(Paragraph(
        'Develop a mini e-commerce application and perform structured manual inspection plus automated browser testing '
        'using Selenium WebDriver where <b>every test input and data feed</b> (website URL, browser, credentials, product '
        'names, search queries, coupons, substitutes and expected values) is supplied exclusively through external files '
        'linked with code rather than hardcoded or typed manually. Demonstrate creating a WebDriver session, navigating '
        'to a web page, locating elements, performing actions, asserting outcomes, reporting results with screenshots, '
        'and ending each session cleanly.', S_BODY))

    s.append(Paragraph('3. Objectives', S_H1))
    s += bullets([
        'Build a realistic Quick-Commerce E-commerce platform (<b>QuickBasket</b>) with Shopper, Dark-Store Picker and Admin roles.',
        'Enforce integer-paise financial invariants, \u20b9199.00 free-delivery rule, 5.00 kg bag splitting, 20.00 kg hard limit, coupons and 120-second substitution timers.',
        'Externalize 100% of Selenium inputs, locators and expected outputs inside <b>config.json</b>, <b>locators.json</b>, <b>auth-data.csv</b> and <b>test-cases.csv</b>.',
        'Demonstrate all seven mandatory WebDriver lifecycle aspects with explicit waits and Page Object helpers.',
        'Generate verifiable execution evidence via terminal logs, PNG screenshots, JSON/CSV datasets and a self-contained HTML report.',
    ])

    s.append(Paragraph('4. Description', S_H1))
    s.append(Paragraph(
        '<b>QuickBasket</b> models a Blinkit / Zepto style 10-minute dark-store grocery e-commerce workflow with 16 seeded '
        'products across 6 categories (Bakery, Beverages, Dairy, Produce, Snacks, Staples), FEFO expiry batches and 3 demo coupons '
        '(<b>SAVE30</b>, <b>FRESH10</b>, <b>EXPIRED10</b>). Monetary values are stored strictly in integer paise to prevent '
        'floating-point rounding drift. Live updates between Shopper and Picker use authenticated Server-Sent Events (SSE).', S_BODY))
    s += bullets([
        '<b>Shopper:</b> Browse/filter catalog, manage server-authoritative cart, apply single non-stackable coupon, checkout atomically, approve/reject substitutions and view itemized Refund Ledger.',
        '<b>Dark-Store Picker:</b> Claim placed orders, mark items picked, flag out-of-stock items proposing substitutes capped at +25%, pack, dispatch and deliver orders.',
        '<b>Store Admin:</b> Monitor gross revenue, refunded amounts, preserved free-delivery counts, low-stock inventory and coupon rules.',
    ])

    s.append(PageBreak())
    s.append(Paragraph('5. Testing Methodology and Step-by-Step Procedure', S_H1))
    s.append(Paragraph('A. Manual Inspection Procedure', S_H2))
    s += bullets([
        'Start backend (<b>:4000</b>) and frontend (<b>:5173</b>) via <b>npm start</b> or <b>start-quickbasket.bat</b>.',
        'Verify invalid credentials display <i>Invalid email or password</i> without creating a session.',
        'Sign in as Shopper, filter catalog by category and search term, verify stock counts, expiry badges and out-of-stock lock.',
        'Add items below and at <b>\u20b9199.00</b> to confirm delivery fee drops from \u20b925.00 to FREE; verify 5.00 kg bag-split counter.',
        'Test coupon rules (<b>SAVE30</b> below \u20b9200 rejected; <b>FRESH10</b> applies 10% on \u20b9300+), cancellation and refund ledger.',
        'Sign in as Picker and Admin in separate sessions to verify live substitution prompts, delivery lifecycle and KPI totals.',
    ])

    s.append(Paragraph('B. Automated Testing Algorithm (Selenium WebDriver + External CSV/JSON)', S_H2))
    s += bullets([
        'Load <b>data/config.json</b>, <b>data/locators.json</b>, <b>data/auth-data.csv</b> and <b>data/test-cases.csv</b> dynamically.',
        'Launch a Chrome WebDriver session via Selenium Manager (<b>new Builder().forBrowser(config.browser)</b>).',
        'Navigate to <b>config.baseUrl</b> and wait explicitly for visible/enabled elements.',
        'Perform actions (React-safe input setter, DOM click, dropdown select) across single and dual-browser Shopper/Picker flows.',
        'Assert actual DOM text, badges, refund amounts, reasons and statuses against CSV expected columns.',
        'Capture PNG screenshots, write HTML / JSON / CSV assertion reports and close every driver inside <b>finally { driver.quit() }</b>.',
    ])
    s.append(Spacer(1, 3))
    s.append(KeepTogether([
        make_table(
            ['Required Automation Aspect', 'Implementation in QuickBasket Selenium Suite'],
            [
                ['Create WebDriver session', 'new Builder().forBrowser(config.browser).setChromeOptions(opts).build() in run.mjs'],
                ['Navigate to a webpage', 'driver.get(config.baseUrl) using URL loaded from data/config.json'],
                ['Locate web elements', 'Explicit WebDriverWait with CSS & XPath locators loaded from data/locators.json'],
                ['Perform user actions', 'clearAndType() (native value setter + input event), safeClick() & option selection'],
                ['Assert expected behavior', 'assertCheck() / assertContains() comparing live DOM text against CSV expected values'],
                ['Data from external file', 'config.json, locators.json, auth-data.csv & test-cases.csv (zero hardcoded inputs)'],
                ['Report results and screenshots', 'Terminal summary, PNG screenshots, selenium-report.html, .json & .csv'],
                ['End WebDriver session', 'Guaranteed await driver.quit() inside finally block for every session'],
            ],
            [155, CONTENT_W - 155], bold_first=True
        ),
        Paragraph('Table 5.1 Mandatory WebDriver Aspects Mapping', S_CAP)
    ]))

    # Section 6
    s.append(PageBreak())
    s.append(Marker('P1_2', tracker))
    s.append(Paragraph('6. Selenium Automation Program', S_H1))
    s.append(Paragraph('<b>Project folder structure:</b> selenium-tests/ | data/ (config.json, locators.json, auth-data.csv, test-cases.csv) | '
                       'src/ (dataLoader.mjs, reporter.mjs, run.mjs, pages/QuickBasketPages.mjs) | reports/ (HTML, JSON, CSV, screenshots/) | package.json', S_BODY))
    s.append(Paragraph('<b>Dependencies (selenium-tests/package.json):</b> selenium-webdriver ^4.27.0 (Node.js v24, built-in Selenium Manager)', S_BODY))
    s += add_img(os.path.join(ASSET_DIR, 'fig_config_json.png'), max_w=470, max_h=245,
                 caption='Fig. 6.1 External configuration JSON and CSV test data files (zero hardcoded inputs in code).')
    s += add_img(os.path.join(ASSET_DIR, 'fig_pages_code.png'), max_w=470, max_h=255,
                 caption='Fig. 6.2 Reusable Page Object helpers in QuickBasketPages.mjs (safeClick & React-safe typing).')

    s.append(PageBreak())
    s += add_img(os.path.join(ASSET_DIR, 'fig_runner_code.png'), max_w=475, max_h=340,
                 caption='Fig. 6.3 WebDriver session factory and Chrome options in selenium-tests/src/run.mjs.')
    s.append(Paragraph('6.1 Test Script Description &amp; Captured Views', S_H1))
    s.append(Paragraph('<b>SEL-TC01 (Negative Auth):</b> Reads invalid credentials from <i>auth-data.csv</i>, submits login form and asserts '
                       '<i>Invalid email or password</i> banner appears without issuing a session.', S_BODY))
    s += add_img(os.path.join(SEL_SHOT_DIR, 'SEL-TC01.png'), max_w=430, max_h=225,
                 caption='Fig. 6.1.1 Invalid login rejection verified by Selenium (SEL-TC01).')

    s.append(PageBreak())
    s.append(Paragraph('<b>SEL-TC02 / SEL-TC03 / SEL-TC04 (Role-Based Login &amp; Route Checks):</b> Logs in sequentially as '
                       'SHOPPER, PICKER and ADMIN using <i>auth-data.csv</i> and asserts exact role badges and landing views.', S_BODY))
    s += add_img(os.path.join(SEL_SHOT_DIR, 'SEL-TC02.png'), max_w=435, max_h=198,
                 caption='Fig. 6.1.2 Shopper catalog view showing live stock, expiry tags & Cart Drawer (SEL-TC02).')
    s += add_img(os.path.join(SEL_SHOT_DIR, 'SEL-TC03.png'), max_w=435, max_h=192,
                 caption='Fig. 6.1.3 Picker fulfillment queue view loaded after role authentication (SEL-TC03).')
    s += add_img(os.path.join(SEL_SHOT_DIR, 'SEL-TC05.png'), max_w=435, max_h=192,
                 caption='Fig. 6.1.4 Exact \u20b9199.00 free-delivery unlock & SAVE30 rejection (MIN_SPEND_NOT_MET, SEL-TC05).')

    s.append(PageBreak())
    s.append(Paragraph('6.2 Refunded &amp; Not-Refunded Scenario Scripts', S_H1))
    s.append(Paragraph(
        'Rows in <b>data/test-cases.csv</b> drive both <b>Refunded</b> flows (proportional coupon cancel, store-fault live substitution reject) '
        'and <b>Not-Refunded</b> flows (full delivery lifecycle, coupon rejection below minimum spend). Execution commands:', S_BODY))
    s.append(Paragraph('npm start&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;# Fresh DB seed + 38 Vitest + 9 Selenium + opens app &amp; HTML report<br/>'
                       'npm run test:selenium&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;# Run Selenium suite visibly in Chrome<br/>'
                       'npm run test:selenium:headless # Run Selenium suite headlessly', S_CODE))
    s += add_img(os.path.join(SEL_SHOT_DIR, 'SEL-TC06.png'), max_w=455, max_h=235,
                 caption='Fig. 6.2.1 SEL-TC06: FRESH10 order with proportional partial refund of \u20b9130.50 (CUSTOMER_CANCEL).')
    s += add_img(os.path.join(SEL_SHOT_DIR, 'SEL-TC07.png'), max_w=455, max_h=235,
                 caption='Fig. 6.2.2 SEL-TC07: Dual-session substitution reject (\u20b956.00 SUB_REJECTED, Free delivery preserved).')

    # Section 7
    s.append(PageBreak())
    s.append(Marker('P1_3', tracker))
    s.append(Paragraph('7. Manual Test Cases and Execution Results', S_H1))
    manual_rows = [
        ['TC-01', 'Invalid Login (Negative)', 'Enter wrong email/password and submit', 'Error banner shown; no session issued', 'Observed "Invalid email or password"', 'PASS'],
        ['TC-02', 'Shopper Login &amp; Catalog (Positive)', 'Login with seeded Shopper credentials', 'Catalog &amp; Cart Drawer displayed', '16 SKUs loaded; role pill SHOPPER', 'PASS'],
        ['TC-03', 'Picker Login &amp; Queue (Positive)', 'Login with seeded Picker credentials', 'Picker Fulfillment Queue displayed', 'Queue loaded; role pill PICKER', 'PASS'],
        ['TC-04', 'Admin Login &amp; KPIs (Positive)', 'Login with seeded Admin credentials', 'Admin Dashboard &amp; Inventory loaded', 'KPI cards &amp; stock table displayed', 'PASS'],
        ['TC-05', 'Free Delivery Threshold (BVA)', 'Add \u20b9198.99 vs \u20b9199.00 subtotal', '\u20b925.00 fee at \u20b9198.99; FREE at \u20b9199.00', 'Verified at exact boundary in cart', 'PASS'],
        ['TC-06', 'Bag Weight Split (BVA)', 'Add items totalling 5.00 kg vs 5.01 kg', '1 bag at 5.00 kg; 2 bags at 5.01 kg', 'Bag counter split accurately', 'PASS'],
        ['TC-07', 'Out-of-Stock Guard (Negative)', 'Inspect Cold Pressed Orange Juice', 'Marked Out of stock; Add disabled', 'Unavailable button locked', 'PASS'],
        ['TC-08', 'Coupon Min-Spend (Negative)', 'Apply SAVE30 on \u20b9199.00 Coffee', 'Reject with MIN_SPEND_NOT_MET', 'Error displayed cleanly in cart', 'PASS'],
        ['TC-09', 'Proportional Refund (Positive)', 'Buy \u20b9344 + FRESH10, cancel 1 Oil', 'Refund \u20b9130.50 (not \u20b9145.00)', 'Ledger logged CUSTOMER_CANCEL', 'PASS'],
        ['TC-10', 'Live Substitution Reject (Positive)', 'Milk+Oil \u20b9201; Picker OOS; Reject', 'Refund \u20b956.00; keep FREE delivery', 'Free delivery preserved badge shown', 'PASS'],
        ['TC-11', 'Full Delivery Lifecycle (Positive)', 'Claim \u2192 Pick \u2192 Pack \u2192 Dispatch \u2192 Deliver', 'DELIVERED with \u20b90.00 refunded', 'Live SSE updated Shopper tab', 'PASS'],
        ['TC-12', 'Admin Financial Integrity (Positive)', 'Open Admin Dashboard after orders', 'Gross = Refund + Net exactly', '\u20b9709.60 = \u20b9186.50 + \u20b9523.10', 'PASS'],
    ]
    s.append(make_table(['TC ID', 'Test Scenario (Type)', 'Test Steps &amp; Data', 'Expected Result', 'Actual Result (Observed)', 'Status'],
                        manual_rows, [38, 92, 108, 102, 114, 43], bold_first=True, pad=3.0))
    s.append(Paragraph('Table 7.1 Manual Test Cases and Observed Results (QuickBasket)', S_CAP))

    # Section 8
    s.append(Paragraph('8. Automated Selenium &amp; Vitest Execution Results', S_H1))
    sel_rows = [
        ['SEL-TC01', 'auth-data.csv', 'Invalid login negative', 'Invalid email or password', '1/1 PASS', '1434 ms', 'PASS'],
        ['SEL-TC02', 'auth-data.csv', 'Shopper login &amp; catalog', 'Role pill = SHOPPER', '1/1 PASS', '1408 ms', 'PASS'],
        ['SEL-TC03', 'auth-data.csv', 'Picker login &amp; queue', 'Role pill = PICKER', '1/1 PASS', '1416 ms', 'PASS'],
        ['SEL-TC04', 'auth-data.csv', 'Admin login &amp; KPIs', 'Role pill = ADMIN', '1/1 PASS', '1541 ms', 'PASS'],
        ['SEL-TC05', 'test-cases.csv', 'Free delivery + SAVE30 reject', '\u20b9199.00 &amp; MIN_SPEND_NOT_MET', '2/2 PASS', '2500 ms', 'PASS'],
        ['SEL-TC06', 'test-cases.csv', 'FRESH10 partial refund', '\u20b9130.50 CUSTOMER_CANCEL', '2/2 PASS', '2770 ms', 'PASS'],
        ['SEL-TC07', 'test-cases.csv', 'Dual-session sub reject', 'Free kept, \u20b956.00 SUB_REJECTED', '3/3 PASS', '3959 ms', 'PASS'],
        ['SEL-TC08', 'test-cases.csv', 'Dual-session full delivery', 'DELIVERED, \u20b90.00 refund', '2/2 PASS', '3444 ms', 'PASS'],
        ['SEL-TC09', 'test-cases.csv', 'Admin metrics KPI check', 'Store Metrics, \u20b9186.50, SUB_REJECTED', '3/3 PASS', '1137 ms', 'PASS'],
    ]
    s.append(KeepTogether([
        make_table(['Auto ID', 'Data File', 'Scenario', 'Expected Outcome', 'Assertions', 'Time', 'Status'],
                   sel_rows, [52, 66, 98, 128, 56, 52, 45], bold_first=True, pad=2.9),
        Paragraph('Table 8.1 Data-Driven Selenium WebDriver Results (9/9 Passed, 18/18 Assertions)', S_CAP)
    ]))

    s.append(KeepTogether([
        make_table(
            ['Vitest Layer', 'Files', 'Tests Passed', 'Coverage Highlights'],
            [
                ['Backend Unit (domain math + state machine)', '2', '20 / 20', 'src/domain: 95.95% Stmts / 93.10% Branches'],
                ['Backend API / Concurrency / RBAC / Admin', '4', '14 / 14', 'Overall backend: 89.98% Stmts / 79.91% Branches'],
                ['Frontend RTL Component Suites', '3', '4 / 4', 'AdminView 90.78%, CartDrawer 89.01%, OrdersView 70.48%'],
                ['Selenium WebDriver (Chrome 159)', '1 runner (2 CSV)', '9 / 9 (18/18)', 'All 7 required aspects + HTML/JSON/CSV reports'],
            ],
            [170, 72, 82, CONTENT_W - 324], bold_first=True, pad=2.9
        ),
        Paragraph('Table 8.2 Consolidated Automated Verification Summary (47 / 47 Passed)', S_CAP)
    ]))

    # Section 9 & 10
    s.append(PageBreak())
    s.append(Paragraph('9. Bug and Defect Report', S_H1))
    s.append(Paragraph(
        'Unlike smoke-only suites that log zero defects, executing the automated launcher and Selenium suite uncovered '
        'five real defects during Sprint hardening. Every defect was analyzed, fixed at the root cause, and retested green.', S_BODY))
    defect_rows = [
        ['DEF-01', 'Launcher / Vite', 'Timeout polling localhost:5173 on Windows PS 5.1', 'Shared console handle & default Vite host bind', 'High', 'Fixed &amp; PASS'],
        ['DEF-02', 'Selenium / UI', 'Chrome 159 dropped W3C click() in scaled viewport', 'Pointer miss on React 18 button; grid refetch race', 'High', 'Fixed &amp; PASS'],
        ['DEF-03', 'CSV Data', 'Extra comma shifted SEL-TC09 actionType column', 'No unknown-actionType guard in run.mjs', 'Medium', 'Fixed &amp; PASS'],
        ['DEF-04', 'Selenium Input', 'Search box kept "Coffee" when typing "Sunflower"', 'JS click did not focus input for Ctrl+A clear', 'Medium', 'Fixed &amp; PASS'],
        ['DEF-05', 'Frontend HTML', 'Browser logged 404 SEVERE error on /favicon.ico', 'Missing favicon link tag in index.html', 'Low', 'Fixed &amp; PASS'],
    ]
    s.append(KeepTogether([
        make_table(['Bug ID', 'Module', 'Defect Summary', 'Root Cause', 'Severity', 'Status'],
                   defect_rows, [46, 76, 134, 130, 48, 63], bold_first=True),
        Paragraph('Table 9.1 Defect Log \u2013 Real Bugs Caught &amp; Resolved', S_CAP)
    ]))

    s.append(Paragraph('10. Program Scope Limitations', S_H1))
    s += bullets([
        'External payment gateways, live courier GPS routing and SMS/push gateways are out of scope (mocked transactional settlement).',
        'Playwright E2E spec (<i>tests/e2e/quickbasket.spec.ts</i>) and <i>k6</i> load script (<i>tests/load/peak-traffic.js</i>) are authored in the repository but require installing Playwright browsers and the <i>k6</i> CLI externally.',
        'Frontend component tests cover <i>CartDrawer</i>, <i>OrdersView</i> and <i>AdminView</i>; <i>AuthPanel</i>, <i>CatalogView</i> and <i>PickerView</i> are verified end-to-end by Selenium WebDriver.',
    ])

    # Section 11: Output Screenshots
    s.append(PageBreak())
    s.append(Marker('P1_4', tracker))
    s.append(Paragraph('11. Program Output Screenshots', S_H1))
    s += add_img(os.path.join(ASSET_DIR, 'fig_project_tree.png'), max_w=435, max_h=275,
                 caption='Fig. 11.1 QuickBasket repository structure showing external data, tests, docs and launcher.')
    s += add_img(os.path.join(SEL_SHOT_DIR, 'SEL-TC08.png'), max_w=465, max_h=255,
                 caption='Fig. 11.2 SEL-TC08: Full delivery lifecycle (DELIVERED, \u20b90.00 refunded).')

    s.append(PageBreak())
    s += add_img(os.path.join(SEL_SHOT_DIR, 'SEL-TC09.png'), max_w=475, max_h=240,
                 caption='Fig. 11.3 SEL-TC09: Admin KPI Dashboard (3 Orders, \u20b9709.60 Gross, \u20b9186.50 Refunded, \u20b9523.10 Net).')
    s += add_img(os.path.join(ASSET_DIR, 'fig_html_report.png'), max_w=475, max_h=275,
                 caption='Fig. 11.4 Self-contained Selenium HTML Execution Report (selenium-report.html, 9/9 PASS).')

    s.append(PageBreak())
    s += add_img(os.path.join(ASSET_DIR, 'fig_terminal_results.png'), max_w=475, max_h=265,
                 caption='Fig. 11.5 Consolidated terminal output from start-quickbasket.ps1 showing 47/47 tests passed.')
    s.append(Paragraph('12. Result (Program 1)', S_H1))
    s.append(Paragraph(
        'Manual inspection and data-driven Selenium WebDriver automation were executed successfully on the '
        '<b>QuickBasket</b> quick-commerce web application. All <b>9 Selenium scenarios (18/18 assertions)</b>, '
        '<b>34 backend Vitest/Supertest tests</b> and <b>4 frontend React Testing Library tests</b> passed '
        '(<b>47/47 total in 48 seconds</b>). Every test input and expected output was loaded from external JSON/CSV files '
        'with zero hardcoded credentials or URLs in source code. All seven required WebDriver lifecycle steps were '
        'demonstrated, verified and captured in HTML, JSON, CSV and PNG artifacts.', S_BODY))

    # ================= PROGRAM 2 =================
    s.append(PageBreak())
    s.append(Marker('P2_START', tracker))
    s.append(Paragraph('PROGRAM \u2013 2', S_PROG))
    s.append(Paragraph('1. Title of the Program', S_H1))
    s.append(Paragraph(
        'Detailed Functional Testing, Boundary Value Analysis (BVA), Equivalence Partitioning, Decision-Table Testing, '
        'Concurrency/Race-Condition Testing, Security/IDOR Validation &amp; Jira Test Case Management of '
        '<b>QuickBasket</b> E-Commerce Web Application.', S_BODY))

    s.append(Paragraph('2. Problem Statement', S_H1))
    s.append(Paragraph(
        'Extend smoke automation into comprehensive functional, boundary, validation, negative, concurrency and '
        'authorization testing covering high-stakes e-commerce invariants: free-delivery cliff (\u20b9199.00), bag-weight '
        'limit (5.00 kg / 20.00 kg), 120-second substitution timer, +25% price cap, 20-way oversell prevention and '
        'RBAC/IDOR isolation. Organize epics, stories, subtasks, defects and sprint metrics using an Agile Jira Scrum workflow.', S_BODY))

    s.append(Paragraph('3. Description', S_H1))
    s.append(Paragraph(
        'Program 1 verified core UI flows with data-driven Selenium WebDriver. Program 2 deepens verification using '
        'deterministic domain doubles (<b>ManualClock</b>), isolated temporary WAL SQLite databases, real TCP concurrent '
        'requests and formal test-design matrices. Jira project keys (<b>QB</b>), board visuals and issue views shown below '
        'are presented as an <b>illustrative case-study mockup</b> traced directly to the repository backlog and defect log.', S_BODY))

    s.append(Paragraph('4. Objectives', S_H1))
    s += bullets([
        'Apply formal test-design techniques: EP, BVA, Decision Tables, State-Transition Guards and Negative/Security Testing.',
        'Prove oversell prevention under 20 simultaneous HTTP checkouts against <b>stock = 1</b> (1 \u00d7 201, 19 \u00d7 409, DB stock = 0).',
        'Guarantee zero paise rounding drift using Largest-Remainder coupon allocation and cumulative partial refunds.',
        'Track stories, sprints, defects and velocity using a structured Jira Scrum case study (Project key <b>QB</b>).',
    ])

    s.append(PageBreak())
    s.append(Paragraph('5. Procedure', S_H1))
    s += bullets([
        'Define 5 Epics (QB-E1 to QB-E5) and 14 prioritized User Stories (71 story points) across 4 Agile sprints.',
        'Apply Definition of Ready (DoR: Gherkin criteria, integer units, RBAC rules) and Definition of Done (DoD: CI green, tests &amp; RTM updated).',
        'Derive BVA and decision-table cases before coding pure domain modules (<i>pricing.ts</i>, <i>stateMachine.ts</i>).',
        'Run isolated unit, API, concurrency, RBAC and component tests with V8 coverage reporting via GitHub Actions CI.',
        'Log every reproducible defect (<i>DEF-01</i> to <i>DEF-05</i>) with root cause, fix file and verified retest status.',
        'Consolidate executed Selenium/Vitest totals separately from externally-run Playwright/k6 scripts.',
    ])

    s.append(Paragraph('6. Test Scenarios Breakdown', S_H1))
    s.append(KeepTogether([
        make_table(
            ['Testing Technique', 'QuickBasket Module Targeted', 'Key Test Focus'],
            [
                ['Functional Testing', 'Catalog, Cart, Coupons, Orders, Picker, Admin', 'End-to-end user journeys &amp; state updates'],
                ['Boundary Value Analysis', 'Delivery (\u20b9199), Bag (5/20 kg), Timer (120 s)', '\u22121 / exact / +1 boundaries (paise, grams, sec)'],
                ['Decision Table (R1\u2013R5)', 'Smart Substitution Engine', 'Accept cheaper/equal/costlier, Reject, Timeout'],
                ['State-Transition Testing', 'Order Lifecycle Machine', 'Valid jumps vs blocked post-PACKED cancels'],
                ['Concurrency Testing', 'Checkout Transaction (BEGIN IMMEDIATE)', '20 parallel TCP requests on stock = 1'],
                ['Security / Validation', 'Auth, Cart, Orders, Admin, Refunds', 'IDOR (403), RBAC (403), price tampering, qty -1/0'],
            ],
            [120, 185, CONTENT_W - 305], bold_first=True
        ),
        Paragraph('Table 6.1 Test Scenarios &amp; Techniques Breakdown', S_CAP)
    ]))

    # Section 7: Additional Test Cases
    s.append(Marker('P2_2', tracker))
    s.append(Paragraph('7. Additional Test Cases &amp; Execution Results', S_H1))
    add_rows = [
        ['TC-13', 'BVA: Free Delivery Lower', 'Subtotal = 19899 p (\u20b9198.99)', 'Fee = 2500 p, gap = 1 p', 'Exact match in pricing.test.ts', 'PASS'],
        ['TC-14', 'BVA: Free Delivery Exact', 'Subtotal = 19900 p (\u20b9199.00)', 'Fee = 0 p, unlocked = true', 'Exact match in pricing.test.ts', 'PASS'],
        ['TC-15', 'BVA: Bag Split Boundary', '5000 g vs 5001 g weight', '1 bag vs 2 bags', 'Exact match in pricing.test.ts', 'PASS'],
        ['TC-16', 'BVA: Max Order Weight', '20000 g vs 20001 g weight', 'Allowed vs blocked flag', 'Exact match &amp; UI disabled', 'PASS'],
        ['TC-17', 'BVA: Coupon Min Spend', 'FRESH10 at 29999 p vs 30000 p', 'MIN_SPEND_NOT_MET vs 3000 p', 'Verified via ManualClock', 'PASS'],
        ['TC-18', 'BVA: Timer Expiry', 'Elapsed 119 s / 120 s / 121 s', 'Allowed / TIMED_OUT / 409', 'Verified in api.sprint3.test.ts', 'PASS'],
        ['TC-19', 'Decision Table R3 Cap', 'Milk \u20b966 \u2192 Paneer \u20b992 (+39%)', '400 SUBSTITUTE_PRICE_CAP_EXCEEDED', 'Cap \u20b982.50 enforced', 'PASS'],
        ['TC-20', 'Concurrency Race', '20 parallel POST /checkout (stock=1)', '1\u00d7201, 19\u00d7409, stock=0', '1 order created, no oversell', 'PASS'],
        ['TC-21', 'Idempotency Replay', 'Same Idempotency-Key sent twice', 'Same 201 order, 1 stock drop', 'Cached response replayed', 'PASS'],
        ['TC-22', 'Security: IDOR Guard', 'Bob GET/cancel/refund Alice order', '403 Forbidden on all 3', 'Verified in S2/S4 API suites', 'PASS'],
        ['TC-23', 'Negative: Price Tamper', 'POST /cart/items unitPricePaise=1', 'Client price ignored (DB used)', 'Subtotal computed from DB', 'PASS'],
        ['TC-24', 'Negative: Cancel PACKED', 'Cancel order in PACKED status', '409 INVALID_STATE_TRANSITION', 'Blocked cleanly', 'PASS'],
    ]
    S_TD_SM = ParagraphStyle('TDSM', fontName='TNR', fontSize=7.1, leading=9.2, textColor=TEXT_DARK, alignment=TA_LEFT)
    s.append(KeepTogether([
        make_table(['TC ID', 'Category / Scenario', 'Test Input', 'Expected Result', 'Observed Result', 'Status'],
                   add_rows, [38, 96, 102, 134, 90, 37], body_style=S_TD_SM, bold_first=True, pad=3.2),
        Paragraph('Table 7.1 Additional Functional, BVA, Concurrency &amp; Security Test Cases', S_CAP)
    ]))

    # Section 8: Jira Case Study
    s.append(PageBreak())
    s.append(Marker('P2_3', tracker))
    s.append(Paragraph('8. Jira Case Study Details &amp; Defect Tracking Table', S_H1))
    s.append(Paragraph('<b>A. Jira Scrum Work Items \u2013 Case Study: QuickBasket (Suggested Key: QB | 4 Sprints | 71 SP)</b>', S_H2))
    jira_rows = [
        ['QB-1', 'Register/login/logout with scrypt hash &amp; revocable sessions', 'Story', 'Done', 'High', '3'],
        ['QB-2', 'Enforce RBAC (SHOPPER, PICKER, ADMIN) across API &amp; UI', 'Story', 'Done', 'High', '3'],
        ['QB-3', 'Browse dark-store products with search, category &amp; expiry', 'Story', 'Done', 'High', '3'],
        ['QB-4', 'Server-authoritative cart math &amp; tampering defense', 'Story', 'Done', 'High', '5'],
        ['QB-5', '\u20b9199 free delivery threshold &amp; 5 kg / 20 kg bag rules', 'Story', 'Done', 'High', '3'],
        ['QB-6', 'Coupon engine (min spend, expiry, user cap, no stacking)', 'Story', 'Done', 'High', '5'],
        ['QB-7', 'Atomic checkout preventing 20-way oversell race', 'Story', 'Done', 'Highest', '8'],
        ['QB-8', 'Order history, IDOR checks &amp; customer cancel fee rule', 'Story', 'Done', 'High', '5'],
        ['QB-9', 'Picker queue, claim, pick &amp; PACK guardrails', 'Story', 'Done', 'High', '5'],
        ['QB-10', 'Out-of-stock proposal (+25% cap) &amp; 120s timer sweep', 'Story', 'Done', 'Highest', '8'],
        ['QB-11', 'Shopper live ACCEPT / REJECT / TIMEOUT via SSE', 'Story', 'Done', 'Highest', '8'],
        ['QB-12', 'Immutable refund ledger &amp; preserved free delivery', 'Story', 'Done', 'High', '5'],
        ['QB-13', 'Admin inventory/coupon CRUD &amp; KPI dashboard', 'Story', 'Done', 'Medium', '5'],
        ['QB-14', 'Data-driven Selenium suite, CI &amp; Viva Demo Guide', 'Task', 'Done', 'High', '5'],
    ]
    s.append(KeepTogether([
        make_table(['Key', 'Work Item Summary', 'Type', 'Status*', 'Priority', 'SP'],
                   jira_rows, [46, 268, 48, 48, 52, 35], bold_first=True, pad=2.8),
        Paragraph('Table 8.1 Jira Scrum Backlog &amp; Sprint Tracking (71 / 71 Story Points Complete)', S_CAP)
    ]))

    s.append(Paragraph('<b>B. Subtasks of QB-10 (Smart Substitution &amp; 120-Second Timer)</b>', S_H2))
    s.append(make_table(
        ['Subtask Key', 'Subtask Description', 'Priority', 'Status*'],
        [
            ['QB-10.1', 'Enforce +25% substitute unit price cap inside picker API', 'Highest', 'Done'],
            ['QB-10.2', 'Implement injectable ClockProvider (SystemClock / ManualClock)', 'High', 'Done'],
            ['QB-10.3', 'Implement sweepExpiredSubstitutions &amp; safe auto-refund on timeout', 'Highest', 'Done'],
            ['QB-10.4', 'Add R1\u2013R5 decision-table tests &amp; 119/120/121s boundary checks', 'High', 'Done'],
        ],
        [72, 295, 65, 65], bold_first=True
    ))

    s.append(Spacer(1, 5))
    s.append(Paragraph('<b>C. Consolidated Defect Tracking Table (QuickBasket)</b>', S_H2))
    s.append(make_table(
        ['Jira / Bug ID', 'Module', 'Observed Defect &amp; Resolution', 'Severity', 'Status'],
        [
            ['QB-101 / DEF-02', 'Selenium / UI', 'Chrome 159 dropped W3C click; fixed with safeClick + React setter', 'High', 'Done'],
            ['QB-102 / DEF-03', 'CSV Data', 'Extra comma shifted SEL-TC09 column; fixed + unknown guard', 'Medium', 'Done'],
            ['QB-103 / DEF-01', 'Launcher', 'Vite host bind timeout; fixed host:true &amp; redirected logs', 'High', 'Done'],
            ['QB-104 / DEF-04', 'Search Input', 'Stale text remained before typing; fixed native setter', 'Medium', 'Done'],
            ['QB-105 / DEF-05', 'Frontend', 'Missing favicon 404 console error; added data-URI icon', 'Low', 'Done'],
        ],
        [82, 74, 232, 54, 55], bold_first=True
    ))

    s.append(Spacer(1, 5))
    s.append(Paragraph('<b>D. Consolidated Test Summary Report (Program 1 + Program 2)</b>', S_H2))
    s.append(KeepTogether([
        make_table(
            ['Metric', 'Program 1 (Selenium)', 'Program 2 (Vitest + BVA)', 'Combined / Notes'],
            [
                ['Automated tests executed', '9 (18 assertions)', '38 (34 backend + 4 UI)', '47 / 47 passed (0 failed)'],
                ['Backend code coverage', '\u2014', '89.98% Stmts / 79.91% Branch', 'src/domain: 95.95% Stmts'],
                ['Confirmed defects logged', '4 (DEF-02..05)', '1 (DEF-01)', '5 caught &amp; verified closed'],
                ['External future scope', 'Playwright E2E spec', 'k6 100-VU load script', 'Authored; install tools to run'],
                ['Jira case-study backlog', 'QB-14 linked', 'QB-1 to QB-14 (71 SP)', 'Illustrative mockup included'],
            ],
            [130, 108, 128, CONTENT_W - 366], bold_first=True, pad=3.0
        ),
        Paragraph('Table 8.2 Consolidated Test Summary Report', S_CAP)
    ]))

    # Section 9 & 10: Screenshots & Result
    s.append(PageBreak())
    s.append(Marker('P2_4', tracker))
    s.append(Paragraph('9. Output / Screenshots', S_H1))
    s += add_img(os.path.join(ASSET_DIR, 'fig_jira_board.png'), max_w=475, max_h=225,
                 caption='Fig. 9.1 Illustrative Jira Scrum Board for QuickBasket (QB Sprint 4 \u2013 Case-Study Mockup).')
    s += add_img(os.path.join(ASSET_DIR, 'fig_jira_issue.png'), max_w=475, max_h=215,
                 caption='Fig. 9.2 Illustrative Jira Issue View for Defect QB-101 / DEF-02 (Status: DONE).')
    s.append(Spacer(1, 6))
    s.append(Paragraph('10. Result (Program 2)', S_H1))
    s.append(Paragraph(
        'Program 2 extended QuickBasket\u2019s automated verification through formal Equivalence Partitioning, Boundary Value Analysis, '
        'Substitution Decision Tables (R1\u2013R5), State-Transition Guards, 20-way HTTP Concurrency Race Testing, Idempotency '
        'Replay and RBAC/IDOR Security Checks, paired with a traceable Agile Jira Scrum case-study structure (Project <b>QB</b>, '
        '4 sprints, 71 story points). All <b>47 automated tests (34 backend Vitest + 4 frontend RTL + 9 Chrome Selenium WebDriver '
        'with 18/18 assertions)</b> passed cleanly with <b>zero unresolved defects</b>. Externally-run Playwright E2E and <i>k6</i> '
        'load scripts are explicitly tracked separately from executed results to preserve reporting integrity.', S_BODY))

    return s

def main():
    os.makedirs(os.path.dirname(OUT_PDF), exist_ok=True)

    # Pass 1: discover real printed page numbers
    tracker = PageTracker()
    placeholder = {k: '0' for k in ['p1', 'p1_1', 'p1_2', 'p1_3', 'p1_4', 'p2', 'p2_1', 'p2_2', 'p2_3', 'p2_4']}
    doc1 = QuickBasketDoc(OUT_PDF, tracker, title='QuickBasket Software Testing Report', author='Premkumar S (1DT25IS411)')
    doc1.build(build_story(tracker, placeholder))

    sp = tracker.section_pages
    p1_end = sp['P2_START'] - 1
    p2_end = (tracker.pdf_page - tracker.p1_start_pdf + 1)

    def rng(a, b):
        return str(a) if a == b else f'{a}-{b}'

    toc_labels = {
        'p1': str(sp['P1_START']),
        'p1_1': rng(sp['P1_START'], sp['P1_2'] - 1),
        'p1_2': rng(sp['P1_2'], sp['P1_3'] - 1),
        'p1_3': rng(sp['P1_3'], sp['P1_4'] - 1),
        'p1_4': rng(sp['P1_4'], p1_end),
        'p2': str(sp['P2_START']),
        'p2_1': rng(sp['P2_START'], sp['P2_2'] - 1),
        'p2_2': rng(sp['P2_2'], sp['P2_3'] - 1),
        'p2_3': rng(sp['P2_3'], sp['P2_4'] - 1),
        'p2_4': rng(sp['P2_4'], p2_end),
    }

    # Pass 2: rebuild with exact TOC page numbers
    tracker2 = PageTracker()
    doc2 = QuickBasketDoc(OUT_PDF, tracker2, title='QuickBasket Software Testing Report', author='Premkumar S (1DT25IS411)')
    doc2.build(build_story(tracker2, toc_labels))
    print('Built PDF:', OUT_PDF)
    print('Total PDF pages:', tracker2.pdf_page)
    print('Exact TOC labels:', toc_labels)

if __name__ == '__main__':
    main()
