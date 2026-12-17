// [AGENT-43] A property list as macOS reads it, written one way: the launchd agent's (`macos.ts`) and the service app's
// `Info.plist` (`scripts/lib/agent-service-app.ts`): the XML header and its escaping.

/** `text` escaped for a plist's XML. */
export const plistXml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A whole plist whose top dictionary holds `entries` (lines already indented), after an optional `comment` line. */
export const plistText = (entries: string, comment?: string): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
${comment === undefined ? '' : `<!-- ${plistXml(comment)} -->\n`}<plist version="1.0">
<dict>
${entries}
</dict>
</plist>
`;
