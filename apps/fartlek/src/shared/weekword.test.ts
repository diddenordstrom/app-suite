import { describe, expect, it } from "vitest";
import { weekWord } from "./coach";

describe("weekWord", () => {
  it("reads the whole percent the runner sees", () => {
    expect(weekWord(-9.6)).toBe("building");
    expect(weekWord(-9.4)).toBe("calm");
    expect(weekWord(-25)).toBe("building");
    expect(weekWord(-25.6)).toBe("heavy");
    expect(weekWord(-30.4)).toBe("heavy");
    expect(weekWord(-30.6)).toBe("tooHeavy");
    expect(weekWord(4)).toBe("calm");
  });
});
