/**
 * The Vifug API, loaded only by the page that is the server. Kept in its own
 * file so the screens that merely forward to it (projector, stage) never
 * download SQLite or the API code.
 */
import app from "../api";

export default app;
