// ===== Configuration =====
const API_BASE = "https://www.attitude-alternance.fr";
const SUPABASE_URL = "https://vlnplhjijeijmnkldpwu.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_yr31vx5G6ToiYRF063YKTw_8dcH0...";

// ===== Références DOM =====
const views = {
  login: document.getElementById("view-login"),
  loading: document.getElementById("view-loading"),
  empty: document.getElementById("view-empty"),
  preview: document.getElementById("view-preview"),
};

function showView(name) {
  Object.values(views).forEach((el) => (el.hidden = true));
  views[name].hidden = false;
}

async function getStoredSession() {
  const data = await chrome.storage.local.get(["access_token", "refresh_token"]);
  return data.access_token ? data : null;
}

async function storeSession(session) {
  await chrome.storage.local.set({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });
}

async function clearSession() {
  await chrome.storage.local.remove(["access_token", "refresh_token"]);
}

async function login(email, password) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    throw new Error("Email ou mot de passe incorrect.");
  }
  const session = await res.json();
  await storeSession(session);
  return session;
}

function extractOfferFromPage() {
  const rawText = document.body.innerText.replace(/\s+/g, " ").trim().slice(0, 6000);

  const ldBlocks = Array.from(
    document.querySelectorAll('script[type="application/ld+json"]')
  );
  for (const block of ldBlocks) {
    try {
      const data = JSON.parse(block.textContent);
      const items = Array.isArray(data) ? data : [data];
      for (const item of items) {
        if (item && item["@type"] === "JobPosting") {
          return {
            kind: "jsonld",
            jsonLd: item,
            rawText,
            url: location.href,
            pageTitle: document.title,
          };
        }
      }
    } catch (e) {}
  }

  if (!rawText) {
    return null;
  }
  return {
    kind: "text",
    rawText,
    url: location.href,
    pageTitle: document.title,
  };
}

function injectSuccessToast(company) {
  const existing = document.getElementById("__aa_toast__");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.id = "__aa_toast__";
  toast.textContent = "✓ Ajouté à ton tableau" + (company ? " — " + company : "");
  Object.assign(toast.style, {
    position: "fixed",
    top: "16px",
    right: "16px",
    zIndex: 2147483647,
    background: "#E4F5EC",
    color: "#1C8A5A",
    border: "1px solid #1C8A5A",
    borderRadius: "10px",
    padding: "10px 14px",
    font: "700 13px -apple-system, 'Segoe UI', sans-serif",
    boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
    transition: "opacity .2s ease, transform .2s ease",
  });
  document.body.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(-6px)";
    setTimeout(() => toast.remove(), 250);
  }, 2600);
}

async function callApi(path, body) {
  const session = await getStoredSession();
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(body),
  });
  if (res.status === 401) {
    await clearSession();
    const err = new Error("Session expirée");
    err.code = "UNAUTHORIZED";
    throw err;
  }
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error(payload.message || "Une erreur est survenue.");
  }
  return res.json();
}

let lastCapture = null;
let lastDescription = "";

async function runExtraction() {
  showView("loading");

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) {
    showView("empty");
    return;
  }

  let capture;
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractOfferFromPage,
    });
    capture = result;
  } catch (e) {
    capture = null;
  }

  if (!capture) {
    showView("empty");
    return;
  }

  lastCapture = { url: capture.url, pageTitle: capture.pageTitle, tabId: tab.id };

  try {
    const preview = await callApi("/api/extension/preview", {
      url: capture.url,
      jsonLd: capture.kind === "jsonld" ? capture.jsonLd : undefined,
      rawText: capture.rawText,
    });
    fillPreview(preview);
    showView("preview");
  } catch (e) {
    if (e.code === "UNAUTHORIZED") {
      showView("login");
    } else {
      showView("empty");
    }
  }
}

function fillPreview(data) {
  document.getElementById("fTitle").value = data.poste || "";
  document.getElementById("fCompany").value = data.entreprise || "";
  document.getElementById("fLocation").value = data.lieu || "";
  document.getElementById("fContract").value = data.type_contrat || "";
  lastDescription = data.description || "";
}

document.getElementById("loginBtn").addEventListener("click", async () => {
  const email = document.getElementById("loginEmail").value.trim();
  const password = document.getElementById("loginPassword").value;
  const errorEl = document.getElementById("loginError");
  errorEl.hidden = true;

  if (!email || !password) return;

  try {
    await login(email, password);
    await runExtraction();
  } catch (e) {
    errorEl.textContent = e.message;
    errorEl.hidden = false;
  }
});

document.getElementById("retryBtn").addEventListener("click", runExtraction);

document.getElementById("cancelBtn").addEventListener("click", () => window.close());

document.getElementById("confirmBtn").addEventListener("click", async () => {
  const button = document.getElementById("confirmBtn");
  const errorEl = document.getElementById("confirmError");
  errorEl.hidden = true;
  button.disabled = true;

  const payload = {
    url: lastCapture.url,
    poste: document.getElementById("fTitle").value.trim(),
    entreprise: document.getElementById("fCompany").value.trim(),
    lieu: document.getElementById("fLocation").value.trim(),
    type_contrat: document.getElementById("fContract").value.trim(),
    description: lastDescription,
    source: "extension",
  };

  try {
    await callApi("/api/extension/confirm", payload);
    if (lastCapture.tabId) {
      await chrome.scripting.executeScript({
        target: { tabId: lastCapture.tabId },
        func: injectSuccessToast,
        args: [payload.entreprise],
      });
    }
    window.close();
  } catch (e) {
    button.disabled = false;
    if (e.code === "UNAUTHORIZED") {
      showView("login");
    } else {
      errorEl.textContent = e.message;
      errorEl.hidden = false;
    }
  }
});

(async function init() {
  const session = await getStoredSession();
  if (!session) {
    showView("login");
    return;
  }
  await runExtraction();
})();
