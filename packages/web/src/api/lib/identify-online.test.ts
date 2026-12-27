import { describe, expect, test } from "bun:test";
import { cleanMusixmatchLyrics, identifyOnline, isMusixmatchPreview, parseMusixmatchSearch } from "./identify-online";

const AMAZING = `Amazing grace! How sweet the sound
That saved a wretch like me!
I once was lost, but now am found;
Was blind, but now I see.`;
const SUNG = "amazing grace how sweet the sound that saved a wretch like me i once was lost";

/** A fetch that answers from a table of URL fragments, and records what was asked. */
function fakeFetch(routes: [string, unknown][]) {
  const asked: string[] = [];
  const f = (async (url: string | URL | Request) => {
    const u = String(url);
    asked.push(u);
    const r = routes.find(([frag]) => u.includes(frag));
    return new Response(JSON.stringify(r ? r[1] : []), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { f, asked };
}
const mxmSearch = { message: { body: { track_list: [{ track: { track_id: 7, track_name: "Grace Song", artist_name: "Choir", has_lyrics: 1 } }] } } };
const mxmLyrics = (body: string) => ({ message: { body: { lyrics: { lyrics_body: body } } } });
const PREVIEW = `${AMAZING.split("\n").slice(0, 3).join("\n")}\n...\n\n******* This Lyrics is NOT for Commercial use *******\n(1409623846782)`;

describe("Musixmatch answers", () => {
  test("the free plan's preview is told apart from full lyrics", () => {
    expect(isMusixmatchPreview(PREVIEW)).toBe(true);
    expect(isMusixmatchPreview(AMAZING)).toBe(false);
    expect(cleanMusixmatchLyrics(PREVIEW)).not.toContain("Commercial");
    expect(parseMusixmatchSearch(mxmSearch)).toEqual([{ title: "Grace Song", artist: "Choir", trackId: 7 }]);
    expect(parseMusixmatchSearch({ message: { body: {} } })).toEqual([]);
  });
});

describe("finding a song online", () => {
  test("a licensed key's full lyrics are offered when they match the singing", async () => {
    const { f } = fakeFetch([["track.search", mxmSearch], ["track.lyrics.get", mxmLyrics(AMAZING)]]);
    const r = await identifyOnline({ heard: SUNG, musixmatchKey: "k", fetch: f });
    expect(r.found?.source).toBe("Musixmatch");
    expect(r.found?.title).toBe("Grace Song");
  });
  test("a free-plan preview is never offered as lyrics: the name fetches LRCLIB's words", async () => {
    const lrc = [{ id: 1, trackName: "Grace Song", artistName: "Choir", plainLyrics: AMAZING }];
    const { f, asked } = fakeFetch([["track.search", mxmSearch], ["track.lyrics.get", mxmLyrics(PREVIEW)], ["track_name=Grace", lrc]]);
    const r = await identifyOnline({ heard: SUNG, musixmatchKey: "k", fetch: f });
    expect(r.found?.source).toBe("LRCLIB (lrclib.net), named by Musixmatch");
    expect(r.found?.text).not.toContain("Commercial");
    expect(asked.some((u) => u.includes("q_lyrics="))).toBe(true);
  });
  test("no free lyrics anywhere: the song is named, with a web search, because its preview matched", async () => {
    const { f } = fakeFetch([["track.search", mxmSearch], ["track.lyrics.get", mxmLyrics(PREVIEW)]]);
    const r = await identifyOnline({ heard: SUNG, musixmatchKey: "k", fetch: f });
    expect(r.found).toBeNull();
    expect(r.identified?.title).toBe("Grace Song");
    expect(r.identified?.search).toContain("google.com/search");
  });
  test("a named song whose words were not sung is not offered", async () => {
    const { f } = fakeFetch([["track.search", mxmSearch], ["track.lyrics.get", mxmLyrics("Something else entirely\nNothing like it...")]]);
    const r = await identifyOnline({ heard: SUNG, musixmatchKey: "k", fetch: f });
    expect(r.found).toBeNull();
    expect(r.identified).toBeUndefined();
  });
  test("without keys only LRCLIB is asked", async () => {
    const { f, asked } = fakeFetch([]);
    await identifyOnline({ heard: SUNG, fetch: f });
    expect(asked.every((u) => u.startsWith("https://lrclib.net/"))).toBe(true);
  });
  test("Genius is also asked for the phrase sung over and over when the long words find nothing", async () => {
    const heard = "daddy igwe daddy igwe you are the alpha omega daddy igwe daddy igwe we lift your holy name daddy igwe";
    const hit = { response: { hits: [{ type: "song", result: { title: "Daddy Igwe", primary_artist: { name: "A Choir" } } }] } };
    const { f, asked } = fakeFetch([["genius.com/search?q=daddy%20igwe", hit], ["genius.com", { response: { hits: [] } }]]);
    const r = await identifyOnline({ heard, geniusToken: "t", fetch: f });
    expect(asked.filter((u) => u.includes("genius.com")).length).toBe(2);
    expect(r.identified?.title).toBe("Daddy Igwe");
    expect(r.identified?.by).toBe("Genius");
  });
});
