/** An error written for the user: the panel shows its message exactly as written. */
export class ExportError extends Error {
  override name = "ExportError";
}

/** The page blocked both clipboard paths; the panel steers the user to a download instead. */
export class ClipboardBlocked extends Error {
  override name = "ClipboardBlocked";
}
