package com.vifug.tv;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import org.junit.Test;

public class BeaconTest {
    private static Beacon parse(String json, String host) {
        byte[] b = json.getBytes(StandardCharsets.UTF_8);
        return Beacon.parse(b, b.length, host, 1000L);
    }

    @Test
    public void readsWhatTheDesktopAppSends() {
        // Exactly what packages/desktop/electron/beacon.ts broadcasts.
        Beacon b = parse("{\"vifug\":1,\"name\":\"CHURCH-LAPTOP\",\"port\":7373,\"v\":\"1.41.0\"}", "192.168.1.20");
        assertNotNull(b);
        assertEquals("CHURCH-LAPTOP", b.name);
        assertEquals("http://192.168.1.20:7373", b.origin());
        assertEquals("192.168.1.20:7373", b.id());
        assertEquals("1.41.0", b.version);
    }

    @Test
    public void takesTheAddressFromTheSenderNotTheMessage() {
        Beacon b = parse("{\"vifug\":1,\"name\":\"x\",\"port\":7373,\"host\":\"6.6.6.6\"}", "10.0.0.9");
        assertEquals("10.0.0.9", b.host);
    }

    @Test
    public void ignoresAnythingElse() {
        assertNull(parse("not json", "192.168.1.20"));
        assertNull(parse("{\"vifug\":2,\"port\":7373}", "192.168.1.20"));
        assertNull(parse("{\"port\":7373}", "192.168.1.20"));
        assertNull(parse("{\"vifug\":1,\"port\":0}", "192.168.1.20"));
        assertNull(parse("{\"vifug\":1,\"port\":70000}", "192.168.1.20"));
        assertNull(parse("{\"vifug\":1,\"port\":7373}", "fe80::1"));
        assertNull(parse("{\"vifug\":1,\"port\":7373}", null));
    }

    @Test
    public void namesFallBackAndAreShortened() {
        assertEquals("192.168.1.20", parse("{\"vifug\":1,\"port\":7373,\"name\":\"  \"}", "192.168.1.20").name);
        StringBuilder long80 = new StringBuilder();
        for (int i = 0; i < 80; i++) long80.append('a');
        assertEquals(60, parse("{\"vifug\":1,\"port\":7373,\"name\":\"" + long80 + "\"}", "192.168.1.20").name.length());
    }

    @Test
    public void typedAddresses() {
        assertEquals("http://192.168.1.20:7373", Beacon.normalizeOrigin("192.168.1.20:7373"));
        assertEquals("http://192.168.1.20:7373", Beacon.normalizeOrigin("  http://192.168.1.20:7373/ "));
        assertEquals("http://laptop.local:4200", Beacon.normalizeOrigin("laptop.local:4200/#/projector"));
        assertEquals("https://app.vifug.com", Beacon.normalizeOrigin("https://app.vifug.com"));
        assertEquals("http://192.168.1.20", Beacon.normalizeOrigin("192.168.1.20"));
        assertNull(Beacon.normalizeOrigin(""));
        assertNull(Beacon.normalizeOrigin("   "));
        assertNull(Beacon.normalizeOrigin("ftp://x.example"));
        assertNull(Beacon.normalizeOrigin(null));
    }

    @Test
    public void versions() {
        assertTrue(UpdateCheck.isNewer("1.0.1", "1.0.0"));
        assertTrue(UpdateCheck.isNewer("v2.0.0", "1.9.9"));
        assertTrue(UpdateCheck.isNewer("1.10.0", "1.9.0"));
        assertFalse(UpdateCheck.isNewer("1.0.0", "1.0.0"));
        assertFalse(UpdateCheck.isNewer("0.9.0", "1.0.0"));
        assertFalse(UpdateCheck.isNewer("garbage", "1.0.0"));
    }

    @Test
    public void picksTheNewestTvReleaseOnly() {
        String json = "[{\"tag_name\":\"v1.41.0\",\"html_url\":\"d\"},{\"tag_name\":\"tablet-v2.0.1\",\"html_url\":\"t\"},"
                + "{\"tag_name\":\"tv-v1.2.0\",\"draft\":true,\"html_url\":\"draft\"},"
                + "{\"tag_name\":\"tv-v1.1.0\",\"html_url\":\"https://github.com/o/r/releases/tag/tv-v1.1.0\"},{\"tag_name\":\"tv-v1.0.0\",\"html_url\":\"old\"}]";
        UpdateCheck.Result r = UpdateCheck.newestTv(json);
        assertNotNull(r);
        assertEquals("1.1.0", r.version);
        assertEquals("https://github.com/o/r/releases/tag/tv-v1.1.0", r.url);
        assertNull(UpdateCheck.newestTv("[{\"tag_name\":\"v1.41.0\"}]"));
        assertNull(UpdateCheck.newestTv("oops"));
    }

    @Test
    public void extraScreensComeFromTheLaptopSettings() {
        String json = "{\"config\":{\"remote\":{\"pin\":\"4731\"},\"screens\":["
                + "{\"id\":\"foyer\",\"name\":\"Foyer\",\"displayId\":null},"
                + "{\"id\":\"main\",\"name\":\"Main screen\"},"
                + "{\"id\":\"Bad Id\",\"name\":\"nope\"},"
                + "{\"id\":\"overflow-2\",\"name\":\"  \"}]}}";
        java.util.List<ExtraScreens.Screen> s = ExtraScreens.parse(json);
        assertEquals(2, s.size());
        assertEquals("foyer", s.get(0).id);
        assertEquals("Foyer", s.get(0).name);
        assertEquals("overflow-2", s.get(1).id);
        assertEquals("overflow-2", s.get(1).name);
        assertEquals(0, ExtraScreens.parse("{\"config\":{}}").size());
        assertEquals(0, ExtraScreens.parse("oops").size());
    }

    @Test
    public void eachScreenHasItsOwnPage() {
        String o = "http://192.168.1.20:7373";
        assertEquals(o + "/#/projector?instant=1", ExtraScreens.pageUrl(o, "projector", null));
        assertEquals(o + "/#/projector?instant=1", ExtraScreens.pageUrl(o, "projector", "main"));
        assertEquals(o + "/#/projector?instant=1&screen=foyer", ExtraScreens.pageUrl(o, "projector", "foyer"));
        assertEquals(o + "/#/stage?instant=1", ExtraScreens.pageUrl(o, "stage", "foyer"));
        assertEquals(o + "/#/projector?instant=1", ExtraScreens.pageUrl(o, "projector", "../x"));
    }
}
