import { expect, test } from "bun:test";
import { tokenize } from "./use-autofollow";

test("Yoruba tone marks do not split words, in either Unicode form", () => {
  const composed = "Ọlọ́run ni ọba".normalize("NFC");
  const decomposed = "ọlọ́run ni ọba".normalize("NFD");
  expect(tokenize(composed)).toEqual(["olorun", "ni", "oba"]);
  expect(tokenize(decomposed)).toEqual(["olorun", "ni", "oba"]);
});

test("a word heard with the wrong tone still matches", () => {
  expect(tokenize("ẹ̀sẹ̀")).toEqual(tokenize("ẹsẹ́"));
});

test("Igbo and Hausa letters keep their base letter", () => {
  expect(tokenize("Chineke dị ukwu")).toEqual(["chineke", "di", "ukwu"]);
  expect(tokenize("Ƙauna ta Allah")).toEqual(["ƙauna", "ta", "allah"]);
});

test("English is unchanged", () => {
  expect(tokenize("Amazing grace, how sweet the sound!")).toEqual(["amazing", "grace", "how", "sweet", "the", "sound"]);
});
