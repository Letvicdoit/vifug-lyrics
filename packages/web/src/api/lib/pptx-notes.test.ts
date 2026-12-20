import { describe, expect, test } from "bun:test";
import { extractNotes } from "./pptx";

const notesXml = `<?xml version="1.0"?>
<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
<p:cSld><p:spTree>
<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr/><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr></p:sp>
<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>
<p:txBody><a:p><a:r><a:t>Thank the finance </a:t></a:r><a:r><a:t>team first</a:t></a:r></a:p><a:p/><a:p><a:r><a:t>Then the  numbers</a:t></a:r></a:p></p:txBody></p:sp>
<p:sp><p:nvSpPr><p:cNvPr id="4" name="Slide Number"/><p:cNvSpPr/><p:nvPr><p:ph type="sldNum"/></p:nvPr></p:nvSpPr>
<p:txBody><a:p><a:r><a:t>7</a:t></a:r></a:p></p:txBody></p:sp>
</p:spTree></p:cSld></p:notes>`;

describe("extractNotes", () => {
  test("reads only the notes body, line by line", () => {
    expect(extractNotes(notesXml)).toBe("Thank the finance team first\nThen the numbers");
  });
  test("no notes page, no notes", () => {
    expect(extractNotes(undefined)).toBe("");
  });
});
