/** File types SI can read. Shared by the upload button (browser) and the extractor (server). */
export const TEXT_EXT = [
  "txt", "md", "markdown", "csv", "tsv", "json", "xml", "yaml", "yml", "html", "htm", "css", "log", "ini", "toml", "sql",
  "js", "jsx", "ts", "tsx", "py", "java", "c", "h", "cpp", "hpp", "cs", "go", "rs", "rb", "php", "swift", "kt", "kts",
  "sh", "bat", "ps1", "r", "m", "scala", "dart", "lua", "pl", "vue", "svelte", "tex", "srt", "vtt",
];
export const IMAGE_EXT = [".png", ".jpg", ".jpeg", ".webp", ".gif"];
export const ACCEPT = [".pdf", ".docx", ...IMAGE_EXT, ...TEXT_EXT.map((e) => "." + e)].join(",");
