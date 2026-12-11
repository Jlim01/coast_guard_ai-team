// AI 항해단 교육 자료 — 해시 라우팅 한 장짜리 사이트 (GitHub Pages)
//   #/            홈(차시 목록)
//   #/02          2차시 페이지 (lessons/02/page.md)
//   #/02/prompts  2차시 하위 페이지 (lessons/02/prompts.md)
//   #/02/edit     2차시 페이지 편집 (운영진)
//   #/new         새 페이지 (운영진)
//   #/settings    편집 설정: GitHub 키 등록, 비밀번호 바꾸기 (운영진)
//
// 편집 방식: 사이트에서 고치고 "저장"을 누르면 브라우저가 GitHub API로 이 저장소에 바로 커밋한다.
// GitHub 토큰은 편집 비밀번호로 암호화해 editor-key.json에만 두고, 비밀번호를 맞혀야 풀린다.
(async function () {
  "use strict";

  const REPO = "Jlim01/coast_guard_ai-team";
  const BRANCH = "main";
  const API = "https://api.github.com/repos/" + REPO;
  const KEY_FILE = "editor-key.json";
  const FILE_EXT = /\.(pptx?|pdf|docx?|xlsx?|hwpx?|zip|csv|txt|png|jpe?g|gif|webp|mp4)$/i;
  const IMG_EXT = /\.(png|jpe?g|gif|webp)$/i;
  const MAX_UPLOAD = 50 * 1024 * 1024;

  // 처음 설정 전(editor-key.json이 없을 때)만 쓰는 비밀번호 확인용 해시. 설정 뒤에는 암호 해제 성공 여부로 확인한다.
  const SETUP_HASH = "df4cfd5f1632a057da4ed3c7796a1467402c34cc0180ed8345df6c2ce7c1189a";
  const SETUP_SALT = "ai-voyagers-lessons:";
  const DEFAULT_HINT = "w~!";
  const SESSION_KEY = "editor-session-v2";
  const SESSION_MS = 30 * 60 * 1000;
  const OVERRIDE_KEY = "fresh-content-v1";
  const OVERRIDE_MS = 5 * 60 * 1000; // 저장 직후 Pages가 다시 빌드되기 전까지 방금 저장한 내용을 보여 준다

  const view = document.getElementById("view");
  const crumbs = document.getElementById("crumbs");
  const actions = document.getElementById("top-actions");
  const navLessons = document.getElementById("nav-lessons");
  const navTools = document.getElementById("nav-tools");
  const sidebar = document.getElementById("sidebar");
  const scrim = document.getElementById("scrim");
  const menuBtn = document.getElementById("menu-btn");

  let lessons = null;
  let lessonsPromise = null;
  let leaveGuard = null; // 편집 중 저장 안 한 내용이 있으면 함수

  // ================= 공통 =================
  function el(tag, attrs, children) {
    const n = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    (children || []).forEach((c) => { if (c != null && c !== false) n.append(c); });
    return n;
  }
  const pad = (id) => String(id).padStart(2, "0");
  const lessonLabel = (id) => Number(id) + "차시";
  function fmtSize(b) {
    if (b == null) return "";
    if (b < 1024) return b + " B";
    if (b < 1048576) return Math.round(b / 1024) + " KB";
    return (b / 1048576).toFixed(1) + " MB";
  }
  function fmtDate(d) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || "");
    return m ? m[1] + "년 " + Number(m[2]) + "월 " + Number(m[3]) + "일" : d || "";
  }
  function today() {
    const d = new Date(), z = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate());
  }
  function ss(k, v) {
    try {
      if (v === undefined) return sessionStorage.getItem(k);
      if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v);
    } catch (e) { return null; }
  }
  function parseFrontmatter(text) {
    text = text.replace(/^﻿/, "");
    const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
    const data = {};
    if (!m) return { data, body: text };
    m[1].split(/\r?\n/).forEach((line) => {
      const i = line.indexOf(":");
      if (i > 0) data[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    });
    return { data, body: text.slice(m[0].length) };
  }
  const safeDecode = (x) => { try { return decodeURIComponent(x); } catch (e) { return x; } };
  const oneLine = (s) => String(s || "").replace(/[\r\n]+/g, " ").trim();
  function pageText(fm, body) {
    return "---\ntitle: " + oneLine(fm.title) + "\ndate: " + oneLine(fm.date) + "\nsummary: " + oneLine(fm.summary) + "\n---\n\n" + body.replace(/\s+$/, "") + "\n";
  }
  function toast(text, kind) {
    const t = el("div", { class: "toast" + (kind ? " " + kind : ""), role: "status", text });
    document.body.append(t);
    setTimeout(() => t.classList.add("out"), kind === "error" ? 6000 : 3500);
    setTimeout(() => t.remove(), kind === "error" ? 6600 : 4100);
  }

  // 저장 직후의 내용(Pages 반영 전)을 잠깐 기억
  function overrides() { try { return JSON.parse(ss(OVERRIDE_KEY) || "{}"); } catch (e) { return {}; } }
  function setOverride(path, text) {
    const o = overrides(); o[path] = { t: Date.now(), text }; ss(OVERRIDE_KEY, JSON.stringify(o));
  }
  function getOverride(path) {
    const o = overrides()[path];
    return o && Date.now() - o.t < OVERRIDE_MS ? o : null;
  }
  async function fetchText(path) {
    const o = getOverride(path);
    if (o) { if (o.text === null) throw new Error("deleted"); return o.text; }
    const r = await fetch(path, { cache: "no-cache" });
    if (!r.ok) throw new Error(String(r.status));
    return r.text();
  }

  // ================= 편집 권한: 암호화한 GitHub 토큰 =================
  const enc = new TextEncoder();
  const b64 = (buf) => { let s = ""; new Uint8Array(buf).forEach((b) => { s += String.fromCharCode(b); }); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function sha256hex(s) {
    const h = await crypto.subtle.digest("SHA-256", enc.encode(s));
    return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  async function deriveKey(password, salt, iter) {
    const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base,
      { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function encryptToken(token, password, hint) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iter = 600000;
    const key = await deriveKey(password, salt, iter);
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(token));
    return { v: 1, kdf: "PBKDF2-SHA256", iter, salt: b64(salt), iv: b64(iv), data: b64(data), hint: hint || "" };
  }
  async function decryptToken(blob, password) {
    const key = await deriveKey(password, unb64(blob.salt), blob.iter);
    const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(blob.iv) }, key, unb64(blob.data));
    return new TextDecoder().decode(data);
  }

  let keyBlobCache;
  async function loadKeyBlob(fresh) {
    if (keyBlobCache !== undefined && !fresh) return keyBlobCache;
    const o = getOverride(KEY_FILE);
    if (o) return (keyBlobCache = o.text ? JSON.parse(o.text) : null);
    try {
      const r = await fetch(KEY_FILE + "?t=" + Date.now(), { cache: "no-store" });
      keyBlobCache = r.ok ? await r.json() : null;
    } catch (e) { keyBlobCache = null; }
    return keyBlobCache;
  }

  const session = {
    token: null,
    setupPassword: null, // 키 등록 전, 비밀번호를 맞힌 뒤 설정 화면까지만 메모리에 둔다
    load() {
      try {
        const s = JSON.parse(ss(SESSION_KEY) || "null");
        if (s && Date.now() - s.t < SESSION_MS) this.token = s.token;
      } catch (e) {}
    },
    save() { ss(SESSION_KEY, JSON.stringify({ t: Date.now(), token: this.token })); },
    clear() { this.token = null; this.setupPassword = null; ss(SESSION_KEY, null); },
    get editor() { return !!this.token; }
  };
  session.load();

  // 비밀번호 창. 맞으면 true.
  async function unlock(purpose) {
    if (session.editor) return true;
    const blob = await loadKeyBlob(true);
    const hint = (blob && blob.hint) || DEFAULT_HINT;
    return new Promise((resolve) => {
      const input = el("input", { id: "pw-input", type: "password", autocomplete: "current-password", required: true });
      const err = el("p", { class: "pw-error", role: "alert" });
      const ok = el("button", { type: "submit", class: "btn primary", text: "확인" });
      const cancel = el("button", { type: "button", class: "btn", text: "취소" });
      const form = el("form", { class: "pw-form" }, [
        el("h2", { id: "pw-title", text: "편집 비밀번호" }),
        el("p", { class: "hint", text: purpose + " 운영진 비밀번호를 입력해 주세요." }),
        el("label", { for: "pw-input", class: "pw-label", text: "비밀번호" }), input,
        el("p", { class: "hint", text: "힌트: " + hint }),
        err,
        el("div", { class: "pw-actions" }, [cancel, ok])
      ]);
      const dlg = el("dialog", { class: "pw-dialog", "aria-labelledby": "pw-title" }, [form]);
      document.body.append(dlg);
      const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
      cancel.addEventListener("click", () => done(false));
      dlg.addEventListener("cancel", (e) => { e.preventDefault(); done(false); });
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        ok.disabled = true; ok.textContent = "확인 중…"; err.textContent = "";
        try {
          if (blob) {
            session.token = await decryptToken(blob, input.value);
            session.setupPassword = input.value; // 설정에서 키·힌트만 바꿀 때 다시 묻지 않도록 메모리에만 둠
            session.save(); renderTools(); done(true); return;
          }
          if ((await sha256hex(SETUP_SALT + input.value)) === SETUP_HASH) {
            session.setupPassword = input.value; done("setup"); return;
          }
          throw new Error("bad");
        } catch (e2) {
          err.textContent = "비밀번호가 맞지 않습니다. 다시 입력해 주세요.";
          ok.disabled = false; ok.textContent = "확인"; input.select();
        }
      });
      dlg.showModal(); input.focus();
    });
  }
  // 편집 화면에 들어가기 전에 부른다. 키가 아직 없으면 설정 화면으로 보낸다.
  async function requireEditor(purpose) {
    const r = await unlock(purpose);
    if (r === "setup") { location.hash = "#/settings"; return false; }
    return r === true;
  }

  // ================= GitHub API =================
  async function gh(path, opts) {
    opts = opts || {};
    const r = await fetch(API + path, {
      method: opts.method || "GET",
      headers: Object.assign({
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + (opts.token || session.token),
        "X-GitHub-Api-Version": "2022-11-28"
      }, opts.body ? { "Content-Type": "application/json" } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: "no-store"
    });
    if (!r.ok) {
      const e = new Error("GitHub " + r.status);
      e.status = r.status;
      try { e.detail = (await r.json()).message; } catch (x) {}
      throw e;
    }
    return r.status === 204 ? null : r.json();
  }
  function ghError(e) {
    if (e.status === 401) { session.clear(); renderTools(); return "GitHub 키가 만료되었거나 취소되었습니다. 편집 설정에서 새 키를 등록해 주세요."; }
    if (e.status === 403 || e.status === 404) return "GitHub 키에 이 저장소를 고칠 권한이 없습니다. 편집 설정에서 키 권한(Contents: Read and write)을 확인해 주세요.";
    if (e.status === 409 || e.status === 422) return "다른 저장과 겹쳤습니다. 잠시 뒤 다시 저장해 주세요.";
    if (!navigator.onLine) return "인터넷 연결이 끊겼습니다. 연결을 확인한 뒤 다시 저장해 주세요.";
    return "저장하지 못했습니다 (" + (e.detail || e.message) + "). 잠시 뒤 다시 시도해 주세요.";
  }
  function decodeB64Utf8(s) { return new TextDecoder().decode(unb64(s.replace(/\s/g, ""))); }
  async function readRepoFile(path) {
    try {
      const j = await gh("/contents/" + path.split("/").map(encodeURIComponent).join("/") + "?ref=" + BRANCH);
      return { text: decodeB64Utf8(j.content), sha: j.sha };
    } catch (e) { if (e.status === 404) return null; throw e; }
  }
  function fileToB64(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result).split(",")[1] || "");
      fr.onerror = () => rej(fr.error);
      fr.readAsDataURL(file);
    });
  }
  // 여러 파일을 커밋 하나로: put = [{path, text} | {path, file}], removePrefix / remove = 지울 경로
  async function commit({ message, put, remove, removePrefix, onProgress, expect }) {
    put = put || []; remove = remove || [];
    const progress = onProgress || (() => {});
    progress("GitHub에 연결하는 중…");
    const ref = await gh("/git/ref/heads/" + BRANCH);
    const head = ref.object.sha;
    const base = await gh("/git/commits/" + head);
    if (expect) { // 편집을 시작한 뒤 다른 사람이 같은 파일을 바꿨는지
      for (const [path, sha] of Object.entries(expect)) {
        const now = await readRepoFile(path);
        if ((now && now.sha) !== sha) {
          const e = new Error("conflict"); e.conflict = path; throw e;
        }
      }
    }
    const entries = [];
    const files = put.filter((p) => p.file);
    let n = 0;
    for (const p of put) {
      if (p.file) {
        n++;
        progress("파일 올리는 중 (" + n + "/" + files.length + "): " + p.file.name);
        const blob = await gh("/git/blobs", { method: "POST", body: { content: await fileToB64(p.file), encoding: "base64" } });
        entries.push({ path: p.path, mode: "100644", type: "blob", sha: blob.sha });
      } else {
        entries.push({ path: p.path, mode: "100644", type: "blob", content: p.text });
      }
    }
    if (remove.length || removePrefix) {
      const tree = await gh("/git/trees/" + base.tree.sha + "?recursive=1");
      const keep = new Set(put.map((p) => p.path));
      tree.tree.forEach((t) => {
        if (t.type !== "blob" || keep.has(t.path)) return;
        if ((removePrefix && t.path.startsWith(removePrefix)) || remove.indexOf(t.path) >= 0) {
          entries.push({ path: t.path, mode: "100644", type: "blob", sha: null });
        }
      });
    }
    progress("저장하는 중…");
    const tree = await gh("/git/trees", { method: "POST", body: { base_tree: base.tree.sha, tree: entries } });
    const c = await gh("/git/commits", { method: "POST", body: { message, tree: tree.sha, parents: [head] } });
    await gh("/git/refs/heads/" + BRANCH, { method: "PATCH", body: { sha: c.sha } });
    return c.sha;
  }

  // ================= 차시 목록 =================
  async function discoverNew(known) {
    // lessons.json에 없는 차시 폴더(다른 경로로 추가된 것)를 GitHub에서 찾아 덧붙인다. 10분 동안 이 탭에 보관.
    const KEY = "lesson-dirs-v2";
    let dirs = null;
    try { const c = JSON.parse(ss(KEY) || "null"); if (c && Date.now() - c.t < 600000) dirs = c.dirs; } catch (e) {}
    if (!dirs) {
      try {
        const r = await fetch(API + "/contents/lessons?ref=" + BRANCH);
        if (!r.ok) return [];
        dirs = (await r.json()).filter((i) => i.type === "dir").map((i) => i.name);
        ss(KEY, JSON.stringify({ t: Date.now(), dirs }));
      } catch (e) { return []; }
    }
    const missing = dirs.filter((d) => /^\d{1,3}$/.test(d) && known.indexOf(d) < 0);
    const found = await Promise.all(missing.map(async (id) => {
      try {
        const fm = parseFrontmatter(await fetchText("lessons/" + id + "/page.md")).data;
        return { id, title: fm.title || lessonLabel(id), date: fm.date || "", summary: fm.summary || "", files: [], subpages: [] };
      } catch (e) { return null; }
    }));
    return found.filter(Boolean);
  }
  function loadLessons(force) {
    if (lessonsPromise && !force) return lessonsPromise;
    lessonsPromise = fetchText("lessons/lessons.json")
      .then((t) => {
        lessons = JSON.parse(t).lessons || [];
        renderNav();
        discoverNew(lessons.map((l) => l.id)).then((extra) => {
          if (!extra.length) return;
          lessons = lessons.concat(extra).sort((a, b) => Number(a.id) - Number(b.id));
          renderNav();
          if (routeKey() === "home") renderHome();
        });
        return lessons;
      })
      .catch(() => { lessons = []; renderNav(true); return lessons; });
    return lessonsPromise;
  }
  const findLesson = (id) => (lessons || []).find((l) => l.id === id);
  function nextId() {
    return pad((lessons || []).reduce((m, l) => Math.max(m, Number(l.id) || 0), 0) + 1);
  }
  function manifestText(list) {
    return JSON.stringify({ lessons: list.slice().sort((a, b) => Number(a.id) - Number(b.id)) }, null, 2) + "\n";
  }

  // ================= 사이드바 · 상단 =================
  function renderNav(failed) {
    navLessons.replaceChildren();
    if (failed) { navLessons.append(el("span", { class: "nav-empty", text: "목록을 불러오지 못했습니다" })); return; }
    if (!lessons.length) { navLessons.append(el("span", { class: "nav-empty", text: "아직 페이지가 없습니다" })); return; }
    lessons.forEach((l) => {
      navLessons.append(el("a", { class: "nav-item", href: "#/" + l.id, "data-route": l.id }, [
        el("span", { class: "ni-num", text: l.id }), el("span", { class: "t", text: l.title })
      ]));
      (l.subpages || []).forEach((s) => {
        navLessons.append(el("a", { class: "nav-item nav-sub", href: "#/" + l.id + "/" + s.slug, "data-route": l.id + "/" + s.slug }, [
          el("span", { class: "t", text: s.title })
        ]));
      });
    });
    markActive();
  }
  function renderTools() {
    navTools.replaceChildren(
      el("a", { class: "nav-item nav-add", href: "#/new", "data-route": "new" }, [el("span", { class: "ni-icon", "aria-hidden": "true", text: "+" }), "새 페이지"]),
      session.editor
        ? el("div", { class: "editor-badge" }, [
            el("span", { class: "dot", "aria-hidden": "true" }), el("span", { text: "편집 모드" }),
            el("a", { href: "#/settings", text: "설정" }),
            el("button", { type: "button", text: "끄기", onclick: () => {
              if (leaveGuard && leaveGuard() && !window.confirm("저장하지 않은 내용이 있습니다. 편집 모드를 끌까요?")) return;
              leaveGuard = null; session.clear(); renderTools(); toast("편집 모드를 껐습니다.");
              const k = routeKey();
              if (k === "settings" || k === "new" || /\/edit$/.test(k)) location.hash = "#/"; else route();
            } })
          ])
        : el("a", { class: "nav-item", href: "#/settings", "data-route": "settings" }, [el("span", { class: "ni-icon", "aria-hidden": "true", text: "⚙" }), "편집 설정"])
    );
    markActive();
  }
  function markActive() {
    const r = routeKey();
    sidebar.querySelectorAll("[data-route]").forEach((a) => {
      const on = a.getAttribute("data-route") === r;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }
  function setDrawer(open) {
    sidebar.classList.toggle("open", open);
    scrim.hidden = !open;
    menuBtn.setAttribute("aria-expanded", String(open));
  }
  menuBtn.addEventListener("click", () => setDrawer(!sidebar.classList.contains("open")));
  scrim.addEventListener("click", () => setDrawer(false));
  function setCrumbs(parts) {
    crumbs.replaceChildren();
    parts.forEach((p, i) => {
      if (i) crumbs.append(el("span", { class: "sep", text: "/" }));
      crumbs.append(el("a", { href: p.href, text: p.text }));
    });
  }
  function setActions(nodes) { actions.replaceChildren(...(nodes || [])); }

  // 유튜브 주소(watch?v= / youtu.be / shorts / embed)에서 영상 ID만 뽑는다. 아니면 null.
  function youtubeId(href) {
    let u; try { u = new URL(href); } catch (e) { return null; }
    const host = u.hostname.replace(/^(www|m)\./, "");
    let id = null;
    if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      const m = /^\/(?:shorts|embed|live)\/([\w-]{11})/.exec(u.pathname);
      id = m ? m[1] : (u.pathname === "/watch" ? u.searchParams.get("v") : null);
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  }

  // ================= 마크다운 → 노션식 블록 =================
  function renderMarkdown(md, base, lesson, localFiles) {
    let html;
    if (window.marked) html = marked.parse(md);
    else html = "<pre>" + md.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])) + "</pre>";
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const root = tpl.content;
    root.querySelectorAll("script,iframe,style,object,embed").forEach((n) => n.remove());
    root.querySelectorAll("*").forEach((n) => {
      [...n.attributes].forEach((a) => { if (/^on/i.test(a.name)) n.removeAttribute(a.name); });
    });
    const localUrl = (rel) => localFiles && localFiles[rel] ? localFiles[rel] : null;
    root.querySelectorAll("img[src]").forEach((img) => {
      const s = img.getAttribute("src");
      if (!/^[a-z]+:|^\//i.test(s)) img.setAttribute("src", localUrl(safeDecode(s)) || base + s);
      img.loading = "lazy";
    });
    const sizes = {};
    if (lesson) (lesson.files || []).forEach((f) => { sizes[f.path] = f.size; });

    root.querySelectorAll("p").forEach((p) => {
      const kids = [...p.childNodes].filter((n) => !(n.nodeType === 3 && !n.textContent.trim()));
      if (kids.length !== 1 || kids[0].nodeName !== "A") return;
      const a = kids[0], href = a.getAttribute("href") || "", label = a.textContent.trim();
      const external = /^https?:\/\//i.test(href);
      if (!external && /\.md$/i.test(href) && lesson) {
        const slug = href.replace(/^\.\//, "").replace(/\.md$/i, "");
        p.replaceWith(el("a", { class: "subpage", href: "#/" + lesson.id + "/" + slug }, [
          el("span", { class: "sp-icon", "aria-hidden": "true" }),
          el("span", { class: "fb-meta" }, [el("div", { class: "fb-name", text: label }), el("div", { class: "fb-sub", text: "하위 페이지" })])
        ]));
      } else if (!external && FILE_EXT.test(href)) {
        const rel = safeDecode(href.replace(/^\.\//, "")); // marked가 한글 경로를 %인코딩하므로 풀어서 찾는다
        const url = localUrl(rel) || base + href.replace(/^\.\//, "");
        const ext = (href.match(/\.([a-z0-9]+)$/i) || [, ""])[1].toLowerCase();
        const size = sizes[rel] != null ? sizes[rel] : (localFiles && localFiles.__sizes ? localFiles.__sizes[rel] : null);
        const dlName = label.replace(/\s*\((PPTX?|PDF|DOCX?|XLSX?|HWPX?|ZIP)\)\s*$/i, "") + "." + ext;
        const acts = [el("a", { class: "pill primary", href: url, download: dlName, text: "내려받기" })];
        if (ext === "pdf" || /^(png|jpe?g|gif|webp|mp4)$/.test(ext)) acts.unshift(el("a", { class: "pill", href: url, target: "_blank", rel: "noopener", text: "열기" }));
        p.replaceWith(el("div", { class: "file-block" }, [
          el("span", { class: "ext " + ext, text: ext.toUpperCase() }),
          el("span", { class: "fb-meta" }, [el("div", { class: "fb-name", text: label }), el("div", { class: "fb-sub", text: [ext.toUpperCase(), fmtSize(size)].filter(Boolean).join(" · ") })]),
          el("span", { class: "fb-actions" }, acts)
        ]));
      } else if (external && youtubeId(href) && label.replace(/\/$/, "") === href.replace(/\/$/, "")) {
        p.replaceWith(el("div", { class: "video-embed" }, [
          el("iframe", {
            src: "https://www.youtube-nocookie.com/embed/" + youtubeId(href),
            title: "YouTube 영상", loading: "lazy", allowfullscreen: true,
            allow: "accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen",
            referrerpolicy: "strict-origin-when-cross-origin"
          })
        ]));
      } else if (external && label.replace(/\/$/, "") === href.replace(/\/$/, "")) {
        let u; try { u = new URL(href); } catch (e) { return; }
        p.replaceWith(el("a", { class: "bookmark", href, target: "_blank", rel: "noopener" }, [
          el("span", { class: "bm-icon", "aria-hidden": "true", text: "↗" }),
          el("span", { class: "fb-meta" }, [el("div", { class: "fb-name", text: u.hostname }), el("div", { class: "fb-sub", text: href })])
        ]));
      }
    });
    root.querySelectorAll("a[href]").forEach((a) => {
      const h = a.getAttribute("href");
      if (/^javascript:/i.test(h.replace(/[\u0000-\u0020]/g, ""))) a.removeAttribute("href");
      else if (/^https?:\/\//i.test(h)) { a.target = "_blank"; a.rel = "noopener"; }
    });
    root.querySelectorAll("table").forEach((t) => { const w = el("div", { class: "table-wrap" }); t.replaceWith(w); w.append(t); });
    const wrap = el("div", { class: "blocks" });
    wrap.append(root);
    return wrap;
  }

  // ================= 보기 화면 =================
  function show(nodes, opts) {
    document.body.classList.toggle("no-cover", !(opts && opts.cover));
    view.replaceChildren(...nodes);
    window.scrollTo(0, 0);
  }
  const cover = (short) => el("div", { class: "cover" + (short ? " short" : ""), "aria-hidden": "true" });
  const message = (cls, text) => el("div", { class: "doc" }, [el("p", { class: cls, text })]);
  function pageIcon(id) { return el("div", { class: "page-icon", "aria-hidden": "true" }, [document.createTextNode(id), el("small", { text: "차시" })]); }

  function renderHome() {
    document.title = "AI 항해단 교육 자료";
    setCrumbs([{ href: "#/", text: "교육 자료" }]);
    setActions([]);
    const list = lessons || [];
    const table = el("table", { class: "db-table" }, [
      el("thead", null, [el("tr", null, [
        el("th", { class: "c-num", text: "차시" }), el("th", { text: "제목" }), el("th", { class: "c-date", text: "날짜" }), el("th", { class: "c-files", text: "자료" })
      ])]),
      el("tbody", null, list.map((l) => {
        const tr = el("tr", { class: "row" }, [
          el("td", { class: "c-num" }, [el("span", { class: "ni-num", text: l.id })]),
          el("td", { class: "db-title" }, [el("a", { href: "#/" + l.id, text: l.title }), l.summary ? el("p", { text: l.summary }) : null]),
          el("td", { class: "c-date", text: l.date }),
          el("td", { class: "c-files", text: (l.files || []).length + "개" })
        ]);
        tr.addEventListener("click", (e) => { if (e.target.tagName !== "A") location.hash = "#/" + l.id; });
        return tr;
      }))
    ]);
    const cards = el("div", { class: "cards" }, list.map((l) => el("a", { class: "card", href: "#/" + l.id }, [
      el("span", { class: "top" }, [el("span", { class: "ni-num", text: l.id }), el("span", { text: l.date })]),
      el("b", { text: l.title }), l.summary ? el("p", { text: l.summary }) : null
    ])));
    show([cover(), el("div", { class: "doc" }, [
      el("div", { class: "page-icon", "aria-hidden": "true", text: "AI" }),
      el("h1", { class: "title", text: "교육 자료" }),
      el("p", { class: "lede", text: "AI 항해단 정기 교육의 차시별 자료입니다. 발표 자료와 실습 결과물을 내려받고, 각 차시에서 무엇을 했는지 확인할 수 있습니다." }),
      el("section", { class: "db", "aria-labelledby": "db-h" }, [
        el("div", { class: "db-head" }, [el("h2", { id: "db-h", text: "차시 목록" }), el("span", { class: "db-count", text: "총 " + list.length + "개" })]),
        list.length ? table : el("p", { class: "empty", text: "아직 등록된 차시가 없습니다." }),
        cards,
        el("a", { class: "add-row", href: "#/new" }, [el("span", { "aria-hidden": "true", text: "+" }), el("span", { text: "새 페이지" })])
      ])
    ])], { cover: true });
  }

  async function renderLesson(id, slug) {
    const lesson = findLesson(id);
    if (!lesson) { setCrumbs([{ href: "#/", text: "교육 자료" }]); setActions([]); show([message("error", "이 차시 페이지를 찾을 수 없습니다. 왼쪽 목록에서 다시 골라 주세요.")]); return; }
    const base = "lessons/" + id + "/";
    const file = slug ? slug + ".md" : "page.md";
    const sub = slug ? (lesson.subpages || []).find((s) => s.slug === slug) : null;
    const trail = [{ href: "#/", text: "교육 자료" }, { href: "#/" + id, text: lessonLabel(id) + " · " + lesson.title }];
    if (slug) trail.push({ href: "#/" + id + "/" + slug, text: sub ? sub.title : slug });
    setCrumbs(trail);
    const editHref = "#/" + id + (slug ? "/" + slug : "") + "/edit";
    const acts = [el("a", { class: "ghost-btn", href: editHref, text: "편집" })];
    if (slug) acts.push(el("a", { class: "ghost-btn", href: base + file, download: (sub ? sub.title : slug) + ".md", text: "MD 내려받기" }));
    setActions(acts);
    show([message("loading", "불러오는 중…")]);
    let text;
    try { text = await fetchText(base + file); } catch (e) { show([message("error", "페이지를 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.")]); return; }
    if (routeKey() !== (slug ? id + "/" + slug : id)) return;
    const fm = parseFrontmatter(text);
    let body = fm.body;
    const title = fm.data.title || (sub && sub.title) || lesson.title;
    if (slug) body = body.replace(/^\s*#\s+.+\r?\n/, "");
    document.title = title + " · AI 항해단 교육 자료";
    const head = [];
    if (!slug) {
      head.push(pageIcon(id), el("h1", { class: "title", text: title }), el("dl", { class: "props" }, [
        el("dt", { text: "차시" }), el("dd", { text: lessonLabel(id) }),
        fm.data.date ? el("dt", { text: "날짜" }) : null, fm.data.date ? el("dd", { text: fmtDate(fm.data.date) }) : null,
        el("dt", { text: "자료" }), el("dd", { text: (lesson.files || []).length + "개" })
      ]));
    } else head.push(el("h1", { class: "title", text: title }));
    show([cover(!!slug), el("div", { class: "doc" }, head.concat([renderMarkdown(body, base, lesson)]))], { cover: true });
  }

  // ================= 편집 화면 =================
  function template() {
    return ["이번 차시에서 배운 내용을 한두 문장으로 소개해 주세요.", "", "## 수업 자료", "",
      "오른쪽 아래 \"파일 추가\"로 발표 자료를 올리면 여기에 내려받기 카드가 생깁니다.", "",
      "## 오늘 다룬 내용", "", "- 첫 번째 주제", "- 두 번째 주제", "",
      "> 기억할 점이나 주의할 점을 적어 두세요.", ""].join("\n");
  }
  function safeName(name, taken) {
    const dot = name.lastIndexOf(".");
    let stem = (dot > 0 ? name.slice(0, dot) : name).normalize("NFC").replace(/[\\/:*?"<>|#%{}^~\[\]`()]+/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^[-.]+|[-.]+$/g, "") || "file";
    const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "";
    let n = 1, out;
    do { out = "files/" + stem + (n > 1 ? "-" + n : "") + (ext ? "." + ext : ""); n++; } while (taken.has(out));
    return out;
  }

  async function renderEditor(id, slug, isNew) {
    if (!(await requireEditor(isNew ? "새 페이지를 만들려면" : "페이지를 편집하려면"))) {
      if (routeKey().endsWith("edit") || routeKey() === "new") location.hash = isNew ? "#/" : "#/" + id + (slug ? "/" + slug : "");
      return;
    }
    const lesson = isNew ? null : findLesson(id);
    if (!isNew && !lesson) { show([message("error", "이 차시 페이지를 찾을 수 없습니다.")]); return; }
    const sub = slug ? (lesson.subpages || []).find((s) => s.slug === slug) : null;
    setCrumbs(isNew ? [{ href: "#/", text: "교육 자료" }, { href: "#/new", text: "새 페이지" }]
      : [{ href: "#/", text: "교육 자료" }, { href: "#/" + id, text: lessonLabel(id) + " · " + lesson.title }].concat(slug ? [{ href: "#/" + id + "/" + slug, text: sub ? sub.title : slug }] : []).concat([{ href: location.hash, text: "편집" }]));
    setActions([]);
    show([message("loading", "최신 내용을 불러오는 중…")]);

    // 편집은 Pages 캐시가 아니라 GitHub의 최신본에서 시작한다
    const filePath = isNew ? null : "lessons/" + id + "/" + (slug ? slug + ".md" : "page.md");
    let original = null;
    try { if (filePath) original = await readRepoFile(filePath); }
    catch (e) { show([message("error", ghError(e))]); return; }
    if (filePath && !original) { show([message("error", "GitHub에서 이 페이지 파일을 찾지 못했습니다.")]); return; }

    const fm = original ? parseFrontmatter(original.text) : { data: { title: "", date: today(), summary: "" }, body: template() };
    let bodyText = fm.body.replace(/^\n+/, "");
    let subTitle = "";
    if (slug) { const m = /^\s*#\s+(.+)\r?\n?/.exec(bodyText); if (m) { subTitle = m[1].trim(); bodyText = bodyText.slice(m[0].length).replace(/^\n+/, ""); } }

    const state = {
      files: lesson ? (lesson.files || []).map((f) => ({ path: f.path, size: f.size })) : [],
      added: [], // {path, file, url}
      removed: new Set(),
      dirty: false
    };
    const markDirty = () => { state.dirty = true; };

    // --- 입력란
    const idInput = el("input", { id: "ed-id", type: "number", min: "1", max: "99", value: String(Number(isNew ? nextId() : id)), inputmode: "numeric" });
    const titleInput = el("input", { id: "ed-title", class: "ed-title", type: "text", placeholder: "제목 없음", value: slug ? (subTitle || (sub && sub.title) || "") : (fm.data.title || "") });
    const dateInput = el("input", { id: "ed-date", type: "date", value: fm.data.date || today() });
    const summaryInput = el("input", { id: "ed-summary", type: "text", placeholder: "목록에 보일 한 줄 소개", value: fm.data.summary || "" });
    const body = el("textarea", { id: "ed-body", class: "ed-body", spellcheck: "false" });
    body.value = bodyText;
    const preview = el("div", { class: "ed-preview" });
    [idInput, titleInput, dateInput, summaryInput, body].forEach((i) => i.addEventListener("input", markDirty));

    function localFiles() {
      const map = { __sizes: {} };
      state.added.forEach((a) => { map[a.path] = a.url; map.__sizes[a.path] = a.file.size; });
      return map;
    }
    let pv;
    function refreshPreview() {
      clearTimeout(pv);
      pv = setTimeout(() => {
        const curId = isNew ? pad(idInput.value || 1) : id;
        const fake = { id: curId, files: state.files.filter((f) => !state.removed.has(f.path)), subpages: lesson ? lesson.subpages : [] };
        preview.replaceChildren(renderMarkdown(body.value, "lessons/" + curId + "/", fake, localFiles()));
      }, 120);
    }
    body.addEventListener("input", refreshPreview);

    // --- 서식 도구
    function surround(before, after, placeholder) {
      const s = body.selectionStart, e = body.selectionEnd, sel = body.value.slice(s, e) || placeholder;
      body.setRangeText(before + sel + after, s, e, "end");
      body.selectionStart = s + before.length; body.selectionEnd = s + before.length + sel.length;
      body.focus(); markDirty(); refreshPreview();
    }
    function linePrefix(prefix) {
      const s = body.selectionStart, e = body.selectionEnd;
      const ls = body.value.lastIndexOf("\n", s - 1) + 1;
      const block = body.value.slice(ls, e);
      const out = block.split("\n").map((l, i) => (typeof prefix === "function" ? prefix(i) : prefix) + l.replace(/^(#{1,6} |> |- |\d+\. )/, "")).join("\n");
      body.setRangeText(out, ls, e, "end"); body.focus(); markDirty(); refreshPreview();
    }
    function insertBlock(text) {
      const s = body.selectionStart, v = body.value;
      const pre = s === 0 || v.slice(0, s).endsWith("\n\n") ? "" : v.slice(0, s).endsWith("\n") ? "\n" : "\n\n";
      const post = v.slice(s).startsWith("\n\n") ? "" : v.slice(s).startsWith("\n") ? "\n" : "\n\n";
      body.setRangeText(pre + text + post, s, body.selectionEnd, "end");
      body.focus(); markDirty(); refreshPreview();
    }
    const tools = [
      ["제목", "큰 제목", () => linePrefix("## ")],
      ["소제목", "작은 제목", () => linePrefix("### ")],
      ["B", "굵게", () => surround("**", "**", "굵은 글씨")],
      ["• 목록", "글머리 목록", () => linePrefix("- ")],
      ["1. 번호", "번호 목록", () => linePrefix((i) => (i + 1) + ". ")],
      ["안내", "안내 상자", () => linePrefix("> ")],
      ["링크", "링크", () => { const s = body.value.slice(body.selectionStart, body.selectionEnd); if (/^https?:\/\//.test(s)) insertBlock(s); else surround("[", "](https://)", "링크 글자"); }],
      ["구분선", "구분선", () => insertBlock("---")]
    ];
    const toolbar = el("div", { class: "ed-toolbar", role: "toolbar", "aria-label": "서식" },
      tools.map(([label, title, fn]) => el("button", { type: "button", class: "tb", title, "aria-label": title, text: label, onclick: fn })));

    // --- 파일
    const fileInput = el("input", { id: "ed-file", type: "file", multiple: true, hidden: true });
    const fileList = el("ul", { class: "ed-files" });
    const drop = el("label", { class: "ed-drop", for: "ed-file" }, [
      el("b", { text: "파일 추가" }), el("span", { text: "여기로 끌어다 놓거나 눌러서 고르세요. PPTX · PDF · 이미지 등, 한 파일 50MB까지" })
    ]);
    function renderFiles() {
      const rows = [];
      state.files.filter((f) => !state.removed.has(f.path)).forEach((f) => rows.push({ path: f.path, size: f.size, isNew: false }));
      state.added.forEach((a) => rows.push({ path: a.path, size: a.file.size, isNew: true }));
      fileList.replaceChildren(...(rows.length ? rows.map((r) => {
        const ext = (r.path.match(/\.([a-z0-9]+)$/i) || [, ""])[1].toLowerCase();
        return el("li", null, [
          el("span", { class: "ext sm " + ext, text: ext.toUpperCase() || "FILE" }),
          el("span", { class: "fl-name" }, [el("span", { text: r.path.replace(/^files\//, "") }), el("small", { text: fmtSize(r.size) + (r.isNew ? " · 새 파일" : "") })]),
          el("button", { type: "button", class: "tb", text: "본문에 넣기", onclick: () => insertFileLink(r.path) }),
          el("button", { type: "button", class: "tb danger", "aria-label": r.path + " 삭제", text: "삭제", onclick: () => removeFile(r.path, r.isNew) })
        ]);
      }) : [el("li", { class: "empty-files", text: "첨부한 파일이 없습니다." })]));
    }
    function linkFor(path) {
      const name = path.replace(/^files\//, "");
      const dot = name.lastIndexOf(".");
      const stem = (dot > 0 ? name.slice(0, dot) : name).replace(/-/g, " ");
      const ext = dot > 0 ? name.slice(dot + 1).toUpperCase() : "";
      return IMG_EXT.test(path) ? "![" + stem + "](" + path + ")" : "[" + stem + (ext ? " (" + ext + ")" : "") + "](" + path + ")";
    }
    function insertFileLink(path) { insertBlock(linkFor(path)); }
    function removeFile(path, isNew) {
      if (isNew) {
        const a = state.added.find((x) => x.path === path);
        if (a) URL.revokeObjectURL(a.url);
        state.added = state.added.filter((x) => x.path !== path);
      } else state.removed.add(path);
      // 본문에서 이 파일만 걸린 줄도 지운다
      const esc = path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const before = body.value;
      body.value = body.value.replace(new RegExp("^!?\\[[^\\]]*\\]\\((\\./)?" + esc + "\\)[ \\t]*\\r?\\n?", "gm"), "").replace(/\n{3,}/g, "\n\n");
      markDirty(); renderFiles(); refreshPreview();
      toast(before !== body.value ? "파일을 빼고 본문의 링크도 지웠습니다. 저장해야 반영됩니다." : "파일을 뺐습니다. 저장해야 반영됩니다.");
    }
    function addFiles(list) {
      const taken = new Set(state.files.filter((f) => !state.removed.has(f.path)).map((f) => f.path).concat(state.added.map((a) => a.path)));
      [...list].forEach((file) => {
        if (file.size > MAX_UPLOAD) { toast(file.name + "은(는) 50MB가 넘어 올릴 수 없습니다. 영상은 유튜브나 드라이브 링크로 넣어 주세요.", "error"); return; }
        if (!file.size) { toast(file.name + "은(는) 빈 파일이라 건너뜁니다.", "error"); return; }
        const path = safeName(file.name, taken); taken.add(path);
        state.added.push({ path, file, url: URL.createObjectURL(file) });
        insertFileLink(path);
      });
      markDirty(); renderFiles(); refreshPreview();
    }
    fileInput.addEventListener("change", () => { addFiles(fileInput.files); fileInput.value = ""; });
    ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", (e) => addFiles(e.dataTransfer.files));
    body.addEventListener("paste", (e) => { const fs = e.clipboardData && e.clipboardData.files; if (fs && fs.length) { e.preventDefault(); addFiles(fs); } });

    // --- 작성 / 미리보기 탭
    const tabWrite = el("button", { type: "button", class: "tab", role: "tab", "aria-selected": "true", text: "작성" });
    const tabPrev = el("button", { type: "button", class: "tab", role: "tab", "aria-selected": "false", text: "미리보기" });
    const writePane = el("div", { class: "ed-pane" }, [toolbar, body]);
    const prevPane = el("div", { class: "ed-pane", hidden: true }, [preview]);
    function selectTab(w) {
      tabWrite.setAttribute("aria-selected", String(w)); tabPrev.setAttribute("aria-selected", String(!w));
      writePane.hidden = !w; prevPane.hidden = w; if (!w) refreshPreview();
    }
    tabWrite.addEventListener("click", () => selectTab(true));
    tabPrev.addEventListener("click", () => selectTab(false));

    // --- 저장 · 취소 · 삭제
    const status = el("span", { class: "ed-status", role: "status" });
    const saveBtn = el("button", { type: "button", class: "btn primary", text: "저장" });
    const cancelBtn = el("a", { class: "btn", href: isNew ? "#/" : "#/" + id + (slug ? "/" + slug : ""), text: "취소" });
    let delArmed = null;
    const delBtn = (!isNew && !slug) ? el("button", { type: "button", class: "btn danger-ghost", text: "페이지 삭제" }) : null;

    async function save() {
      const title = titleInput.value.trim();
      if (!title) { titleInput.focus(); toast("제목을 입력해 주세요.", "error"); return; }
      const newId = isNew ? pad(Math.max(1, Math.min(99, parseInt(idInput.value, 10) || 0))) : id;
      if (isNew && findLesson(newId)) { idInput.focus(); toast(lessonLabel(newId) + " 페이지가 이미 있습니다. 다른 번호를 골라 주세요.", "error"); return; }
      const dir = "lessons/" + newId + "/";
      const mdPath = dir + (slug ? slug + ".md" : "page.md");
      const text = slug ? "# " + oneLine(title) + "\n\n" + body.value.replace(/\s+$/, "") + "\n"
        : pageText({ title, date: dateInput.value, summary: summaryInput.value }, body.value);

      saveBtn.disabled = true;
      // 차시 목록은 GitHub의 최신본에 내 변경만 얹는다 (다른 운영진이 방금 저장한 차시를 덮어쓰지 않도록)
      let latest = lessons || [];
      try {
        status.textContent = "최신 목록을 확인하는 중…";
        const r = await readRepoFile("lessons/lessons.json");
        if (r) latest = JSON.parse(r.text).lessons || latest;
      } catch (e) { saveBtn.disabled = false; status.textContent = ""; toast(ghError(e), "error"); return; }
      if (isNew && latest.some((l) => l.id === newId)) { saveBtn.disabled = false; status.textContent = ""; idInput.focus(); toast(lessonLabel(newId) + " 페이지가 이미 있습니다. 다른 번호를 골라 주세요.", "error"); return; }

      // 차시 목록 갱신
      const files = state.files.filter((f) => !state.removed.has(f.path)).concat(state.added.map((a) => ({ path: a.path, size: a.file.size })));
      const list = latest.filter((l) => l.id !== newId);
      const prev = latest.find((l) => l.id === newId);
      const entry = prev ? Object.assign({}, prev) : { id: newId, subpages: [] };
      entry.files = files;
      if (slug) entry.subpages = (entry.subpages || []).map((s) => s.slug === slug ? { slug, title: oneLine(title) } : s);
      else Object.assign(entry, { title: oneLine(title), date: dateInput.value, summary: oneLine(summaryInput.value) });
      list.push(entry);
      const manifest = manifestText(list);

      try {
        await commit({
          message: (isNew ? lessonLabel(newId) + " 페이지 만듦" : lessonLabel(newId) + (slug ? " 하위 페이지" : " 페이지") + " 수정") + " (사이트 편집기)",
          put: [{ path: mdPath, text }, { path: "lessons/lessons.json", text: manifest }].concat(state.added.map((a) => ({ path: dir + a.path, file: a.file }))),
          remove: [...state.removed].map((p) => dir + p),
          expect: original ? { [mdPath]: original.sha } : undefined,
          onProgress: (t) => { status.textContent = t; }
        });
      } catch (e) {
        saveBtn.disabled = false;
        status.textContent = "";
        if (e.conflict) toast("편집하는 동안 다른 사람이 이 페이지를 먼저 저장했습니다. 내 내용을 복사해 두고 새로고침해 주세요.", "error");
        else toast(ghError(e), "error");
        return;
      }
      setOverride(mdPath, text);
      setOverride("lessons/lessons.json", manifest);
      lessons = JSON.parse(manifest).lessons;
      renderNav();
      state.dirty = false; leaveGuard = null;
      toast("저장했습니다. 새로 올린 파일은 1~2분 뒤부터 내려받을 수 있습니다.");
      location.hash = "#/" + newId + (slug ? "/" + slug : "");
    }
    saveBtn.addEventListener("click", save);
    if (delBtn) delBtn.addEventListener("click", async () => {
      if (!delArmed) {
        delBtn.textContent = "한 번 더 누르면 삭제"; delBtn.classList.add("armed");
        delArmed = setTimeout(() => { delArmed = null; delBtn.textContent = "페이지 삭제"; delBtn.classList.remove("armed"); }, 4000);
        return;
      }
      clearTimeout(delArmed);
      delBtn.disabled = true; saveBtn.disabled = true;
      let latest = lessons || [];
      try { const r = await readRepoFile("lessons/lessons.json"); if (r) latest = JSON.parse(r.text).lessons || latest; } catch (e) {}
      const manifest = manifestText(latest.filter((l) => l.id !== id));
      try {
        await commit({ message: lessonLabel(id) + " 페이지 삭제 (사이트 편집기)", put: [{ path: "lessons/lessons.json", text: manifest }],
          removePrefix: "lessons/" + id + "/", onProgress: (t) => { status.textContent = t; } });
      } catch (e) { delBtn.disabled = false; saveBtn.disabled = false; status.textContent = ""; toast(ghError(e), "error"); return; }
      setOverride("lessons/lessons.json", manifest);
      setOverride("lessons/" + id + "/page.md", null);
      lessons = JSON.parse(manifest).lessons; renderNav();
      state.dirty = false; leaveGuard = null;
      toast(lessonLabel(id) + " 페이지를 삭제했습니다. GitHub 기록에서 되살릴 수 있습니다.");
      location.hash = "#/";
    });

    leaveGuard = () => state.dirty;
    document.title = (isNew ? "새 페이지" : "편집") + " · AI 항해단 교육 자료";

    const meta = slug ? [] : [el("div", { class: "ed-meta" }, [
      isNew ? el("label", { class: "ed-field sm" }, [el("span", { text: "차시" }), idInput]) : el("div", { class: "ed-field sm" }, [el("span", { text: "차시" }), el("b", { text: lessonLabel(id) })]),
      el("label", { class: "ed-field" }, [el("span", { text: "날짜" }), dateInput]),
      el("label", { class: "ed-field grow" }, [el("span", { text: "한 줄 소개" }), summaryInput])
    ])];
    show([el("div", { class: "doc doc-edit" }, [
      el("div", { class: "ed-bar" }, [status, el("span", { class: "sp" }), delBtn, cancelBtn, saveBtn]),
      isNew ? el("div", { class: "page-icon", "aria-hidden": "true", text: "+" }) : (slug ? null : pageIcon(id)),
      el("label", { class: "sr-only", for: "ed-title", text: "제목" }), titleInput,
      ...meta,
      el("div", { class: "tabs", role: "tablist" }, [tabWrite, tabPrev]),
      writePane, prevPane,
      el("section", { class: "ed-attach", "aria-labelledby": "ed-attach-h" }, [
        el("h2", { id: "ed-attach-h", text: "첨부 파일" }),
        el("p", { class: "hint", text: "파일을 추가하면 본문 커서 위치에 내려받기 카드가 들어갑니다. 저장해야 올라갑니다." }),
        drop, fileInput, fileList
      ])
    ])]);
    renderFiles();
    if (isNew) titleInput.focus();
  }

  // ================= 편집 설정 =================
  async function renderSettings() {
    document.title = "편집 설정 · AI 항해단 교육 자료";
    setCrumbs([{ href: "#/", text: "교육 자료" }, { href: "#/settings", text: "편집 설정" }]);
    setActions([]);
    const blob = await loadKeyBlob(true);
    if (!session.editor && !session.setupPassword) {
      show([el("div", { class: "doc" }, [el("h1", { class: "title", text: "편집 설정" }), el("p", { class: "lede", text: "운영진 비밀번호를 입력해야 볼 수 있습니다." })])]);
      const r = await unlock("편집 설정을 열려면");
      if (r) renderSettings(); else location.hash = "#/";
      return;
    }

    const tokenInput = el("input", { id: "st-token", type: "password", autocomplete: "off", spellcheck: "false", placeholder: "github_pat_…" });
    const pw1 = el("input", { id: "st-pw1", type: "password", autocomplete: "new-password" });
    const pw2 = el("input", { id: "st-pw2", type: "password", autocomplete: "new-password" });
    const hintInput = el("input", { id: "st-hint", type: "text", value: (blob && blob.hint) || DEFAULT_HINT });
    const status = el("p", { class: "ed-status", role: "status" });
    const saveBtn = el("button", { type: "button", class: "btn primary", text: blob ? "다시 저장" : "등록하기" });
    const firstTime = !blob;

    saveBtn.addEventListener("click", async () => {
      const typedToken = tokenInput.value.trim();
      let token = typedToken || session.token;
      let password = pw1.value || session.setupPassword;
      if (!password && blob && token) { // 새로고침 등으로 현재 비밀번호를 잊은 경우: 한 번 더 확인
        const keep = session.token; session.token = null;
        const r = await unlock("설정을 저장하려면");
        if (r !== true) { session.token = keep; return; }
        password = session.setupPassword;
        if (!typedToken) token = session.token;
      }
      if (!token) { tokenInput.focus(); toast("GitHub 키를 붙여 넣어 주세요.", "error"); return; }
      if (pw1.value && pw1.value !== pw2.value) { pw2.focus(); toast("새 비밀번호 두 칸이 서로 다릅니다.", "error"); return; }
      if (!password) { pw1.focus(); toast("편집 비밀번호를 정해 주세요.", "error"); return; }
      if (pw1.value && pw1.value.length < 8) { pw1.focus(); toast("비밀번호는 8자 이상으로 정해 주세요.", "error"); return; }
      saveBtn.disabled = true; status.textContent = "GitHub 키를 확인하는 중…";
      try {
        const repo = await gh("", { token });
        if (!repo.permissions || !repo.permissions.push) throw Object.assign(new Error("perm"), { status: 403 });
        status.textContent = "암호화하는 중…";
        const newBlob = await encryptToken(token, password, hintInput.value.trim());
        const text = JSON.stringify(newBlob, null, 2) + "\n";
        session.token = token;
        await commit({ message: "편집 키 " + (firstTime ? "등록" : "변경") + " (사이트 편집기)", put: [{ path: KEY_FILE, text }], onProgress: (t) => { status.textContent = t; } });
        setOverride(KEY_FILE, text); keyBlobCache = newBlob;
        session.setupPassword = null; session.save(); renderTools();
        status.textContent = "";
        toast("저장했습니다. 이제 운영진은 이 비밀번호로 사이트에서 바로 편집할 수 있습니다.");
        tokenInput.value = pw1.value = pw2.value = "";
        renderSettings();
      } catch (e) {
        saveBtn.disabled = false; status.textContent = "";
        if (e.status === 401) { if (!tokenInput.value) session.clear(); toast("GitHub 키가 맞지 않습니다. 다시 복사해 붙여 넣어 주세요.", "error"); }
        else toast(e.status === 403 || e.status === 404 ? "이 키로는 " + REPO + " 저장소를 고칠 수 없습니다. 아래 안내대로 권한을 다시 설정해 주세요." : ghError(e), "error");
      }
    });

    const guide = el("ol", { class: "steps" }, [
      el("li", null, [el("div", { class: "sx" }, [
        el("p", null, [el("b", { text: "GitHub에서 키 만들기" })]),
        el("p", { class: "hint", text: "저장소 주인 계정으로 GitHub에 로그인한 뒤 아래 링크를 엽니다. Repository access는 \"Only select repositories\" → " + REPO.split("/")[1] + " 하나만, Permissions의 Contents는 \"Read and write\"로 고르고 만드세요. 만료일은 길게 잡아도 됩니다." }),
        el("a", { class: "btn", href: "https://github.com/settings/personal-access-tokens/new", target: "_blank", rel: "noopener", text: "GitHub 키 만들기 열기" })
      ])]),
      el("li", null, [el("div", { class: "sx" }, [
        el("p", null, [el("b", { text: "키를 붙여 넣고 비밀번호 정하기" })]),
        el("p", { class: "hint", text: "키는 이 비밀번호로 암호화되어 저장소에 저장되고, 원래 키는 어디에도 남지 않습니다. 비밀번호를 아는 운영진만 사이트에서 편집할 수 있습니다." })
      ])])
    ]);

    show([el("div", { class: "doc" }, [
      el("div", { class: "page-icon", "aria-hidden": "true", text: "⚙" }),
      el("h1", { class: "title", text: "편집 설정" }),
      el("p", { class: "lede", text: firstTime
        ? "사이트에서 바로 편집·저장하려면 처음 한 번 GitHub 키를 등록해야 합니다."
        : "편집 키가 등록되어 있습니다. 비밀번호나 힌트를 바꾸거나, 만료된 GitHub 키를 새 키로 바꿀 수 있습니다." }),
      firstTime ? guide : null,
      el("div", { class: "settings-form" }, [
        el("label", { class: "ed-field" }, [el("span", { text: firstTime ? "GitHub 키" : "새 GitHub 키 (바꿀 때만)" }), tokenInput]),
        el("label", { class: "ed-field" }, [el("span", { text: firstTime ? "편집 비밀번호 (비워 두면 지금 입력한 비밀번호)" : "새 비밀번호 (바꿀 때만)" }), pw1]),
        el("label", { class: "ed-field" }, [el("span", { text: "새 비밀번호 확인" }), pw2]),
        el("label", { class: "ed-field" }, [el("span", { text: "비밀번호 힌트 (모두에게 보임)" }), hintInput]),
        el("div", { class: "ed-bar" }, [status, el("span", { class: "sp" }), saveBtn])
      ]),
      firstTime ? null : el("details", { class: "help" }, [el("summary", { text: "GitHub 키 만드는 법" }), guide])
    ])]);
  }

  // ================= 라우터 =================
  function routeKey() {
    const h = location.hash.replace(/^#\/?/, "").replace(/\/$/, "");
    return h ? decodeURIComponent(h) : "home";
  }
  let lastHash = location.hash;
  function route() {
    setDrawer(false);
    const key = routeKey();
    loadLessons().then(() => {
      markActive();
      if (key === "home") return renderHome();
      if (key === "new") return renderEditor(null, null, true);
      if (key === "settings") return renderSettings();
      const parts = key.split("/");
      if (/^\d{1,3}$/.test(parts[0])) {
        if (parts[1] === "edit") return renderEditor(parts[0], null, false);
        if (parts[2] === "edit") return renderEditor(parts[0], parts[1], false);
        return renderLesson(parts[0], parts[1] || null);
      }
      renderHome();
    });
  }
  window.addEventListener("hashchange", () => {
    if (leaveGuard && leaveGuard()) {
      if (!window.confirm("저장하지 않은 내용이 있습니다. 이 화면을 떠날까요?")) { history.replaceState(null, "", lastHash || "#/"); return; }
    }
    leaveGuard = null; lastHash = location.hash; route();
  });
  window.addEventListener("beforeunload", (e) => { if (leaveGuard && leaveGuard()) { e.preventDefault(); e.returnValue = ""; } });
  renderTools();
  route();
})();
