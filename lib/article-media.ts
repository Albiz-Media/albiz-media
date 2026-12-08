import { blobStorageService } from "@/lib/blob-storage";

// Uploaded files are served through addresses that expire. Posts renew theirs when
// read; this does the same for the images and videos inside an article body.
//
// Only addresses of files uploaded as post media are renewed, so an article can
// never be used to obtain a link to a private file such as a message attachment.
const STORED_MEDIA = /(\ssrc=")(https:\/\/[a-z0-9]+\.blob\.core\.windows\.net\/[^"]+)(")/g;
const ARTICLE_BLOB = /^users\/\d+\/(?:posts|videos)\/[\w-]+\.\w+$/;

function renew(address: string): string {
  const blobName = blobStorageService.extractBlobName(address.replace(/&amp;/g, "&"));
  if (!blobName || !ARTICLE_BLOB.test(blobName)) return address;
  return blobStorageService.resolveMediaUrl(address.replace(/&amp;/g, "&")) ?? address;
}

export function refreshArticleMedia<T>(paragraphs: T): T {
  if (!Array.isArray(paragraphs) || !blobStorageService.isAvailable) return paragraphs;
  return paragraphs.map(p =>
    typeof p === "string" ? p.replace(STORED_MEDIA, (_m, start, address, end) => start + renew(address) + end) : p,
  ) as T;
}
