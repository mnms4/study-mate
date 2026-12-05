import JSZip from 'jszip';
import { decodeXmlEntities } from './xml';

/** Reads `dc:title` from an OOXML package's core properties. */
export async function readPackageTitleFromZip(zip: JSZip): Promise<string | undefined> {
  const core = zip.file('docProps/core.xml');
  if (!core) return undefined;
  try {
    const xml = await core.async('string');
    const match = /<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i.exec(xml);
    const title = match?.[1] ? decodeXmlEntities(match[1]).trim() : '';
    return title.length > 0 ? title : undefined;
  } catch {
    return undefined;
  }
}

export async function readPackageTitleFromBuffer(
  buffer: ArrayBuffer,
): Promise<string | undefined> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    return await readPackageTitleFromZip(zip);
  } catch {
    return undefined;
  }
}
