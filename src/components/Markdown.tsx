"use client";
import { memo, useMemo } from "react";
import { Marked } from "marked";
import DOMPurify from "dompurify";
import hljs from "highlight.js";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const md = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    code({ text, lang }) {
      const language = (lang || "").split(/\s/)[0];
      let html: string;
      try {
        html = language && hljs.getLanguage(language) ? hljs.highlight(text, { language }).value : esc(text);
      } catch { html = esc(text); }
      return `<div class="codeblock"><div class="codeblock-head"><span>${esc(language || "code")}</span><button type="button" data-copy-code>Copy</button></div><pre><code class="hljs">${html}</code></pre></div>`;
    },
    image({ href, text }) {
      // Images SI created (or any image): click to open full size; SI's own images get a download button.
      const own = href.startsWith("/api/images/");
      return `<figure class="gen-figure"><a href="${esc(href)}" target="_blank" rel="noopener"><img src="${esc(href)}" alt="${esc(text)}" loading="lazy"></a>${
        own ? `<a class="gen-download" href="${esc(href)}?download=1" download aria-label="Download" title="Download">⬇</a>` : ""}</figure>`;
    },
    link({ href, text }) {
      return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
    },
  },
});

DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") { node.setAttribute("target", "_blank"); node.setAttribute("rel", "noopener noreferrer"); }
});

/** Renders AI Markdown safely (sanitized) with syntax-highlighted, copyable code blocks. */
export const Markdown = memo(function Markdown({ text, className }: { text: string; className?: string }) {
  const html = useMemo(
    () => DOMPurify.sanitize(md.parse(text || "", { async: false }) as string, { ADD_ATTR: ["target", "data-copy-code", "download", "loading"] }),
    [text],
  );
  return (
    <div
      className={className}
      dangerouslySetInnerHTML={{ __html: html }}
      onClick={(e) => {
        const btn = (e.target as HTMLElement).closest("[data-copy-code]") as HTMLButtonElement | null;
        if (!btn) return;
        const code = btn.closest(".codeblock")?.querySelector("code")?.textContent ?? "";
        navigator.clipboard.writeText(code).then(() => {
          btn.textContent = "✓";
          setTimeout(() => (btn.textContent = "Copy"), 1500);
        });
      }}
    />
  );
});
