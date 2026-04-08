/**
 * Forem Job Filter - Content Script (LinkedIn-Ready)
 * =====================================================
 * Injecte un panneau de filtrage moderne avec tags interactifs.
 * 
 * Responsabilités :
 * - Détecte et filtre les offres d'emploi en temps réel
 * - Gère l'interaction utilisateur (ajout/suppression de mots-clés via tags)
 * - Affiche un compteur live des offres filtrées
 * - Communique avec le background pour la persistence (via message passing)
 * 
 * Architecture :
 * - Pas de dépendances externes (vanilla JS)
 * - Compatible Chrome & Firefox (cross-browser API wrappers)
 * - Message passing avec background.js pour isolation des concerns
 * - MutationObserver pour écouter les changements dynamiques du DOM
 * - State immutable et functional pour la maintenabilité
 */

const api = typeof browser !== "undefined" ? browser : chrome;

const STORAGE_KEYS = {
  blacklist: "blacklist",
  whitelist: "whitelist",
  options: "filterOptions"
};

const JOB_CARD_SELECTOR = [
  ".job-offer-card",
  ".job-offer",
  ".refCardContainer.formated-card-container",
  ".formated-card-container",
  "a.formated-card-content",
  "a.refContent.formated-card-content",
  ".formated-card-content",
  "[class*='job-offer']"
].join(", ");

const JOB_CARD_ROOT_SELECTOR = ".refCardContainer.formated-card-container, .formated-card-container, .job-offer-card, .job-offer";

// ============================================================================
// STATE MANAGEMENT
// ============================================================================

const state = {
  blacklist: [],
  whitelist: [],
  filterEnabled: true
};

let panelRefs = null;
let filterTimer = null;

