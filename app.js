// Change this to your Worker address (no slash at the end). Never put passwords here.
const API_URL = "https://zeyn-hub-api.YOUR-SUBDOMAIN.workers.dev";
let token = sessionStorage.getItem("token") || "";
const $ = (id) => document.getElementById(id);
let mods = [];
let category = "All";

// Creates an element. textContent keeps text from being run as HTML.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

const asList = (value) => String(value || "").split(",").map((v) => v.trim()).filter(Boolean);

function makeCard(mod) {
  const card = el("article", "card");

  // Thumbnail, with a pixel block fallback if the image is missing or broken
  const thumb = el("div", "thumb");
  const letter = mod.name.charAt(0).toUpperCase();
  if (mod.thumbnail) {
    const img = el("img");
    img.alt = mod.name + " thumbnail";
    img.loading = "lazy";
    img.onerror = () => { thumb.textContent = letter; };
    img.src = mod.thumbnail;
    thumb.append(img);
  } else {
    thumb.textContent = letter;
  }

  const body = el("div", "body");
  const tags = el("div", "tags");
  asList(mod.editions).forEach((e) => tags.append(el("span", "tag edition", e)));
  tags.append(el("span", "tag", mod.category));
  asList(mod.loaders).forEach((l) => tags.append(el("span", "tag", l)));

  body.append(el("h3", "", mod.name), tags, el("p", "", mod.description));
  if (asList(mod.versions).length) {
    body.append(el("p", "", "Minecraft " + asList(mod.versions).join(", ")));
  }

  const url = String(mod.downloadUrl || "").trim();
  const safe = url && !/^(javascript|data):/i.test(url);
  const button = el(safe ? "a" : "span", safe ? "download" : "download off",
    safe ? "Download" : "Link coming soon");
  if (safe) {
    button.href = url;
    button.target = "_blank";
    button.rel = "noopener";
  }
  body.append(button);
  if (token) {
    const row = el("div", "row");
    const edit = el("button", "", "Edit");
    edit.onclick = () => openEditor(mod);
    const remove = el("button", "", "Remove");
    remove.onclick = async () => {
      if (!confirm("Remove " + mod.name + "?")) return;
      try {
        await api("/api/mods/" + mod.id, { method: "DELETE" });
        await load();
      } catch (error) { alert(error.message); }
    };
    row.append(edit, remove);
    body.append(row);
  }
  card.append(thumb, body);
  return card;
}

function render() {
  const words = $("search").value.toLowerCase().split(/\s+/).filter(Boolean);
  const filtering = words.length > 0 || category !== "All";

  const results = mods.filter((mod) => {
    const text = [mod.name, mod.description, mod.category,
      ...asList(mod.editions), ...asList(mod.loaders), ...asList(mod.versions)]
      .join(" ").toLowerCase();
    return (category === "All" || mod.category === category) &&
      words.every((word) => text.includes(word));
  }).sort((a, b) => String(b.added || "").localeCompare(String(a.added || "")));

  const featured = mods.filter((mod) => mod.featured);
  $("featured").replaceChildren(...featured.map(makeCard));
  $("featuredSection").hidden = filtering || featured.length === 0;
  $("list").replaceChildren(...results.map(makeCard));
  $("listTitle").textContent = filtering ? "Results (" + results.length + ")" : "Latest uploads";
  $("listSection").hidden = results.length === 0;

  $("status").hidden = results.length > 0;
  $("status").textContent = mods.length
    ? "Nothing matches. Try another word or choose All."
    : "No downloads yet. Check back soon.";
}

function makeFilters() {
  const names = ["All", ...new Set(mods.map((mod) => mod.category))];
  $("filters").replaceChildren(...names.map((name) => {
    const button = el("button", "", name);
    button.type = "button";
    button.setAttribute("aria-pressed", name === category);
    button.onclick = () => {
      category = name;
      [...$("filters").children].forEach((b) => b.setAttribute("aria-pressed", b === button));
      render();
    };
    return button;
  }));
}

async function api(path, options = {}) {
  if (token) options.headers = { Authorization: "Bearer " + token };
  const response = await fetch(API_URL + path, options);
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && token) setToken("");
  if (!response.ok) throw new Error(data.error || "Request failed (" + response.status + ")");
  return data;
}

function setToken(value) {
  token = value;
  value ? sessionStorage.setItem("token", value) : sessionStorage.removeItem("token");
  $("adminBar").hidden = !value;
  $("loginLink").hidden = !!value;
  render();
}

async function load() {
  try {
    mods = await api("/api/mods");
    if (!mods.some((mod) => mod.category === category)) category = "All";
    $("status").className = "";
    makeFilters();
    render();
  } catch (error) {
    console.error(error);
    $("status").hidden = false;
    $("status").className = "error";
    $("status").textContent = "Couldn’t load the downloads. Check your connection and refresh the page.";
  }
}

const FIELDS = ["name", "description", "category", "editions", "loaders", "versions", "downloadUrl", "thumbnail"];
let editing = null;

function openEditor(mod) {
  editing = mod;
  const form = $("editForm");
  form.reset();
  FIELDS.forEach((key) => { form.elements[key].value = mod?.[key] || ""; });
  form.elements.featured.checked = !!mod?.featured;
  $("editMessage").textContent = "";
  $("editDialog").showModal();
}

$("editForm").addEventListener("submit", async (event) => {
  if (event.submitter?.formMethod === "dialog") return;
  event.preventDefault();
  const form = event.target;
  $("saveButton").disabled = true;
  $("editMessage").textContent = "Saving…";
  try {
    for (const [input, field] of [["modFile", "downloadUrl"], ["imageFile", "thumbnail"]]) {
      const file = $(input).files[0];
      if (!file) continue;
      const result = await api("/api/upload?name=" + encodeURIComponent(file.name), { method: "POST", body: file });
      form.elements[field].value = result.url;
      $(input).value = "";
    }
    const mod = Object.fromEntries(FIELDS.map((key) => [key, form.elements[key].value]));
    mod.featured = form.elements.featured.checked;
    await api("/api/mods" + (editing ? "/" + editing.id : ""),
      { method: editing ? "PUT" : "POST", body: JSON.stringify(mod) });
    $("editDialog").close();
    await load();
  } catch (error) {
    $("editMessage").textContent = error.message;
  } finally {
    $("saveButton").disabled = false;
  }
});

$("loginForm").addEventListener("submit", async (event) => {
  if (event.submitter?.formMethod === "dialog") return;
  event.preventDefault();
  const form = event.target;
  $("loginMessage").textContent = "Checking…";
  try {
    const data = await api("/api/login", { method: "POST", body: JSON.stringify({ password: form.elements.password.value }) });
    form.reset();
    $("loginMessage").textContent = "";
    $("loginDialog").close();
    setToken(data.token);
  } catch (error) {
    $("loginMessage").textContent = error.message;
  }
});

$("loginLink").onclick = () => $("loginDialog").showModal();
$("addButton").onclick = () => openEditor(null);
$("logoutButton").onclick = () => setToken("");
$("search").addEventListener("input", render);
$("adminBar").hidden = !token;
$("loginLink").hidden = !!token;
load();
