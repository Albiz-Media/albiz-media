/**
 * Checks that a file's contents match the type it claims to be. The claimed
 * type is chosen by the sender, so it proves nothing on its own.
 *
 * This is not a virus scan: it only confirms the format's opening signature.
 */

const JPEG = Buffer.from([0xff, 0xd8, 0xff]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const startsWith = (file: Buffer, signature: Buffer) =>
  file.subarray(0, signature.length).equals(signature);

const CHECKS: Record<string, (file: Buffer) => boolean> = {
  "image/jpeg": file => startsWith(file, JPEG),
  "image/jpg": file => startsWith(file, JPEG),
  "image/png": file => startsWith(file, PNG),
  // PDF readers accept a few stray bytes before the header, so some real files have them
  "application/pdf": file => file.subarray(0, 1024).includes("%PDF-"),
};

/** False for a mismatch, and for any type without a known signature. */
export function matchesFileSignature(file: Buffer, mimeType: string): boolean {
  return CHECKS[mimeType.toLowerCase()]?.(file) ?? false;
}
