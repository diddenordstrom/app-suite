import { expect, it } from "vitest";
import { parseIngredient } from "./amounts";
import { withSteps } from "./steps";

const where = (lines: string[], steps: string[]) => withSteps(lines.map((l) => parseIngredient(l)!), steps).map((i) => i.step);

it("puts ingredients with the step that names them first", () => {
  expect(where(["4 dl vetemjöl", "2 tsk bakpulver", "½ tsk salt", "50 g smör eller margarin", "2 dl mjölk", "ost"], [
    "Sätt ugnen på 250°C.",
    "Blanda vetemjöl, bakpulver och salt i en bunke. Finfördela smör i mjölblandningen. Tillsätt mjölk och rör ihop.",
    "Grädda mitt i ugnen.",
    "Servera med ost.",
  ])).toEqual([1, 1, 1, 1, 1, 3]);
});
it("knows them by their last word and in the definite form, but not inside other words", () => {
  expect(where(["3 dl röda linser", "1 gul lök", "2 morötter", "1 dl ris", "1 kg potatis, skalad", "dill"], ["Hacka löken och morötterna.", "Koka linserna och potatisen till en krispig risotto."])).toEqual([1, 0, 0, null, 1, null]);
});
it("doesn't mind how strong or fat they are", () => {
  expect(where(["½ dl ättika 12%", "2 dl gräddfil 12 %"], ["Koka.", "Rör ihop ättika och socker. Servera med gräddfil."])).toEqual([1, 1]);
});
it("leaves a recipe alone where it is said", () => {
  expect(withSteps([{ amount: 1, unit: "", name: "lök", step: 1 }, { amount: null, unit: "", name: "salt", step: null }], ["Salta. Lägg i salt.", "Hacka lök."]).map((i) => i.step)).toEqual([1, null]);
});
