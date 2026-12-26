/**
 * A stock cover at the size a card draws it.
 *
 * The stored address asks Pexels for 1880 x 1300. A directory card is about
 * 220 px wide, and a page of sixty of them was tens of megabytes on a phone.
 * Pexels resizes by query string, so the same photograph comes back at 480 x
 * 360. Any other address is returned as it is.
 */
export function cardImage(url: string): string {
  if (!/^https:\/\/images\.pexels\.com\/photos\//.test(url)) return url;
  return `${url.split('?')[0]}?auto=compress&cs=tinysrgb&fit=crop&w=480&h=360`;
}
