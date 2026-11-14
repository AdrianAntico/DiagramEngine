import {open} from "node:fs/promises";

export async function readBoundedFile(path, limit, label) {
  const file = await open(path, "r");
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > limit)
      throw Error(label + " must be a regular file within its size limit.");
    const bytes = Buffer.allocUnsafe(info.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const {bytesRead} = await file.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== info.size) throw Error(label + " changed size while reading. Reopen and try again.");
    return bytes.subarray(0, offset);
  } finally {
    await file.close();
  }
}
