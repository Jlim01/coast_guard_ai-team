// lessons/<차시>/page.md 들을 읽어 lessons/lessons.json(사이드바·목록용)을 만든다.
// 차시를 추가·수정한 뒤 `node scripts/build-lessons.mjs`로 다시 만들어 커밋한다.
// (사이트는 lessons.json에 없는 새 차시 폴더도 GitHub API로 찾아 보여 준다)
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join, relative, posix } from "node:path";

const root = join(import.meta.dirname, "..", "lessons");

function frontmatter(text) {
  const m = text.match(/^﻿?---\r?\n([\s\S]*?)\r?\n---/);
  const data = {};
  if (m) {
    for (const line of m[1].split(/\r?\n/)) {
      const i = line.indexOf(":");
      if (i > 0) data[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    }
  }
  return data;
}

function firstHeading(text) {
  const m = text.match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : null;
}

function walk(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const lessons = readdirSync(root)
  .filter((d) => statSync(join(root, d)).isDirectory() && existsSync(join(root, d, "page.md")))
  .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
  .map((id) => {
    const dir = join(root, id);
    const text = readFileSync(join(dir, "page.md"), "utf8");
    const fm = frontmatter(text);
    // 자료 = 차시 폴더 안의 .md가 아닌 파일 (본문용 그림을 모아 둔 images/ 폴더는 제외)
    const files = walk(dir)
      .map((p) => ({ path: relative(dir, p).split("\\").join(posix.sep), size: statSync(p).size }))
      .filter((f) => !f.path.endsWith(".md") && !f.path.startsWith("images/"));
    const subpages = readdirSync(dir)
      .filter((f) => f.endsWith(".md") && f !== "page.md")
      .map((f) => {
        const t = readFileSync(join(dir, f), "utf8");
        return { slug: f.replace(/\.md$/, ""), title: frontmatter(t).title || firstHeading(t) || f };
      });
    return {
      id,
      title: fm.title || firstHeading(text) || `${Number(id)}차시`,
      date: fm.date || "",
      summary: fm.summary || "",
      files,
      subpages,
    };
  });

writeFileSync(join(root, "lessons.json"), JSON.stringify({ lessons }, null, 2) + "\n");
console.log(`lessons.json: ${lessons.length}개 차시`);
