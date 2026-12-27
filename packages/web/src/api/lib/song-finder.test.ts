import { describe, expect, test } from "bun:test";
import { identifySong, indexSong, longestRun, lyricsSearchUrl, pickOnline, songTokens, titleHeardTimes, titleQueries, withoutSong } from "./song-finder";

const AMAZING = `Amazing grace! How sweet the sound
That saved a wretch like me!
I once was lost, but now am found;
Was blind, but now I see.

'Twas grace that taught my heart to fear,
And grace my fears relieved;`;

const HOW_GREAT = `O Lord my God, when I in awesome wonder
Consider all the worlds Thy hands have made
Then sings my soul, my Saviour God, to Thee
How great Thou art, how great Thou art`;

const GRACE_OTHER = `Your grace is enough
Your grace is enough for me
Great is your faithfulness O God`;

const lib = [
  indexSong({ id: "a", title: "Amazing Grace", text: AMAZING }),
  indexSong({ id: "h", title: "How Great Thou Art", text: HOW_GREAT }),
  indexSong({ id: "g", title: "Your Grace Is Enough", text: GRACE_OTHER }),
];

describe("song finder", () => {
  test("words in order make a run; little words alone do not count as real ones", () => {
    const r = longestRun(songTokens("and then how sweet the sound that saved"), songTokens(AMAZING));
    expect(r.length).toBe(6);
    expect(r.content).toBe(4); // how, sweet, sound, saved
  });

  test("finds the song from a sung line, with the line reached", () => {
    const f = identifySong("amazing grace how sweet the sound that saved a wretch like me", lib);
    expect(f?.id).toBe("a");
    expect(f?.line).toBe("That saved a wretch like me!");
  });

  test("a misheard word in the middle still finds it from the rest", () => {
    expect(identifySong("i once was lost but now and found was blind but now i see", lib)?.id).toBe("a");
  });

  test("shared words are not enough", () => {
    expect(identifySong("grace grace lord god thou art", lib)).toBeNull();
    expect(identifySong("good morning church please be seated", lib)).toBeNull();
  });

  test("the chorus finds a song whose title is not in its first line", () => {
    expect(identifySong("then sings my soul my saviour god to thee", lib)?.id).toBe("h");
  });

  test("title phrases: repeated ones first, never starting on a little word", () => {
    const q = titleQueries("how great thou art how great thou art");
    expect(q[0]).toBe("how great thou art");
    expect(q.every((p) => !/^(the|and|a|of) /.test(p))).toBe(true);
    expect(titleQueries("amazing grace how sweet the sound")).toContain("amazing grace");
    expect(titleQueries("amazing grace how sweet", ["amazing grace"])).not.toContain("amazing grace");
  });

  test("an online result is offered only when its lyrics hold what was sung", () => {
    const hits = [
      { title: "Amazing Grace", artist: "Someone", text: "Amazing grace is a film about Wilberforce" },
      { title: "Amazing Grace", artist: "Choir", text: AMAZING },
    ];
    const p = pickOnline("how sweet the sound that saved a wretch like me", hits);
    expect(p?.artist).toBe("Choir");
    expect(pickOnline("good morning church", hits)).toBeNull();
  });
});

describe("song finder in a big library", () => {
  // 30 songs that all say "all my life", "love", "lord": words that common prove nothing.
  const filler = Array.from({ length: 30 }, (_, i) =>
    indexSong({ id: `f${i}`, title: `Filler ${i}`, text: `All my life I love you Lord\nJesus my God song ${i}` }),
  );
  const faithful = indexSong({ id: "tf", title: "Too Faithful", text: "All my life you have been faithful\nTo me" });
  const big = [...lib, ...filler, faithful];
  test("a line made of common words and a few shared ones is not enough", () => {
    expect(identifySong("all my life you have been so good all my life", big)).toBeNull();
  });
  test("oh and O are the same word", () => {
    const ba = indexSong({ id: "ba", title: "Blessed Assurance", text: "Blessed assurance, Jesus is mine!\nO what a foretaste of glory divine!" });
    expect(identifySong("blessed assurance jesus is mine oh what a foretaste", [...big, ba])?.id).toBe("ba");
  });
});

describe("leaving out the song already up", () => {
  test("the end of the old song is dropped before the new one is looked up", () => {
    const up = indexSong({ id: "a", title: "Amazing Grace", text: AMAZING });
    const left = withoutSong("was blind but now i see come thou fount of every blessing", up);
    expect(left).toBe("come thou fount of every blessing");
    expect(titleQueries(left)[0]).toBe("come thou fount");
  });
  test("nothing up: words are kept", () => {
    expect(withoutSong("come thou fount", undefined)).toBe("come thou fount");
  });
});

describe("names from a search by the sung words", () => {
  test("a name counts only when its words were sung in a row", () => {
    expect(titleHeardTimes("Jesus Iye", "jesus iye jesus iye you are worthy")).toBe(2);
    expect(titleHeardTimes("Daddy Igwe", "igwe you are the alpha and omega")).toBe(0);
    expect(titleHeardTimes("Nara Ekele (Live) [feat. Choir]", "nara ekele nara ekele")).toBe(2);
    expect(titleHeardTimes("The", "the the the")).toBe(0);
  });
  test("the web search names the song and its singer", () => {
    expect(lyricsSearchUrl("Igwe", "Moses Bliss")).toContain(encodeURIComponent('"Igwe" Moses Bliss lyrics'));
  });
});
