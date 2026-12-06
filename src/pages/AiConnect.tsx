import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Check, Copy, Megaphone, Palette, Search, ShieldCheck, Terminal } from 'lucide-react';
import { applySeo } from '../lib/seo';
import { MCP_ENDPOINT, MCP_LIVE_SINCE, MCP_TOOLS, type CatalogueTool } from '../lib/mcp/catalogue';

/*
 * /ai-connect — NowOpen AI Connect, phase 2 of the MCP brief.
 *
 * Every claim on this page is something the server at /mcp does today. There
 * is no sign-in, so there is no "connected apps" list, no activity log and no
 * disconnect button: showing them empty would imply a feature that does not
 * exist. Phase 3 chose draft links over OAuth (see src/lib/mcp/draftLink.ts).
 *
 * Client instructions are limited to what the client documents for a remote
 * MCP server by URL. We do not claim one-click setup anywhere.
 *
 * The crawler version of this page lives in src/lib/marketingPageRender.ts and
 * its test checks the copy below says the same thing.
 */

const SEO_TITLE = 'NowOpen AI Connect — Use NowOpen Africa from your AI assistant';
const SEO_DESCRIPTION =
  'Connect Claude or any MCP-compatible AI assistant to NowOpen Africa to search businesses, creative services and advertising placements across Africa, and to prepare enquiries that you check and send yourself.';

const AREA_ICON: Record<CatalogueTool['area'], typeof Search> = {
  Business: Search,
  Media: Palette,
  Advertise: Megaphone,
};

const CLAUDE_CODE_COMMAND = `claude mcp add --transport http nowopen-africa ${MCP_ENDPOINT}`;

const JSON_CONFIG = `{
  "mcpServers": {
    "nowopen-africa": {
      "type": "http",
      "url": "${MCP_ENDPOINT}"
    }
  }
}`;

const CURL_EXAMPLE = `curl -s ${MCP_ENDPOINT} \\
  -H "Content-Type: application/json" \\
  -H "Accept: application/json, text/event-stream" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call",
       "params":{"name":"search_businesses",
                 "arguments":{"query":"hotel","location":"Abuja","limit":3}}}'`;

function CopyBlock({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard refused (permissions, insecure context): the text is still
      // selectable in the block, so nothing else to do.
    }
  };
  return (
    <div className="relative rounded-xl bg-gray-900 text-gray-100 border border-gray-800">
      <pre className="overflow-x-auto p-4 pr-24 text-[13px] leading-relaxed"><code>{text}</code></pre>
      <button
        type="button"
        onClick={copy}
        aria-label={`Copy ${label}`}
        className="absolute top-2 right-2 inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-sm font-medium transition"
      >
        {copied ? <Check size={16} /> : <Copy size={16} />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <h2 id={`${id}-title`} className="text-xl sm:text-[1.4rem] font-bold text-gray-900 dark:text-white mb-4">{title}</h2>
      {children}
    </section>
  );
}

