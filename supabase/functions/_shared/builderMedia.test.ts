import { describe, expect, it } from "vitest";
import { directFile, embedLink, findMedia, instagramMedia, isMetaFile, largestInSrcset, sniff } from "./builderMedia.ts";

const at = "https://www.shop.example/about/";
const urls = (html: string) => findMedia(html, at).map((f) => f.url);

describe("findMedia", () => {
  it("offers one copy of a picture printed at many sizes, the largest", () => {
    expect(urls(`<img src="/u/cake-300x200.jpg" srcset="/u/cake-300x200.jpg 300w, /u/cake-1024x683.jpg 1024w, /u/cake-768x512.jpg 768w">`)).toEqual(["https://www.shop.example/u/cake-1024x683.jpg"]);
    expect(urls(`<a href="/u/cake.jpg"><img src="/u/cake-300x200.jpg"></a>`)).toEqual(["https://www.shop.example/u/cake.jpg"]);
  });
  it("reads lazy pictures, whose src is only a stand-in", () => {
    expect(urls(`<img src="data:image/svg+xml,%3Csvg%3E" data-src="https://cdn.example/a.jpg" width="1248" height="500">`)).toEqual(["https://cdn.example/a.jpg"]);
  });
  it("puts the site's own logo first and never calls a partner's logo theirs", () => {
    const f = findMedia(`<header><img class="site-logo" src="/brand.png" width="80" height="40"></header><img src="/front.jpg"><img class="partner" alt="Client logo" src="/dangote.png"><img class="logo" alt="NASA logo" src="/nasa.png">`, at);
    expect(f[0]).toMatchObject({ url: "https://www.shop.example/brand.png", hint: "logo" });
    expect(f.filter((x) => x.hint === "logo")).toHaveLength(1); // the others are still offered, as pictures
    expect(f).toHaveLength(4);
    expect(findMedia(`<img alt="Shop logo" src="/a.png">`, at)[0].hint).toBe("logo"); // the site's own name, no header
  });
  it("offers one site icon, the largest", () => {
    expect(urls(`<link rel="apple-touch-icon" sizes="72x72" href="/i-72x72-p.png"><link rel="apple-touch-icon" sizes="144x144" href="/i-144x144-p.png">`)).toEqual(["https://www.shop.example/i-144x144-p.png"]);
  });
  it("finds a logo stated in the page's own data", () => {
    expect(findMedia(`<script type="application/ld+json">{"@graph":[{"@type":"Organization","logo":{"@type":"ImageObject","url":"https://shop.example/l.png"}}]}</script>`, at)[0])
      .toMatchObject({ url: "https://shop.example/l.png", hint: "logo" });
  });
  it("leaves out icons, trackers, drawings and anything inside a script or comment", () => {
    expect(urls(`<img src="/i.png" width="24" height="24"><img src="/pixel.gif"><img src="/a.svg"><!-- <img src="/old.jpg"> --><script>x='<img src="/js.jpg">'</script><img src="javascript:alert(1)">`)).toEqual([]);
  });
  it("finds videos with their still, background photos, and YouTube players", () => {
    const f = findMedia(`<video poster="/p.jpg"><source src="/v.webm"><source src="/v.mp4"></video><div style="background-image:url(&quot;/hero.jpg&quot;)"></div><iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0"></iframe>`, at);
    expect(f.map((x) => [x.kind, x.url])).toEqual([
      ["video", "https://www.shop.example/v.mp4"], ["embed", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"], ["image", "https://www.shop.example/hero.jpg"]]);
    expect(f[0].thumb).toBe("https://www.shop.example/p.jpg");
  });
  it("keeps pictures apart when only the query tells them apart, and survives broken markup", () => {
    expect(urls(`<img src="/img.php?id=1&amp;s=2"><img src="/img.php?id=2">`)).toEqual(["https://www.shop.example/img.php?id=1&s=2", "https://www.shop.example/img.php?id=2"]);
    expect(urls(`<img src="/100%-wool.jpg"><img src="http://["><img alt='a > b' src=/plain.jpg><img`)).toContain("https://www.shop.example/100%-wool.jpg");
  });
  it("is quick on a hostile page", () => {
    const t = Date.now();
    findMedia("<video ".repeat(20_000) + "<picture>".repeat(20_000) + `<img srcset="${"a ".repeat(50_000)}">` + "background:".repeat(20_000), at);
    expect(Date.now() - t).toBeLessThan(3000);
  });
});

it("largestInSrcset copes with commas inside an address", () => {
  expect(largestInSrcset("https://c.example/w_300,h_200/a.jpg 300w, https://c.example/w_900,h_600/a.jpg 900w")).toBe("https://c.example/w_900,h_600/a.jpg");
  expect(largestInSrcset("/a.jpg 1x, /b.jpg 2x")).toBe("/b.jpg");
  expect(largestInSrcset("/only.jpg")).toBe("/only.jpg");
});

it("embedLink takes posts, never profiles or pages", () => {
  expect(embedLink("youtu.be/dQw4w9WgXcQ?si=x")).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  expect(embedLink("https://www.instagram.com/reel/ABC_123-x/?igsh=1")).toBe("https://www.instagram.com/reel/ABC_123-x/");
  expect(embedLink("https://www.tiktok.com/@shop.ng/video/7301?x=1")).toBe("https://www.tiktok.com/@shop.ng/video/7301");
  expect(embedLink("https://www.facebook.com/shop/videos/123456/")).toBe("https://www.facebook.com/shop/videos/123456/");
  for (const no of ["https://facebook.com/shop", "https://instagram.com/shop", "https://www.youtube.com/@shop", "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ", "not a link"]) expect(embedLink(no)).toBeNull();
});

it("directFile opens Drive and Dropbox share links", () => {
  expect(directFile("https://drive.google.com/file/d/1AbC-_x/view?usp=sharing")).toBe("https://drive.google.com/uc?export=download&id=1AbC-_x");
  expect(directFile("https://www.dropbox.com/s/x/a.jpg?dl=0")).toBe("https://www.dropbox.com/s/x/a.jpg?raw=1");
});

describe("instagramMedia", () => {
  const p = { username: "shop", profilePictureUrl: "https://scontent.cdninstagram.com/p.jpg", media: [
    { permalink: "https://www.instagram.com/p/AAAAAA/", caption: "New  cake", mediaType: "IMAGE", mediaUrl: "https://scontent.cdninstagram.com/a.jpg" },
    { permalink: "https://www.instagram.com/reel/BBBBBB/", caption: null, mediaType: "VIDEO", mediaUrl: "https://video.fbcdn.net/b.mp4", thumbnailUrl: "https://scontent.cdninstagram.com/b.jpg" },
    { permalink: "https://www.instagram.com/reel/CCCCCC/", caption: null, mediaType: "VIDEO", mediaUrl: null }] };
  it("offers only links until the business has agreed", () => {
    const f = instagramMedia(p, false);
    expect(f.map((x) => x.kind)).toEqual(["embed", "embed", "embed"]);
    expect(f.every((x) => x.file === null)).toBe(true);
  });
  it("offers the files once it has, and still links a video Meta withholds", () => {
    expect(instagramMedia(p, true).map((x) => [x.kind, x.hint, !!x.file])).toEqual([["image", "logo", true], ["image", null, true], ["video", null, true], ["embed", null, false]]);
  });
});

it("sniff trusts the bytes, and SVG or a web page is nothing", () => {
  const b = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  expect(sniff(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
  expect(sniff(b("\0\0\0\x18ftypmp42"))).toBe("video/mp4");
  expect(sniff(b("\0\0\0\x18ftypqt  "))).toBe("video/quicktime");
  expect(sniff(b("\0\0\0\x18ftypavif"))).toBe("image/avif");
  expect(sniff(b("<svg onload=x>"))).toBeNull();
  expect(sniff(b("<!doctype html>"))).toBeNull();
  expect(sniff(new Uint8Array())).toBeNull();
});

it("isMetaFile is not fooled by a lookalike", () => {
  expect(isMetaFile("scontent-los2-1.cdninstagram.com")).toBe(true);
  expect(isMetaFile("cdninstagram.com.evil.example")).toBe(false);
  expect(isMetaFile("notfbcdn.net")).toBe(false);
});
