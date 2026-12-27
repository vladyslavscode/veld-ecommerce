const ID = "content-ready";

/**
 * Asks the browser to hold the first frame until `ContentReady` has been parsed.
 * React shows streamed content no sooner than 300 ms after a frame that was
 * drawn without it, so a shell painted a few milliseconds early made the page
 * slower. Parsing to the end unblocks as well, so a failed page cannot hang.
 */
export function HoldFirstPaint() {
  // `blocking` is not in React's types yet.
  return <link rel="expect" href={`#${ID}`} {...{ blocking: "render" }} />;
}

/**
 * Put it last in the component that renders the main content, not beside it:
 * React may send a sibling in an earlier chunk than the content itself.
 */
export function ContentReady() {
  return <span id={ID} hidden />;
}
