import { describe, expect, it } from "vitest";
import { club, anon } from "./testing";
import type { Home, Profile } from "../shared/api";

describe("the four", () => {
  it("are chosen in order, seen by everyone, and on the front page when there are four", async () => {
    const { app, admin, id, people: [vera, sixten] } = await club(["Vera", "Sixten"]);
    const ids: number[] = [];
    for (const title of ["A", "B", "C", "D", "E"]) ids.push((await vera.post<{ id: number }>("/books", { title, author: "Ida Berg" })).id);
    const [a, b, c, d, e] = ids;
    const four = async (who: typeof vera, status = 200) => (await who.get<Profile>("/people/2", status)).four?.map((x) => x.title).join("");
    expect(await four(sixten)).toBe("");
    await vera.put("/me/four", { books: [c, a, b] });
    expect(await four(sixten)).toBe("CAB");
    expect((await sixten.get<Home>("/home")).four).toBeNull();
    await vera.put("/me/four", { books: [d, c, a, b] });
    expect(await four(vera)).toBe("DCAB");
    expect((await sixten.get<Home>("/home")).four).toMatchObject({ person: { name: "Vera" }, books: [{ title: "D" }, { title: "C" }, { title: "A" }, { title: "B" }] });
    // One's own aren't news.
    expect((await vera.get<Home>("/home")).four).toBeNull();
    await vera.put("/me/four", { books: [a, b, c, d, e] }, 400);
    await vera.put("/me/four", { books: [a, a] }, 400);
    await vera.put("/me/four", { books: [99] }, 400);
    expect(await four(vera)).toBe("DCAB");

    // Everyone is everybody in a club. Whoever was taken out of theirs sees only themselves.
    await sixten.post("/clubs", { name: "Annan" });
    await sixten.post(`/clubs/${id}/leave`);
    expect(await sixten.get<Profile>("/people/2")).toMatchObject({ friend: false, four: [{}, {}, {}, {}] });
    await admin.del(`/clubs/${id}/members/2`);
    await vera.get("/people/3", 404);
    expect(await four(vera)).toBe("DCAB");
    await anon(app).get("/people/2", 401);
    await admin.get("/people/99", 404);
  });
});
