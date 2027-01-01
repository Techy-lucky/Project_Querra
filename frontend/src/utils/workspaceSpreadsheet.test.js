import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { unmergeAndFillVerticalMerges } from "./workspaceSpreadsheet";

describe("Workspace spreadsheet parsing", () => {
  it("fills vertical merged cells before converting an Excel sheet to rows", () => {
    const workbook = XLSX.utils.book_new();
    const originalSheet = XLSX.utils.aoa_to_sheet([
      ["Department", "Employee"],
      ["Analytics", "Maya"],
      ["", "Aarav"],
      ["", "Isha"],
    ]);
    originalSheet["!merges"] = [XLSX.utils.decode_range("A2:A4")];
    XLSX.utils.book_append_sheet(workbook, originalSheet, "Employees");
    const fileContents = XLSX.write(workbook, {
      bookType: "xlsx",
      type: "array",
    });
    const importedWorkbook = XLSX.read(fileContents, { type: "array" });
    const sheet = importedWorkbook.Sheets[importedWorkbook.SheetNames[0]];

    unmergeAndFillVerticalMerges(sheet);

    expect(sheet["!merges"]).toBeUndefined();
    expect(
      XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: "",
        raw: false,
      }),
    ).toEqual([
      ["Department", "Employee"],
      ["Analytics", "Maya"],
      ["Analytics", "Aarav"],
      ["Analytics", "Isha"],
    ]);
  });

  it("keeps CSV rows unchanged when there are no merged cells", () => {
    const workbook = XLSX.read("name,score\nMaya,98\nAarav,95", {
      type: "string",
    });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];

    const rowsBefore = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
      raw: false,
    });
    unmergeAndFillVerticalMerges(sheet);
    const rowsAfter = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
      raw: false,
    });

    expect(rowsAfter).toEqual(rowsBefore);
  });
});