function normalizeTextForMatch(value) {
  const clean = String(value || "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return clean.toLowerCase();
}

function normalizeKeywords(list) {
  const seen = new Set();
  const output = [];

  list.forEach((item) => {
    const keyword = normalizeTextForMatch(item);
    if (!keyword || seen.has(keyword)) {
      return;
    }
    seen.add(keyword);
    output.push(keyword);
  });

  return output;
}

function storageGet() {
  return new Promise((resolve) => {
    api.runtime.sendMessage({ type: "loadState" }, (response) => {
      if (response && response.success) {
        resolve(response.data);
      } else {
        console.error("[Content] loadState error:", response?.error);
        resolve({});
      }
    });
  });
}

function storageSet(data) {
  return new Promise((resolve) => {
    api.runtime.sendMessage(
      {
        type: "saveState",
        blacklist: data[STORAGE_KEYS.blacklist] || [],
        whitelist: data[STORAGE_KEYS.whitelist] || [],
        options: data[STORAGE_KEYS.options] || {}
      },
      (response) => {
        if (response && response.success) {
          resolve();
        } else {
          console.error("[Content] saveState error:", response?.error);
          resolve();
        }
      }
    );
  });
}

function getJobCards() {
  const directCards = Array.from(document.querySelectorAll(JOB_CARD_SELECTOR));
  const titleFallbackCards = Array.from(document.querySelectorAll(".offre-card-title"))
    .map((title) => title.closest(`${JOB_CARD_ROOT_SELECTOR}, a.formated-card-content, a.refContent, .formated-card-content`))
    .filter(Boolean);

  const uniqueCards = [];
  const seen = new Set();

  [...directCards, ...titleFallbackCards].forEach((card) => {
    const cardRoot = card.closest(JOB_CARD_ROOT_SELECTOR) || card;
    if (seen.has(cardRoot)) {
      return;
    }
    seen.add(cardRoot);
    uniqueCards.push(cardRoot);
  });

  return uniqueCards;
}

function shouldHideJob(text) {
  if (!text) return false;

  const source = normalizeTextForMatch(text);

  if (state.whitelist.length > 0 && state.whitelist.some(needle => source.includes(needle))) {
    return false;
  }

  return state.blacklist.some(needle => source.includes(needle));
}

function filterJobs() {
  const jobCards = getJobCards();
  let hiddenCount = 0;

  jobCards.forEach((job) => {
    if (!state.filterEnabled) {
      job.style.display = "";
      return;
    }
    
    const text = job.innerText || job.textContent || "";
    const hide = shouldHideJob(text);
    job.style.display = hide ? "none" : "";
    if (hide) {
      hiddenCount += 1;
    }
  });

  return {
    hiddenCount,
    totalCount: jobCards.length
  };
}

function renderStats() {
  if (!panelRefs) {
    return;
  }

  const stats = filterJobs();

  if (!state.filterEnabled) {
    panelRefs.hiddenCount.textContent = `Filtre désactivé • ${stats.totalCount} offre${stats.totalCount !== 1 ? 's' : ''}`;
    return;
  }

  panelRefs.hiddenCount.textContent = `${stats.hiddenCount} cachées / ${stats.totalCount}`;
}

async function persistState() {
  await storageSet({
    [STORAGE_KEYS.blacklist]: state.blacklist,
    [STORAGE_KEYS.whitelist]: state.whitelist,
    [STORAGE_KEYS.options]: {
      filterEnabled: state.filterEnabled
    }
  });
}

async function applyState(options = {}) {
  renderStats();

  if (!options.skipPersist) {
    await persistState();
  }

  syncUiFromState();
}

function setStatus(message) {
  if (!panelRefs) return;
  panelRefs.status.textContent = message;
}

/**
 * Échappe le HTML pour éviter les injections.
 */
function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Génère les tags interactifs (blacklist ou whitelist).
 */
function renderTags(list, containerRef, listName) {
  const isWhitelist = listName === 'whitelist';
  containerRef.innerHTML = "";
  list.forEach((keyword) => {
    const tag = document.createElement("span");
    tag.className = isWhitelist ? "jf-tag jf-tag-whitelist" : "jf-tag jf-tag-blacklist";
    tag.innerHTML = `${isWhitelist ? '✓ ' : ''}${escapeHtml(keyword)}<button class="jf-tag-remove">×</button>`;
    tag.querySelector(".jf-tag-remove").addEventListener("click", async (e) => {
      e.stopPropagation();
      state[listName] = state[listName].filter((k) => k !== keyword);
      await applyState();
      const action = listName === 'blacklist' ? 'Supprimé' : 'Whitelist supprimée';
      setStatus(`${action}: ${keyword}`);
    });
    containerRef.appendChild(tag);
  });
}

function syncUiFromState() {
  if (!panelRefs) {
    return;
  }

  panelRefs.toggleFilter.textContent = state.filterEnabled ? "⊙ Actif" : "⊘ Inactif";
  panelRefs.toggleFilter.style.background = state.filterEnabled ? "#31a24c" : "#d32f2f";

  renderTags(state.blacklist, panelRefs.blacklistTags, 'blacklist');
  renderTags(state.whitelist, panelRefs.whitelistTags, 'whitelist');
}

async function loadState() {
  const data = await storageGet();

  if (Array.isArray(data[STORAGE_KEYS.blacklist])) {
    state.blacklist = normalizeKeywords(data[STORAGE_KEYS.blacklist]);
  }

  if (Array.isArray(data[STORAGE_KEYS.whitelist])) {
    state.whitelist = normalizeKeywords(data[STORAGE_KEYS.whitelist]);
  }

  const savedOptions = data.options || {};
  state.filterEnabled = savedOptions.filterEnabled !== false;
}

function createPanel() {
  // ===== INJECTER LES STYLES MODERNES =====
  if (!document.getElementById("jf-panel-styles")) {
    const styleSheet = document.createElement("style");
    styleSheet.id = "jf-panel-styles";
    styleSheet.textContent = `
      #forem-job-filter-panel {
        position: fixed;
        top: 100px;
        right: 20px;
        width: 320px;
        background: linear-gradient(135deg, #ffffff 0%, #f8f9fa 100%);
        border: 1px solid #ddd;
        border-radius: 12px;
        padding: 16px;
        z-index: 999999;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 13px;
        color: #333;
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      }
      #forem-job-filter-panel * { box-sizing: border-box; }
      .jf-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; font-weight: 600; }
      .jf-toggle-btn { background: none; border: none; cursor: pointer; font-size: 18px; padding: 4px; }
      .jf-body { display: block; }
      .jf-body.hidden { display: none; }
      .jf-section { margin-bottom: 14px; }
      .jf-section-title { font-weight: 600; font-size: 12px; text-transform: uppercase; color: #666; margin-bottom: 8px; }
      .jf-tags-container { min-height: 32px; display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; padding: 8px; background: #f5f5f5; border-radius: 6px; border: 1px solid #eee; }
      .jf-tag { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; background: #0a66c2; color: white; border-radius: 16px; font-size: 12px; white-space: nowrap; }
      .jf-tag-whitelist { background: #31a24c; }
      .jf-tag-remove { background: none; border: none; color: inherit; cursor: pointer; font-size: 16px; padding: 0; line-height: 1; margin: -4px -6px -4px 2px; }
      .jf-input-row { display: flex; gap: 6px; margin-bottom: 8px; }
      .jf-input-row input { flex: 1; padding: 8px 10px; border: 1px solid #ddd; border-radius: 6px; font-size: 13px; min-width: 0; }
      .jf-input-row input:focus { outline: none; border-color: #0a66c2; box-shadow: 0 0 0 3px rgba(10, 102, 194, 0.1); }
      .jf-btn-add-combined { display: inline-flex; align-items: center; gap: 0; border: none; cursor: pointer; border-radius: 6px; transition: all 0.2s; overflow: hidden; flex: 0 0 auto; }
      .jf-add-plus { background: #1b5e20; color: white; font-weight: bold; font-size: 10px; padding: 6px 6px; display: inline-flex; align-items: center; justify-content: center; min-width: 24px; height: 32px; line-height: 1; }
      .jf-add-text { background: #81c784; color: white; font-size: 13px; font-weight: 500; padding: 6px 10px; display: inline-flex; align-items: center; line-height: 1; height: 32px; }
      .jf-btn-add-combined:hover .jf-add-plus { background: #2d7a3a; }
      .jf-btn-add-combined:hover .jf-add-text { background: #66bb6a; }
      .jf-btn-add-combined:active { transform: scale(0.98); }
      .jf-status { margin: 8px 0 0 0; padding: 6px 8px; background: #f0f0f0; border-left: 3px solid #0a66c2; border-radius: 4px; font-size: 12px; color: #444; min-height: 18px; }
      .jf-counter { margin: 10px 0 0 0; padding: 8px; background: #e8f1ff; border-radius: 6px; font-size: 12px; color: #0a66c2; font-weight: 500; text-align: center; }
      .jf-toggle-filter { padding: 6px 12px; font-size: 12px; font-weight: 600; border: none; border-radius: 6px; cursor: pointer; width: 100%; color: white; }
      @media (max-width: 600px) { #forem-job-filter-panel { width: 280px; right: 10px; top: 50px; } }
    `;
    document.head.appendChild(styleSheet);
  }

  // ===== CRÉER LE PANNEAU HTML =====
  const panel = document.createElement("div");
  panel.id = "forem-job-filter-panel";
  panel.innerHTML = `
    <div class="jf-header">
      <strong>🎯 Forem Job Filter</strong>
      <button class="jf-toggle-btn" id="jfToggleBody" title="Afficher/masquer">−</button>
    </div>
    <div id="jfBody" class="jf-body">
      
      <div class="jf-section">
        <div class="jf-section-title">Filtre Principal</div>
        <button id="toggleFilter" class="jf-toggle-filter">⊙ Actif</button>
      </div>

      <div class="jf-section">
        <div class="jf-section-title">Blacklist (masquer)</div>
        <div id="blacklistTags" class="jf-tags-container"></div>
        <div class="jf-input-row">
          <input id="blacklistInput" type="text" placeholder="+ Ajouter un mot-clé (Enter)" />
          <button id="addBlacklistBtn" class="jf-btn-add-combined" title="Ajouter"><span class="jf-add-plus">+</span><span class="jf-add-text">Ajouter</span></button>
        </div>
      </div>

      <div class="jf-section">
        <div class="jf-section-title">Whitelist (forcer)</div>
        <div id="whitelistTags" class="jf-tags-container"></div>
        <div class="jf-input-row">
          <input id="whitelistInput" type="text" placeholder="+ Ajouter une priorité (Enter)" />
          <button id="addWhitelistBtn" class="jf-btn-add-combined" title="Ajouter"><span class="jf-add-plus">+</span><span class="jf-add-text">Ajouter</span></button>
        </div>
      </div>

      <div id="hiddenCount" class="jf-counter">0 cachées / 0</div>
      <div id="status" class="jf-status">Prêt.</div>
    </div>
  `;

  document.body.appendChild(panel);

  // ===== RÉFÉRENCES =====
  panelRefs = {
    body: panel.querySelector("#jfBody"),
    toggleBody: panel.querySelector("#jfToggleBody"),
    toggleFilter: panel.querySelector("#toggleFilter"),
    blacklistInput: panel.querySelector("#blacklistInput"),
    blacklistTags: panel.querySelector("#blacklistTags"),
    whitelistInput: panel.querySelector("#whitelistInput"),
    whitelistTags: panel.querySelector("#whitelistTags"),
    hiddenCount: panel.querySelector("#hiddenCount"),
    status: panel.querySelector("#status")
  };

  // ===== EVENT LISTENERS =====

  // Toggle panel visibility
  panelRefs.toggleBody.addEventListener("click", () => {
    const isHidden = panelRefs.body.classList.contains("hidden");
    if (isHidden) {
      panelRefs.body.classList.remove("hidden");
      panelRefs.toggleBody.textContent = "−";
    } else {
      panelRefs.body.classList.add("hidden");
      panelRefs.toggleBody.textContent = "+";
    }
  });

  // Filter toggle ON/OFF
  panelRefs.toggleFilter.addEventListener("click", async () => {
    state.filterEnabled = !state.filterEnabled;
    await applyState();
    setStatus(state.filterEnabled ? "Filtre activé." : "Filtre désactivé.");
  });

  // Blacklist ET Whitelist : event delegation sur le panneau
  async function addKeyword(listName, inputRef) {
    const word = inputRef.value.trim();
    if (!word) {
      setStatus(listName === 'blacklist' ? "Entrez un mot-clé." : "Entrez une priorité.");
      return;
    }
    state[listName] = normalizeKeywords([...state[listName], word]);
    inputRef.value = "";
    await applyState();
    setStatus(listName === 'blacklist' ? `Ajouté : ${word}` : `Whitelist : ${word}`);
  }

  panel.addEventListener("keypress", async (event) => {
    if (event.key !== "Enter") return;
    if (event.target === panelRefs.blacklistInput) await addKeyword('blacklist', panelRefs.blacklistInput);
    if (event.target === panelRefs.whitelistInput) await addKeyword('whitelist', panelRefs.whitelistInput);
  });

  panel.addEventListener("click", async (event) => {
    const btn = event.target.closest("#addBlacklistBtn");
    const btnW = event.target.closest("#addWhitelistBtn");
    if (btn) await addKeyword('blacklist', panelRefs.blacklistInput);
    if (btnW) await addKeyword('whitelist', panelRefs.whitelistInput);
  });

}

function observeDynamicContent() {
  const observer = new MutationObserver(() => {
    if (filterTimer) {
      clearTimeout(filterTimer);
    }
    filterTimer = setTimeout(() => {
      renderStats();
    }, 120);
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
}

async function init() {
  await loadState();
  createPanel();
  await applyState({ skipPersist: true });
  observeDynamicContent();
}

init();