"""Export the selected book through the installed reader's linked print view."""

from hashlib import sha256
from time import monotonic

from . import _fail
from .preview import _browser, _json_bytes, _page


_SERIALIZE_PAGE = r"""(picture) => {
    const draft = picture.cloneNode(true);
    for (const link of draft.querySelectorAll('a[href]')) {
        const page = link.getAttribute('href').match(/^#de-print-page-(\d+)$/);
        if (page) link.setAttribute('href','page-'+page[1].padStart(4,'0')+'.svg');
    }
    return new XMLSerializer().serializeToString(draft);
}"""


def export_publication_vectors(book, reader, output, frame, channel, timeout):
    """Print linked vector pages in a network-isolated browser."""
    if any(node["ImageParams"]["src"] and not node["ImageParams"]["src"].startswith("data:")
           for page in book["pages"] for node in page["nodes"]):
        _fail("Vector publication requires embedded images")
    deadline = monotonic() + timeout

    def remaining():
        value = round((deadline - monotonic()) * 1000)
        if value <= 0:
            _fail("Vector publication time budget exhausted")
        return value

    papers = output / "svg-pages"
    papers.mkdir()
    records = []
    with _browser(channel, remaining()) as browser:
        with _page(browser, {key: frame[key] for key in ("width", "height")}, remaining(), reader) as page:
            with page.expect_popup(timeout=remaining()) as opened:
                page.get_by_role("button", name="Print document", exact=True).click(timeout=remaining())
            preview = opened.value
            figures = preview.locator("main > svg")
            for index, native in enumerate(book["pages"], 1):
                svg = figures.nth(index - 1).evaluate(_SERIALIZE_PAGE, timeout=remaining()).encode("utf-8")
                filename = f"page-{index:04}.svg"
                (papers / filename).write_bytes(svg)
                records.append({"id": native["id"], "title": native["title"], "file": filename,
                                "sha256": sha256(svg).hexdigest()})
            if figures.count() != len(records):
                _fail("The print view page count differs from the native book")
            preview.emulate_media(media="print")
            preview.set_default_timeout(remaining())
            preview.evaluate("document.fonts.ready")
            overflow = preview.locator("main").evaluate_all("""sheets => sheets.findIndex(sheet => {
                const page = sheet.getBoundingClientRect();
                const drawing = sheet.querySelector('svg').getBoundingClientRect();
                return drawing.height < 48 || drawing.bottom > page.bottom + 1 ||
                    sheet.scrollHeight > sheet.clientHeight + 1;
            })""")
            if overflow >= 0:
                _fail(f"Print heading leaves insufficient room on page {overflow + 1}. Shorten the page title or print separately.")
            remaining()
            pdf = preview.pdf(prefer_css_page_size=True, print_background=True)
            remaining()
            version = browser.version
    (output / "publication.pdf").write_bytes(pdf)
    (papers / "manifest.json").write_bytes(_json_bytes({
        "format": "DiagramEnginePublicationVectors", "version": 1, "browser": version,
        "pdfSha256": sha256(pdf).hexdigest(), "pages": records,
    }))
