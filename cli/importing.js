import { readFile, writeFile } from "node:fs/promises";
import { parse } from "csv-parse/sync";

/**
 * What the scripts share that update a page from an exported file. Perfect CMS runs them with the path of the
 * file that was dropped on the page, and shows the last line they print, also when they fail.
 */
export async function importing(run) {
  const file = process.argv[2];
  try {
    if (!file) throw new Error("Give the path of the exported file");
    console.log(await run(file));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

/** The rows of a file with these columns. `source` is what the file should have come from. */
export async function readRows(
  file,
  { source, columns, encoding = "utf8", ...options },
) {
  let rows = [];
  try {
    rows = parse(await readFile(file, encoding), {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
      ...options,
    });
  } catch {
    // Any other file can fail in many ways, and they all mean the same.
  }
  const isRight =
    rows.length > 0 && columns.every((column) => column in rows[0]);
  if (!isRight) throw new Error(`That isn't an export from ${source}`);
  return rows;
}

/** What's in a file in src/_data, or `none` before there is one. */
export const readData = async (name, none) => {
  try {
    return JSON.parse(await readFile(`src/_data/${name}.json`, "utf8"));
  } catch {
    return none;
  }
};

/** Writes all of them, after everything that can go wrong. */
export async function writeData(folder, files) {
  const all = { ...files, lastUpdated: { date: Date.now() } };
  for (const [name, data] of Object.entries(all)) {
    const text = JSON.stringify(data, null, 2);
    await writeFile(`src/_data/${folder}/${name}.json`, text, "utf8");
  }
}

/** "2 books", or nothing for none. */
export const counted = (count, thing) =>
  count > 0 ? `${count} ${thing}${count === 1 ? "" : "s"}` : "";
