import { expect, it } from "vitest";
import { clock, timesIn } from "./times";

it.each<[string, number[]]>([
  ["Grädda mitt i ugnen ca 10-12 minuter.", [600]],
  ["Sjud under lock i 20 min och rör då och då.", [1200]],
  ["Fräs i 2 minuter. Koka sedan i 1½ timme.", [120, 5400]],
  ["Låt jäsa 1 timme och 15 minuter.", [4500]],
  ["Låt vila en kvart, eller en halvtimme.", [900, 1800]],
  ["Vispa i 30 sekunder", [30]],
  ["Koka i 5 till 7 minuter", [300]],
  ["Låt den fräsa med en minut.", [60]],
  ["Sätt ugnen på 250°C. Klicka ut 8 bullar.", []],
  ["Tillsätt 2 msk miso och 3 dl vatten, 4 minst", []],
  ["Rör om. 0 minuter", []],
])("%s", (step, want) => expect(timesIn(step)).toEqual(want));
it("shows a clock", () => expect([605, 3900, 0.4, -3].map(clock)).toEqual(["10:05", "1:05:00", "00:01", "00:00"]));
