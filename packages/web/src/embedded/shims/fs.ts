/**
 * `node:fs/promises` for the tablet build.
 *
 * The API writes uploads, recordings and imports to disk. A tablet has no
 * disk the web view can reach, and those code paths are never taken there:
 * uploads go through the page's own media store (see session-media.ts) after
 * /api/media/presign answers 503. Anything that does reach here fails the way
 * a missing file does, so the route returns its normal error response.
 */
function unsupported(op: string): never {
  const err = new Error(`${op}: files are not available on this device`) as Error & { code: string };
  err.code = "ENOENT";
  throw err;
}

export const mkdir = async (..._a: unknown[]) => unsupported("mkdir");
export const writeFile = async (..._a: unknown[]) => unsupported("writeFile");
export const readFile = async (..._a: unknown[]): Promise<never> => unsupported("readFile");
export const readdir = async (..._a: unknown[]): Promise<never> => unsupported("readdir");
export const stat = async (..._a: unknown[]): Promise<never> => unsupported("stat");
export const unlink = async (..._a: unknown[]) => unsupported("unlink");
export const rm = async (..._a: unknown[]) => unsupported("rm");
export const access = async (..._a: unknown[]) => unsupported("access");
export const copyFile = async (..._a: unknown[]) => unsupported("copyFile");
export const open = async (..._a: unknown[]): Promise<never> => unsupported("open");
export const rename = async (..._a: unknown[]) => unsupported("rename");

export default { mkdir, writeFile, readFile, readdir, stat, unlink, rm, access, copyFile, rename, open };
