import {
  counted,
  importing,
  readData,
  readRows,
  writeData,
} from "./importing.js";

const COLUMNS = [
  "Reading List ID",
  "ISBN-13",
  "Google Books ID",
  "Title",
  "Authors",
  "Started Reading",
  "Finished Reading",
  "Did Not Finish",
];

const toBook = (row) => ({
  id: row["Reading List ID"],
  isbn: row["ISBN-13"],
  googleId: row["Google Books ID"],
  title: row["Title"],
  author: row["Authors"]
    .split(";")
    .map((author) => author.split(",").reverse().join(" ").trim())
    .join("; "),
  startedReading: row["Started Reading"],
  finishedReading: row["Finished Reading"],
  didNotFinish: row["Did Not Finish"],
});

const yearOf = (book) => new Date(book.finishedReading).getFullYear();

await importing(async (file) => {
  const rows = await readRows(file, {
    source: "Reading List",
    columns: COLUMNS,
  });
  const books = rows
    .map(toBook)
    .sort((a, b) => new Date(b.finishedReading) - new Date(a.finishedReading));

  const finished = books.filter(
    (book) => book.finishedReading && !book.didNotFinish,
  );
  const read = [...new Set(finished.map(yearOf))].map((year) => ({
    year,
    books: finished.filter((book) => yearOf(book) === year),
  }));
  const inProgress = books.filter(
    (book) => book.startedReading && !book.finishedReading,
  );

  const before = (await readData("bookshelf/read", [])).flatMap(
    ({ books }) => books,
  );
  const startedBefore = await readData("bookshelf/inProgress", []);
  const without = (books, others) => {
    const ids = new Set(others.map(({ id }) => id));
    return books.filter(({ id }) => !ids.has(id)).length;
  };
  await writeData("bookshelf", { read, inProgress });

  const news = [
    [counted(without(finished, before), "book"), "finished"],
    [counted(without(inProgress, startedBefore), "book"), "started"],
    [counted(without(before, finished), "book"), "gone"],
  ];
  return (
    news
      .filter(([count]) => count)
      .map((words) => words.join(" "))
      .join(", ") || "No new books"
  );
});
