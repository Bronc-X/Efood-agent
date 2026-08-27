from __future__ import annotations

from io import BytesIO
from importlib import import_module
from zipfile import ZIP_DEFLATED, ZipFile

from docx import Document


def test_project_package_agent_reads_supported_files_as_one_folder_context():
    module = import_module("app.project_packages")
    document = Document()
    document.add_heading("道路绿化施工方案", level=1)
    document.add_paragraph("本项目包含乔木栽植、种植土回填和两年养护。")
    stream = BytesIO()
    document.save(stream)
    attachments = [
        {
            "id": "docx-1",
            "original_filename": "施工组织设计.docx",
            "relative_path": "合六路项目/技术文件/施工组织设计.docx",
            "content_type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "size": len(stream.getvalue()),
            "sha256": "a" * 64,
        },
        {
            "id": "image-1",
            "original_filename": "现场照片.jpg",
            "relative_path": "合六路项目/现场资料/现场照片.jpg",
            "content_type": "image/jpeg",
            "size": 8,
            "sha256": "b" * 64,
        },
    ]
    contents = {"docx-1": stream.getvalue(), "image-1": b"jpegdata"}

    result = module.read_project_folder(
        attachments,
        content_loader=lambda attachment: contents[str(attachment["id"])],
    )

    assert result["file_count"] == 2
    assert result["folder_name"] == "合六路项目"
    assert result["searchable_file_count"] == 1
    assert result["manual_review_file_count"] == 1
    assert result["document_types"] == ["施工组织", "现场图片"]
    assert "乔木栽植" in result["context_excerpt"]
    assert result["files"][0]["status"] == "indexed"
    assert result["files"][1]["status"] == "needs_ocr"


def test_folder_manifest_hash_changes_when_a_file_revision_changes():
    module = import_module("app.project_packages")
    original = [
        {"relative_path": "项目/合同.pdf", "size": 8, "sha256": "a" * 64},
        {"relative_path": "项目/验收.pdf", "size": 9, "sha256": "b" * 64},
    ]
    revised = [*original[:-1], {**original[-1], "sha256": "c" * 64}]

    assert module.build_folder_manifest_hash(original) != module.build_folder_manifest_hash(revised)


def test_project_package_agent_extracts_pdf_and_xlsx_text():
    module = import_module("app.project_packages")
    pdf = _text_pdf("Road landscaping construction plan")
    workbook = _minimal_xlsx("乔木数量", "120")
    attachments = [
        {
            "id": "pdf-1",
            "original_filename": "施工方案.pdf",
            "relative_path": "道路项目/技术文件/施工方案.pdf",
            "content_type": "application/pdf",
            "size": len(pdf),
            "sha256": "c" * 64,
        },
        {
            "id": "xlsx-1",
            "original_filename": "工程量清单.xlsx",
            "relative_path": "道路项目/清单/工程量清单.xlsx",
            "content_type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "size": len(workbook),
            "sha256": "d" * 64,
        },
    ]
    contents = {"pdf-1": pdf, "xlsx-1": workbook}

    result = module.read_project_folder(
        attachments,
        content_loader=lambda attachment: contents[str(attachment["id"])],
    )

    assert [item["status"] for item in result["files"]] == ["indexed", "indexed"]
    assert "Road landscaping construction plan" in result["context_excerpt"]
    assert "乔木数量" in result["context_excerpt"]


def _text_pdf(text: str) -> bytes:
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode("ascii")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length " + str(len(stream)).encode("ascii") + b" >>\nstream\n" + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    output = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for number, value in enumerate(objects, start=1):
        offsets.append(len(output))
        output.extend(f"{number} 0 obj\n".encode("ascii"))
        output.extend(value)
        output.extend(b"\nendobj\n")
    xref = len(output)
    output.extend(f"xref\n0 {len(objects) + 1}\n".encode("ascii"))
    output.extend(b"0000000000 65535 f \n")
    for offset in offsets[1:]:
        output.extend(f"{offset:010d} 00000 n \n".encode("ascii"))
    output.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode("ascii")
    )
    return bytes(output)


def _minimal_xlsx(first: str, second: str) -> bytes:
    stream = BytesIO()
    with ZipFile(stream, "w", ZIP_DEFLATED) as archive:
        archive.writestr(
            "[Content_Types].xml",
            """<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>""",
        )
        archive.writestr(
            "_rels/.rels",
            """<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>""",
        )
        archive.writestr(
            "xl/workbook.xml",
            """<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="清单" sheetId="1" r:id="rId1"/></sheets>
</workbook>""",
        )
        archive.writestr(
            "xl/_rels/workbook.xml.rels",
            """<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>""",
        )
        archive.writestr(
            "xl/worksheets/sheet1.xml",
            f"""<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>{first}</t></is></c><c r="B1" t="inlineStr"><is><t>{second}</t></is></c></row></sheetData>
</worksheet>""",
        )
    return stream.getvalue()