export default function AiConnect() {
  useEffect(
    () => applySeo({ title: SEO_TITLE, description: SEO_DESCRIPTION, path: '/ai-connect', image: '/og-image.png' }),
    [],
  );

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <section className="text-white" style={{ background: 'linear-gradient(135deg, #1e3a5f 0%, #4c1d95 45%, #831843 100%)' }}>
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm">
            <Bot size={16} aria-hidden /> NowOpen AI Connect
          </p>
          <h1 className="mt-4 text-3xl sm:text-[2.6rem] leading-tight font-bold">Use NowOpen Africa from your AI assistant</h1>
          <p className="mt-4 text-base sm:text-lg text-blue-100 max-w-2xl">
            Connect Claude or any assistant that supports the Model Context Protocol, and ask it to find businesses,
            creative services and advertising placements listed on NowOpen Africa. Answers come with links back to the listing.
          </p>
          <p className="mt-3 text-sm text-blue-100/90">
            Live since {MCP_LIVE_SINCE}. No account needed to connect. Nothing is sent without you.
          </p>
          <div className="mt-6 max-w-2xl">
            <CopyBlock text={MCP_ENDPOINT} label="server address" />
          </div>
        </div>
      </section>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-14">
        <Section id="what" title="What your assistant can do">
          <p className="text-gray-700 dark:text-gray-300 leading-relaxed mb-6">
            Ten tools, across the three things NowOpen Africa does. Your assistant picks the right one from what you ask.
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {MCP_TOOLS.map((t) => {
              const Icon = AREA_ICON[t.area];
              return (
                <li key={t.name} className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5">
                  <div className="flex items-center gap-2 text-sm font-medium text-blue-700 dark:text-blue-300">
                    <Icon size={16} aria-hidden /> {t.area}
                  </div>
                  <h3 className="mt-2 font-mono text-[15px] font-semibold text-gray-900 dark:text-white break-words">{t.name}</h3>
                  <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t.summary}</p>
                  <p className="mt-3 text-sm text-gray-500 dark:text-gray-400 italic">“{t.example}”</p>
                </li>
              );
            })}
          </ul>
        </Section>

        <Section id="connect" title="Connect">
          <div className="space-y-8">
            <div>
              <h3 className="font-semibold text-gray-900 dark:text-white">Claude (claude.ai and the desktop app)</h3>
              <ol className="mt-2 list-decimal pl-5 space-y-1 text-gray-700 dark:text-gray-300">
                <li>Open Settings, then Connectors.</li>
                <li>Choose Add custom connector.</li>
                <li>Name it NowOpen Africa and paste the server address above. There is nothing to sign in to.</li>
              </ol>
            </div>
            <div>
              <h3 className="font-semibold text-gray-900 dark:text-white flex items-center gap-2"><Terminal size={18} aria-hidden /> Claude Code</h3>
              <p className="mt-2 mb-3 text-gray-700 dark:text-gray-300">Run this once in a terminal:</p>
              <CopyBlock text={CLAUDE_CODE_COMMAND} label="Claude Code command" />
            </div>
            <div>
              <h3 className="font-semibold text-gray-900 dark:text-white">Other MCP clients</h3>
              <p className="mt-2 mb-3 text-gray-700 dark:text-gray-300">
                Any client that can add a remote server over Streamable HTTP can use the same address. Clients configured with a JSON file usually take this shape:
              </p>
              <CopyBlock text={JSON_CONFIG} label="JSON configuration" />
              <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
                Setup screens differ from one assistant to the next and change often. If yours will not connect, <Link to="/contact" className="text-blue-700 dark:text-blue-300 underline">tell us which one</Link>.
              </p>
            </div>
          </div>
        </Section>

        <Section id="honest" title="What to expect from the answers">
          <ul className="space-y-3 text-gray-700 dark:text-gray-300">
            <li className="flex gap-3"><ShieldCheck size={20} className="shrink-0 mt-0.5 text-green-700 dark:text-green-400" aria-hidden /><span>Only published listings are returned. Each one says whether its owner has claimed it, or whether it was compiled from a public source and which one.</span></li>
            <li className="flex gap-3"><ShieldCheck size={20} className="shrink-0 mt-0.5 text-green-700 dark:text-green-400" aria-hidden /><span>Advertising prices are estimates from published rate cards unless a media owner has supplied them. Your assistant is told to call them estimates, not quotes, and to say when availability still needs confirming.</span></li>
            <li className="flex gap-3"><ShieldCheck size={20} className="shrink-0 mt-0.5 text-green-700 dark:text-green-400" aria-hidden /><span>Photos from image libraries are marked as stock, so nobody mistakes them for the real place.</span></li>
            <li className="flex gap-3"><ShieldCheck size={20} className="shrink-0 mt-0.5 text-green-700 dark:text-green-400" aria-hidden /><span>The connection cannot send messages, make bookings, claim listings or take payments. When you want to act, your assistant gives you a link that opens the form on NowOpen Africa already filled in. You check it, add your own details and send it yourself.</span></li>
          </ul>
        </Section>

        <Section id="privacy" title="Privacy">
          <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
            The tools only return information that is already public on NowOpen Africa. For each request we record which tool was used, how long it took and how many results it returned. We do not record what you asked, what a drafted message says, or who you are. A draft travels in the part of the link after the # sign, which browsers do not send to any server; it reaches NowOpen only when you press Send. Your connection’s IP address is used only to deliver the answer and to limit how fast one address can ask. See our <Link to="/privacy" className="text-blue-700 dark:text-blue-300 underline">privacy policy</Link>.
          </p>
        </Section>

        <Section id="developers" title="For developers">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-sm text-gray-700 dark:text-gray-300 mb-6">
            <div><dt className="font-semibold text-gray-900 dark:text-white">Endpoint</dt><dd className="break-all">{MCP_ENDPOINT}</dd></div>
            <div><dt className="font-semibold text-gray-900 dark:text-white">Transport</dt><dd>Streamable HTTP, stateless. Protocol 2026-07-28, with 2025 clients served too.</dd></div>
            <div><dt className="font-semibold text-gray-900 dark:text-white">Authentication</dt><dd>None. No tool changes anything. The four prepare and start tools return a NowOpen URL whose fragment (#draft=...) pre-fills a form; the person submits it in the browser.</dd></div>
            <div><dt className="font-semibold text-gray-900 dark:text-white">Limits</dt><dd>Up to 25 results a page and 100 deep; about 60 requests a minute per address.</dd></div>
          </dl>
          <p className="mb-3 text-gray-700 dark:text-gray-300">A tool call without an MCP client:</p>
          <CopyBlock text={CURL_EXAMPLE} label="curl example" />
          <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">
            Ask the server for <code className="font-mono">tools/list</code> to get every tool’s input schema. If NowOpen’s data cannot be reached, a tool returns an error rather than an empty result.
          </p>
        </Section>

        <Section id="next" title="Coming next">
          <p className="text-gray-700 dark:text-gray-300 leading-relaxed">
            Showing your own businesses and enquiries to your assistant needs a way to sign in that gives it only what it needs, and no more. We will add it when we can offer that. Until then the connection never holds your NowOpen account.
          </p>
        </Section>
      </div>
    </div>
  );
}
