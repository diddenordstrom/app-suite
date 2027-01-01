import { eq } from "drizzle-orm";
import { createAuth, type DemoInstance } from "@homelab/server-kit";
import { bookKey } from "../shared/bookkey";
import { createApp } from "./app";
import { newInviteCode } from "./clubs";
import type { Config } from "./config";
import { createDb, type Db } from "./db";
import { attendance, books, clubGoals, clubs, copies, dayGoals, dayGoalSteps, copyClubs, copyHolders, copyQueue, favourites, goalClubs, goals, hearts, listBooks, lists, meetings, memberships, ownStamps, pastReadings, picks, pickWays, progress, readerLibraries, readings, reviews, series, seriesParts, sessions, sittings, slips, users } from "./db/schema";
import { addMonths } from "./turns";
import { createReader, today } from "./viewer";

const DAY = 86_400_000;

/**
 * A club of five in the middle of a made-up thriller, so that every page has something: slips the visitor can read,
 * slips further on that wait, one they hid from themselves, and a shelf of classics. People and lines are made up.
 */
export function seedHundoraDemo(db: Db, userId: number) {
  const now = Date.now();
  const day = (ago: number) => new Date(Date.parse(today()) - ago * DAY).toISOString().slice(0, 10);
  db.transaction(() => {
    const [me, ebba, nils, samira, tove] = ["Alex", "Ebba", "Nils", "Samira", "Tove"].map((name, i) => createReader(db, name, i === 0 ? userId : null).id);
    const club = db.insert(clubs).values({ name: "Söndagsklubben", inviteCode: newInviteCode(), turnMonth: today().slice(0, 7), createdAt: now - 60 * DAY }).returning().get();
    [ebba, me, nils, samira, tove].forEach((readerId, i) => db.insert(memberships).values({ clubId: club.id, readerId, host: readerId === me, turn: i, joinedAt: now - 60 * DAY + i }).run());

    const book = (title: string, author: string, year: number, chapters: number | null) =>
      db.insert(books).values({ key: bookKey(title, author), title, author, year, chapters, source: "manual", language: "swe", addedBy: ebba, createdAt: now - 50 * DAY }).returning().get().id;
    const granne = book("Grannen ovanpå", "Ida Berg", 2024, 38);
    const [glas, kallo, aniara, dune, rummet, ove] = [
      book("Doktor Glas", "Hjalmar Söderberg", 1905, null), book("Kallocain", "Karin Boye", 1940, null), book("Aniara", "Harry Martinson", 1956, 103),
      book("Dune", "Frank Herbert", 1965, 48), book("Röda rummet", "August Strindberg", 1879, 29), book("En man som heter Ove", "Fredrik Backman", 2012, 39),
    ];

    const reading = (readerId: number, bookId: number, pos: number, ago: number) => db.insert(readings).values({ readerId, bookId, status: "reading", pos, startedOn: day(14), updatedAt: now - ago * DAY }).run();
    [[me, 11], [ebba, 24], [nils, 17], [samira, 19], [tove, 6]].forEach(([r, pos], i) => reading(r, granne, pos, i / 3));
    [[13, 2], [11, 3], [8, 6], [4, 7], [2, 10], [0, 11]].forEach(([ago, pos]) => db.insert(progress).values({ readerId: me, bookId: granne, day: day(ago), pos }).run());
    reading(tove, ove, 12, 1);
    reading(samira, dune, 20, 2);

    const slip = (readerId: number, pos: number, text: string, ago: number, folded = false) => db.insert(slips).values({ readerId, bookId: granne, pos, text, folded, createdAt: now - ago * DAY }).run();
    slip(ebba, 1, "Läste första kapitlet på tåget och åkte förbi min station.", 13);
    slip(tove, 3, "Vem har en hiss som luktar mandel?", 8);
    slip(me, 4, "Det är vaktmästaren. Jag är helt säker.", 7, true);
    slip(nils, 7, "Jag litar inte på hissen.", 6);
    slip(samira, 11, "Grannen är lite för snäll.", 4);
    slip(ebba, 12, "Vänta. Vad stod det på dörren?", 5);
    slip(samira, 12, "Jag visste det. Jag visste det inte alls.", 4);
    slip(ebba, 19, "Okej, nu låser jag två gånger.", 2);
    slip(ebba, 24, "Ring mig när ni har kommit hit.", 1);

    const end = (readerId: number, bookId: number, ago: number, rating: number | null, line: string | null, more: Partial<typeof readings.$inferInsert> = {}) =>
      db.insert(readings).values({ readerId, bookId, status: "finished", pos: 100, posBefore: 0, endedOn: day(ago), endedAt: now - ago * DAY, updatedAt: now - ago * DAY, rating, line, ...more }).run();
    end(nils, glas, 9, 8, "Kort, ond och perfekt för en regnig söndag.", { stamps: [{ key: "hooked" }, { key: "creepy" }] });
    // Read twice, and better the second time.
    end(me, glas, 30, 9, "Läs den en natt när du inte kan sova.", { stamps: [{ key: "stays" }, { text: "Kollade låset", spoils: false }], nth: 2, startedOn: day(36) });
    db.insert(pastReadings).values({ readerId: me, bookId: glas, nth: 1, status: "finished", startedOn: day(560), endedOn: day(540), rating: 6, endedAt: now - 540 * DAY }).run();
    end(me, kallo, 45, 7, "Skriven då, handlar om nu.", { startedOn: day(58) });
    ([[glas, 155], [kallo, 207], [aniara, 210], [granne, 342]] as const).forEach(([id, pages]) => db.update(books).set({ pages }).where(eq(books.id, id)).run());
    // From the year before, so that there is more in all than this year.
    end(me, book("Pesten i Lindby", "Omar Lind", 2017, null), 400, 7, null, { startedOn: day(431) });
    end(me, book("Tre kilo salt", "Greta Holm", 2021, null), 430, 6, "Törstig hela vägen.");
    end(tove, kallo, 21, 8, "Drack te misstänksamt i en vecka.", { stamps: [{ key: "creepy" }, { key: "stays" }], longer: "Jag trodde att den skulle kännas gammal. Den kändes som i går.\n\nDet som sitter kvar är inte uppfinningen utan hur gärna alla vill bli ertappade. Läs den långsamt, och inte i samma vecka som du ska på utvecklingssamtal." });
    end(me, aniara, 70, 8, null, { pos: 103, startedOn: day(95), stamps: [{ key: "cried" }] });
    end(samira, aniara, 16, 9, "Läs den högt för någon.", { pos: 103, stamps: [{ key: "cried" }, { text: "Ringde min mamma", spoils: false }] });
    end(ebba, dune, 25, 7, "Sand överallt, även i sängen.", { pos: 48 });
    end(ebba, ove, 40, 8, "Han skulle ha hatat vår tvättstuga.", { pos: 39 });
    end(nils, rummet, 12, null, "Inte nu. Kanske i sommar.", { status: "given_up", pos: 9 });
    db.insert(readings).values({ readerId: me, bookId: rummet, status: "want", updatedAt: now }).run();

    ([[ebba, [dune, ove, glas, aniara]], [me, [glas, aniara, kallo]]] as const).forEach(([readerId, four]) => four.forEach((bookId, i) => db.insert(favourites).values({ readerId, place: i + 1, bookId }).run()));
    ([[nils, glas, [ebba, tove]], [samira, aniara, [me, nils, tove]], [me, glas, [nils]]] as const).forEach(([writerId, bookId, from]) => from.forEach((readerId) => db.insert(hearts).values({ writerId, bookId, readerId }).run()));

    // The library is made up too (library.ts), and answers for a few of the books.
    db.insert(readerLibraries).values({ readerId: me, library: "Demo1", name: "Lindby stadsbibliotek", town: "Lindby" }).run();
    // Paper books that go round: two at the visitor's, and one to stand in line for.
    for (const readerId of [me, nils]) db.insert(copyClubs).values({ readerId, clubId: club.id }).run();
    const copy = (bookId: number, ownerId: number, had: [number, number][], waits: number[]) => {
      const { id } = db.insert(copies).values({ bookId, ownerId, createdAt: now - had[0][1] * DAY }).returning().get();
      had.forEach(([readerId, ago], i) => db.insert(copyHolders).values({ copyId: id, readerId, since: day(ago), bought: i === 0 }).run());
      waits.forEach((readerId, i) => db.insert(copyQueue).values({ copyId: id, readerId, at: now - (9 - i) * DAY }).run());
    };
    copy(aniara, me, [[me, 80]], [tove]);
    copy(glas, nils, [[nils, 120], [tove, 70], [me, 35]], []);
    copy(kallo, nils, [[nils, 95], [samira, 40]], [ebba]);

    db.insert(ownStamps).values([{ readerId: me, text: "Kollade låset", createdAt: now }, { readerId: samira, text: "Ringde min mamma", createdAt: now }]).run();

    const month = today().slice(0, 7);
    const pick = db.insert(picks).values({ clubId: club.id, month, readerId: ebba, bookId: granne, placard: "Ingen bor däruppe. Någon går där.", why: "Den fick mig att tända i hallen." }).returning().get().id;
    ([[ebba, "have"], [nils, "borrow"], [samira, "listen"]] as const).forEach(([readerId, way]) => db.insert(pickWays).values({ pickId: pick, readerId, way }).run());
    const meeting = db.insert(meetings).values({ clubId: club.id, date: day(-12), place: "Hemma hos Samira", readTo: 20 }).returning().get().id;
    for (const readerId of [ebba, samira, nils]) db.insert(attendance).values({ meetingId: meeting, readerId }).run();
    // The visitor is next, so that choosing a book can be tried.
    db.insert(picks).values({ clubId: club.id, month: addMonths(month, 2), readerId: nils, bookId: dune }).run();

    const huset = db.insert(series).values({ name: "Huset på Lindgatan", createdAt: now }).returning().get().id;
    ([[granne, 1, "En hiss som luktar mandel, en granne ingen har sett och en nyckel som passar i fel dörr. Första delen om huset på Lindgatan."],
      [book("Hissen", "Ida Berg", 2024, 9), 1.5, "En lång novell från natten innan allt började."],
      [book("Källaren under oss", "Ida Berg", 2025, 40), 2, "När grannen är borta och huset är lugnt igen hittar vaktmästaren en trappa till."],
      [book("Alla har flyttat", "Ida Berg", 2026, 44), 3, "Bara ett namn är kvar på tavlan i porten, och det är ditt."]] as const)
      .forEach(([bookId, num, blurb]) => { db.insert(seriesParts).values({ seriesId: huset, bookId, num }).run(); db.update(books).set({ blurb }).where(eq(books.id, bookId)).run(); });

    // Half an hour a day, with some days when it was less.
    db.insert(dayGoals).values({ readerId: me, minutes: 30, days: [0, 1, 2, 3, 4, 5, 6] }).run();
    db.insert(dayGoalSteps).values({ readerId: me, day: day(13), minutes: 30 }).run();
    ([[1, 34], [2, 12], [3, 31], [4, 45], [5, 30], [6, 8], [7, 38], [8, 52], [10, 33], [11, 15], [12, 41], [13, 30]] as const).forEach(([ago, minutes]) => {
      const startedAt = Date.parse(`${day(ago)}T19:00:00Z`);
      db.insert(sittings).values({ readerId: me, bookId: granne, day: day(ago), startedAt, seconds: minutes * 60, endedAt: startedAt + minutes * 60_000 }).run();
    });

    const year = Number(today().slice(0, 4));
    db.insert(goals).values([{ readerId: me, year, target: 12 }, { readerId: ebba, year, target: 20 }, { readerId: samira, year, target: 6 }]).run();
    // Ebba shows hers. That Samira has one is for Samira to know.
    db.insert(goalClubs).values({ readerId: ebba, year, clubId: club.id }).run();
    db.insert(clubGoals).values({ clubId: club.id, year, target: 40 }).run();

    // Made-up papers, like the book.
    db.insert(reviews).values([
      { bookId: granne, addedBy: ebba, outlet: "Kvällsposten i Lindby", critic: "Greta Holm", rating: 8, quote: "Så obehaglig att jag tog trapporna i en vecka.", url: "https://example.com/grannen-ovanpa", createdAt: now - 9 * DAY },
      { bookId: granne, addedBy: samira, outlet: "Bokhyllan", rating: 9, quote: "Läs den, men inte ensam.", url: "https://example.com/bokhyllan", createdAt: now - 7 * DAY },
      { bookId: granne, addedBy: ebba, outlet: "Tidningen Trappan", quote: "Slutet är värt hela hissresan.", spoils: true, url: "https://example.com/trappan", createdAt: now - 3 * DAY },
    ]).run();
    db.update(books).set({ worldRating: 7.8, worldCount: 214 }).where(eq(books.id, granne)).run();

    const [vind, tag] = [book("Vindsnyckeln", "Ida Berg", 2025, 41), book("Sista tåget hem", "Omar Lind", 2019, 22)];
    db.insert(readings).values({ readerId: me, bookId: vind, status: "want", updatedAt: now - DAY }).run();
    const list = (values: Omit<typeof lists.$inferInsert, "createdAt" | "updatedAt">, items: [number, number, string | null, boolean?][]) => {
      const id = db.insert(lists).values({ ...values, createdAt: now - 20 * DAY, updatedAt: now - DAY }).returning().get().id;
      items.forEach(([bookId, readerId, why, whySpoils = false], i) => db.insert(listBooks).values({ listId: id, bookId, readerId, why, whySpoils, toAll: values.see === "all", place: i + 1, addedAt: now - (20 - i) * DAY }).run());
    };
    list({ nextFor: club.id, title: "", see: "club", othersAdd: true }, [[kallo, tove, "Kort, svensk och obehaglig."], [tag, samira, "Alla kommer gråta. Säger inte varför."], [aniara, nils, "Vi läser den högt för varandra."]]);
    list({ ownerId: me, title: "Böcker som höll mig vaken", see: "all", ranked: true }, [[glas, me, "Tunn men elak"], [aniara, me, "Ingen kommer hem. Jag visste ju det."], [kallo, me, "Drömde om den"], [granne, me, "Kollar fortfarande låset"]]);
    list({ ownerId: me, title: "Till pappas födelsedag", see: "me" }, [[ove, me, null], [rummet, me, null]]);
    list({ ownerId: ebba, title: "Läs på en kväll", see: "all", othersAdd: true }, [[glas, ebba, "Och ångra dig hela natten."], [kallo, nils, "Två kvällar, om man är ärlig."], [tag, ebba, "Den vänder på sista sidan. Bokstavligt talat.", true]]);
  });
}

/** Hundöra on one demo visitor's own database file (server-kit `createDemo` decides which). It calls no catalogue. */
export function openDemo(file: string, fresh: boolean, config: Config): DemoInstance {
  const db = createDb(file);
  if (fresh) {
    seedHundoraDemo(db, createAuth(db, config, { users, sessions }).demoUser().id);
    db.$client.pragma("wal_checkpoint(TRUNCATE)");
  }
  const app = createApp(db, { ...config, authMode: "demo" });
  return { fetch: app.fetch, close: () => db.$client.close() };
}
