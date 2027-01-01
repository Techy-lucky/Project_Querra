import * as XLSX from "xlsx";

export function unmergeAndFillVerticalMerges(sheet) {
  const merges = sheet["!merges"] || [];
  if (!merges.length) {
    return sheet;
  }

  for (const merge of merges) {
    if (merge.s.r === merge.e.r) {
      continue;
    }

    const origin = sheet[XLSX.utils.encode_cell(merge.s)];
    if (!origin || origin.v === undefined || origin.v === null || origin.v === "") {
      continue;
    }

    for (let row = merge.s.r; row <= merge.e.r; row += 1) {
      for (let column = merge.s.c; column <= merge.e.c; column += 1) {
        if (row === merge.s.r && column === merge.s.c) {
          continue;
        }

        const address = XLSX.utils.encode_cell({ r: row, c: column });
        const cell = sheet[address];
        if (!cell || cell.v === undefined || cell.v === null || cell.v === "") {
          sheet[address] = {
            t: origin.t,
            v: origin.v,
            w: origin.w,
          };
        }
      }
    }
  }

  delete sheet["!merges"];
  return sheet;
}
