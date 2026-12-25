import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  counted,
  importing,
  readData,
  readRows,
  writeData,
} from "./importing.js";

/**
 * Only for the order of the sets, and their names. The project is deprecated: once it's archived, look up the dates
 * of new sets by name at TCGdex, whose ids are different.
 */
const SETS =
  "https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/sets/en.json";
const CACHED = ".cache/pokemon-sets.json";

/** The one place that knows where the pictures are. */
const imageOf = (id) => `https://images.scrydex.com/pokemon/${id}/large`;

const EEVEELUTIONS = [
  "Eevee",
  "Vaporeon",
  "Jolteon",
  "Flareon",
  "Espeon",
  "Umbreon",
  "Leafeon",
  "Glaceon",
  "Sylveon",
];

/** Sets that aren't in the list. */
const OTHER_SETS = {
  mcd24: { name: "McDonald's Collection 2024", releaseDate: "2025/01/21" },
};

async function loadSets() {
  try {
    const answer = await fetch(SETS, { signal: AbortSignal.timeout(15000) });
    if (!answer.ok) throw new Error(`${answer.status}`);
    const text = await answer.text();
    JSON.parse(text);
    await mkdir(".cache", { recursive: true });
    await writeFile(CACHED, text, "utf8");
  } catch {
    // Offline, the last one will do.
  }
  try {
    const sets = JSON.parse(await readFile(CACHED, "utf8"));
    return new Map(sets.map((set) => [set.id, set]));
  } catch {
    throw new Error("The list of sets couldn't be downloaded");
  }
}

/** As the images and the list of sets have it. */
const fixId = (id) =>
  id
    .replace("sv105b", "zsv10pt5")
    .replace("sv105w", "rsv10pt5")
    .replace(/(sv[0-9])(5)-/, "$1pt$2-");

function toSets(rows, known) {
  const sets = new Map();
  for (const { Id, Name, Set: setName } of rows) {
    const id = fixId(Id);
    const [setId, number] = id.split("-");
    if (!sets.has(setId)) {
      const about = known.get(setId) ?? OTHER_SETS[setId];
      sets.set(setId, {
        id: setId,
        name: about?.name ?? setName,
        releaseDate: about?.releaseDate ?? null,
        cards: new Map(),
      });
    }
    const image = { large: imageOf(id) };
    sets.get(setId).cards.set(id, { id, name: Name, number, images: image });
  }
  return (
    [...sets.values()]
      // Without a date, a set is probably new.
      .sort((a, b) =>
        (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999"),
      )
      .map((set) => ({
        ...set,
        cards: [...set.cards.values()].sort(
          (a, b) => numberOf(a) - numberOf(b),
        ),
      }))
  );
}
/** Some have letters before it, as in "BW90" or "GG44". */
const numberOf = ({ number }) => parseInt(number.replace(/^\D+/, "")) || 0;

const cardsIn = (lists) =>
  new Set(
    lists.flat().flatMap((set) =>
      // Data from before this script can be without some ids.
      set.cards.map(({ id, number }) => id ?? `${set.id}-${number}`),
    ),
  );

await importing(async (file) => {
  const rows = await readRows(file, {
    source: "Dex",
    columns: ["Category", "Set", "Id", "Name", "Price"],
    encoding: "utf-16le",
    delimiter: ";",
  });
  const known = await loadSets();
  const mine = rows.filter((card) => card.Category === "My Collection");
  const data = {
    myCollection: toSets(
      mine.filter((card) => card.Price !== "—" && card.Price > "$0.99"),
      known,
    ),
    wishlist: toSets(
      rows.filter((card) => card.Category === "Wishlist"),
      known,
    ),
    eeveelutions: toSets(
      mine.filter((card) =>
        EEVEELUTIONS.some((name) => name.includes(card.Name)),
      ),
      known,
    ),
  };

  const names = Object.keys(data);
  const before = cardsIn(
    await Promise.all(names.map((name) => readData(`pokemon/${name}`, []))),
  );
  const now = cardsIn(Object.values(data));
  await writeData("pokemon", data);

  const undated = [
    ...new Set(
      Object.values(data)
        .flat()
        .filter((set) => !set.releaseDate)
        .map((set) => set.name),
    ),
  ];
  const added = counted(now.difference(before).size, "card");
  const gone = counted(before.difference(now).size, "card");
  const news = [
    added && `${added} added`,
    gone && `${gone} gone`,
    undated.length > 0 && `no date yet for ${undated.join(", ")}`,
  ];
  return news.filter(Boolean).join(", ") || "No new cards";
});
