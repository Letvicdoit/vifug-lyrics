/**
 * Pictures and clips held in the tablet's own storage, served to other devices.
 *
 * A TV or phone that opens the tablet's address is another browser and cannot
 * read the tablet's storage, so it asks for each file here instead:
 * GET /api/session-media/<id>, answered by the page that holds the library.
 * Range requests are honoured so a video can start playing and be skipped
 * through without downloading the whole file first.
 */
import { sessionMediaBlob } from "../web/lib/session-media";

const MAX_PIECE = 2 * 1024 * 1024;

export const SESSION_MEDIA_PREFIX = "/api/session-media/";

export async function sessionMediaResponse(req: Request, id: string): Promise<Response> {
  const blob = await sessionMediaBlob(id);
  if (!blob) return new Response("Not found", { status: 404 });
  const size = blob.size;
  const headers: Record<string, string> = {
    "Content-Type": blob.type || "application/octet-stream",
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
  };
  const head = req.method === "HEAD";
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range")?.trim() ?? "");
  if (m && (m[1] || m[2])) {
    let start: number;
    let end: number;
    if (m[1] === "") {
      // "-N": the last N bytes.
      start = Math.max(0, size - Number(m[2]));
      end = size - 1;
    } else {
      start = Number(m[1]);
      end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    }
    // Each reply is capped: the bytes travel through the app one small message
    // at a time, and the player just asks for the next piece.
    end = Math.min(end, start + MAX_PIECE - 1);
    if (start >= size || start > end) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    headers["Content-Length"] = String(end - start + 1);
    return new Response(head ? null : blob.slice(start, end + 1), { status: 206, headers });
  }
  headers["Content-Length"] = String(size);
  return new Response(head ? null : blob, { status: 200, headers });
}
